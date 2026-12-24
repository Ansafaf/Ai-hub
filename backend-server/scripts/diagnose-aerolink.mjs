#!/usr/bin/env node
// Run from backend-server, just like npm start. This sends one small paid request.
import dotenv from "dotenv";

dotenv.config({ quiet: true });

const key = process.env.AEROLINK_API_KEY?.trim();
const base = process.env.AEROLINK_BASE_URL?.trim();
const model = process.env.AEROLINK_MODEL?.trim();
const present = (value) => value ? "set" : "missing";
console.log("Environment:", JSON.stringify({
  AEROLINK_API_KEY: present(key),
  AEROLINK_BASE_URL: present(base),
  AEROLINK_MODEL: present(model),
  AEROLINK_PROXY_URL: present(process.env.AEROLINK_PROXY_URL?.trim()),
}));
if (!key || !model || !base || !/^[\x21-\x7e]+$/.test(key) || !/^https:\/\/(?:www\.aerolink\.ink|capi\.aerolink\.lat)\/?$/.test(base)) {
  console.log("Configuration invalid: check the three AeroLink variables and key formatting.");
  process.exitCode = 1;
} else {
  // Never bypass the configured verified proxy or follow a credential-bearing redirect.
  let transport = {};
  let ready = true;
  if (process.env.AEROLINK_PROXY_URL?.trim()) {
    try {
      const { gatewayTransport } = await import("../dist/services/gatewayProxy.js");
      transport = await gatewayTransport();
    } catch {
      console.log("Proxy verification failed or the backend has not been built; no provider request was sent.");
      process.exitCode = 1;
      ready = false;
    }
  }
  // Only print fixed, known classifications, never arbitrary provider text, headers or bodies.
  function describeError(data) {
    const text = typeof data?.error?.message === "string" ? data.error.message :
      typeof data?.message === "string" ? data.message : "";
    if (/invalid.{0,20}(api.?key|api.?token|credential)|(?:api.?key|api.?token|credential).{0,20}invalid/i.test(text)) return "Invalid API key or token";
    if (/unauthori[sz]ed|authentication/i.test(text)) return "Authentication rejected";
    if (/insufficient.{0,20}(credit|balance)|(?:credit|balance).{0,20}(insufficient|exhausted)/i.test(text)) return "Insufficient credits or balance";
    if (/model.{0,40}(not found|unavailable|not supported|unknown)/i.test(text)) return "Model unavailable or unsupported";
    if (/rate.?limit|too many requests/i.test(text)) return "Rate limited";
    return "Provider details unavailable or withheld for safety";
  }
  async function request(path, options) {
    try {
      const response = await fetch(new URL(path, base), {
        ...transport, ...options, redirect: "error", signal: AbortSignal.timeout(30000),
      });
      const data = await response.json().catch(() => null);
      return { status: response.status, data };
    } catch {
      return { status: null, data: null };
    }
  }
  if (ready) {
    const catalog = await request("/v1/models", { headers: base.replace(/\/$/, "") === "https://capi.aerolink.lat"
      ? { "x-api-key": key, "anthropic-version": "2023-06-01" }
      : { Authorization: `Bearer ${key}` } });
    console.log("Model catalog HTTP status:", catalog.status ?? "no response");
    if (catalog.status === 200 && Array.isArray(catalog.data?.data)) {
      const found = catalog.data.data.some((item) => item && item.id === model);
      console.log("Configured model in returned catalog:", found ? "yes" : "no");
    } else if (catalog.status !== 200) {
      console.log("Model catalog error:", describeError(catalog.data));
    } else console.log("Configured model in returned catalog: unknown (unrecognized response)");

    const result = await request("/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model, max_tokens: 1024, messages: [{ role: "user", content: "Reply OK." }] }),
    });
    console.log("Messages HTTP status:", result.status ?? "no response");
    if (result.status !== 200) {
      console.log("Sanitized provider error:", describeError(result.data));
      process.exitCode = 1;
    } else if (!Array.isArray(result.data?.content) || !result.data.content.some((block) => block?.type === "text" && typeof block.text === "string" && block.text.trim())) {
      console.log("Provider response: missing or invalid text content");
      const blocks = Array.isArray(result.data?.content) ? result.data.content : [];
      const allowedTypes = new Set(["text", "thinking", "redacted_thinking", "tool_use"]);
      console.log("Response structure:", JSON.stringify({
        contentArray: Array.isArray(result.data?.content),
        blockTypes: blocks.map((block) => allowedTypes.has(block?.type) ? block.type : "other"),
        textNonEmpty: blocks.some((block) => block?.type === "text" && typeof block.text === "string" && Boolean(block.text.trim())),
        stopReason: ["end_turn", "max_tokens", "stop_sequence", "tool_use", "pause_turn"].includes(result.data?.stop_reason) ? result.data.stop_reason : "other-or-missing",
      }));
      process.exitCode = 1;
    } else console.log("Provider response: valid text message received (content withheld)");
  }
}
