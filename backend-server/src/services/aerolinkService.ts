import { gatewayTransport } from "./gatewayProxy.js";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

function configuration() {
  const key = process.env.AEROLINK_API_KEY?.trim();
  const base = process.env.AEROLINK_BASE_URL?.trim();
  const model = process.env.AEROLINK_MODEL?.trim();
  // Limit the destination of both the credential and the conversation.
  if (
    !key ||
    !/^[\x21-\x7e]+$/.test(key) ||
    !model ||
    !base ||
    !/^https:\/\/(?:www\.aerolink\.ink|aerolink\.lat)\/?$/.test(base)
  )
    return;
  // The LAT site's public setup page does not specify an API protocol. Do not
  // send credentials or conversations using the unrelated .ink protocol.
  if (/^https:\/\/aerolink\.lat\/?$/.test(base)) return;
  return { key, model, endpoint: new URL("/v1/messages", base).href };
}

export function isAeroLinkConfigured() {
  return configuration() !== undefined;
}

const failures = {
  configuration: [503, "Chat is not configured on the server."],
  rejected: [400, "The gateway rejected this conversation."],
  authentication: [401, "The gateway rejected the server credentials."],
  credits: [402, "The gateway account has insufficient credits."],
  forbidden: [403, "The gateway account does not have access."],
  model: [404, "The configured model is unavailable."],
  length: [413, "This conversation is too long."],
  limited: [429, "Chat is rate limited. Please try again later."],
  gateway: [502, "The chat gateway request failed."],
  unavailable: [503, "The chat gateway is temporarily unavailable."],
  proxy: [503, "The Singapore connection could not be verified. No chat was sent."],
  timeout: [504, "The chat gateway timed out."],
  invalid: [502, "The chat gateway returned an invalid or empty reply."],
} as const;

type Failure = keyof typeof failures;

export class AeroLinkError extends Error {
  readonly status: number;
  constructor(
    readonly reason: Failure,
    readonly retryAfter?: number,
  ) {
    super(failures[reason][1]);
    this.status = failures[reason][0];
  }
}

function gatewayError(response: Response) {
  const reasons: Partial<Record<number, Failure>> = {
    400: "rejected",
    401: "authentication",
    402: "credits",
    403: "forbidden",
    404: "model",
    413: "length",
    503: "unavailable",
    504: "timeout",
  };
  if (response.status === 429) {
    const header = response.headers.get("retry-after")?.trim() ?? "";
    const seconds = /^\d+$/.test(header)
      ? Number(header)
      : Math.ceil((Date.parse(header) - Date.now()) / 1000);
    return new AeroLinkError(
      "limited",
      Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 60,
    );
  }
  return new AeroLinkError(reasons[response.status] ?? "gateway");
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractReply(data: unknown): string {
  if (
    !object(data) ||
    data.error ||
    !Array.isArray(data.content) ||
    (data.type !== undefined && data.type !== "message") ||
    (data.role !== undefined && data.role !== "assistant")
  )
    throw new AeroLinkError("invalid");
  const text: string[] = [];
  for (const block of data.content) {
    if (!object(block) || typeof block.type !== "string") throw new AeroLinkError("invalid");
    if (block.type !== "text") continue;
    if (typeof block.text !== "string") throw new AeroLinkError("invalid");
    text.push(block.text);
  }
  const reply = text.join("\n");
  if (!reply.trim()) throw new AeroLinkError("invalid");
  return reply;
}

export async function sendMessages(
  messages: readonly ChatMessage[],
  cancelled: AbortSignal,
): Promise<string> {
  const config = configuration();
  if (!config) throw new AeroLinkError("configuration");
  // Leave time to respond before the existing 90-second browser timeout.
  const signal = AbortSignal.any([cancelled, AbortSignal.timeout(85_000)]);
  try {
    signal.throwIfAborted();
    const transport = process.env.AEROLINK_PROXY_URL?.trim()
      ? await gatewayTransport().catch(() => {
          throw new AeroLinkError("proxy");
        })
      : {};
    signal.throwIfAborted();
    const response = await fetch(config.endpoint, {
      ...transport,
      method: "POST",
      redirect: "error",
      signal,
      headers: {
        "content-type": "application/json",
        "x-api-key": config.key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: config.model,
        max_tokens: 4096,
        messages: messages.map(({ role, content }) => ({ role, content })),
      }),
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      throw gatewayError(response);
    }
    const data: unknown = await response.json();
    return extractReply(data);
  } catch (error) {
    if (cancelled.aborted) throw cancelled.reason;
    if (signal.aborted) throw new AeroLinkError("timeout");
    if (error instanceof AeroLinkError) throw error;
    throw new AeroLinkError(error instanceof SyntaxError ? "invalid" : "gateway");
  }
}
