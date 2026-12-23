import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { CDPSession } from "playwright";
import { settings, sites } from "../config/settings.js";
import { publicAddress } from "./network.js";

const origin = sites.demo.origin;
export const home = origin + "/demo/";
export const documents = new Map([
  ["/demo/", readFileSync(new URL("../../demo/index.html", import.meta.url))],
  ["/demo/details", readFileSync(new URL("../../demo/details.html", import.meta.url))],
]);
export const policy =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'";
export type Measurement = { ip: string | null; elapsed: number } | null;

export async function protectPage(cdp: CDPSession, measured: (value: Measurement) => void) {
  const { frameTree } = await cdp.send("Page.getFrameTree");
  const main = frameTree.frame.id;
  const requests = new Map<string, { nonce: string; start: number }>();
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  cdp.on("Fetch.requestPaused", (event) => {
    const { requestId, request, responseStatusCode, responseHeaders } = event;
    async function handle() {
      const url = new URL(request.url);
      const document = documents.get(url.pathname);
      if (
        !document ||
        request.url !== origin + url.pathname ||
        event.frameId !== main ||
        request.method !== "GET" ||
        event.resourceType !== "Document" ||
        event.redirectedRequestId ||
        event.responseErrorReason
      )
        throw Error("Blocked");
      if (settings.publicOrigin) {
        if (!responseStatusCode) {
          const nonce = randomUUID();
          requests.set(requestId, { nonce, start: performance.now() });
          await cdp.send("Fetch.continueRequest", {
            requestId,
            interceptResponse: true,
            headers: [{ name: "X-Demo-Challenge", value: nonce }],
          });
          return;
        }
        const pending = requests.get(requestId);
        const header = (name: string) =>
          responseHeaders?.find((h) => h.name.toLowerCase() === name)?.value;
        if (!pending || responseStatusCode !== 200 || header("x-demo-challenge") !== pending.nonce)
          throw Error("Unverified response");
        const { body, base64Encoded } = await cdp.send("Fetch.getResponseBody", { requestId });
        if (!document.equals(Buffer.from(body, base64Encoded ? "base64" : "utf8")))
          throw Error("Unexpected demo content");
        measured({
          ip: publicAddress(header("x-demo-peer")),
          elapsed: Math.round(performance.now() - pending.start),
        });
        requests.delete(requestId);
      }
      // Local mode serves the two bundled documents in memory. Public mode also
      // verifies the fetched bytes and discards cookies and all untrusted headers.
      await cdp.send("Fetch.fulfillRequest", {
        requestId,
        responseCode: 200,
        body: document.toString("base64"),
        responseHeaders: [
          { name: "Content-Type", value: "text/html; charset=utf-8" },
          { name: "Content-Security-Policy", value: policy },
          { name: "Cache-Control", value: "no-store" },
        ],
      });
    }
    void handle().catch(async () => {
      requests.delete(requestId);
      await cdp
        .send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" })
        .catch(() => {});
    });
  });
  await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
}
