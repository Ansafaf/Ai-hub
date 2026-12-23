import { isAeroLinkConfigured } from "./aerolinkService.js";
import { gatewayRoute } from "./gatewayProxy.js";

export class ServiceError extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

type Service = "claude" | "youtube" | "middle-east-eye";
type Observation = {
  state: "available" | "limited" | "unavailable";
  checkedAt: string;
  responseMs?: number;
};
const recent = new Map<Service, Observation>();
const cooldown = new Map<Service, number>();

export function observe(service: Service, status: number, responseMs?: number) {
  recent.set(service, {
    state: status === 429 ? "limited" : status >= 400 ? "unavailable" : "available",
    checkedAt: new Date(Date.now()).toISOString(),
    ...(responseMs !== undefined && { responseMs }),
  });
}

export function services() {
  const status = (name: Service) => {
    const last = recent.get(name);
    if ((cooldown.get(name) ?? 0) > Date.now()) return { ...last, state: "limited" };
    if (
      last &&
      (last.state !== "limited" || name === "claude") &&
      Date.now() - Date.parse(last.checkedAt) < 600_000
    )
      return last;
    return { state: "ready" };
  };
  return {
    claude: isAeroLinkConfigured()
      ? { ...status("claude"), route: gatewayRoute() }
      : { state: "unconfigured" },
    youtube: process.env.YOUTUBE_API_KEY?.trim() ? status("youtube") : { state: "unconfigured" },
    "middle-east-eye":
      process.env.MEE_FEED_AUTHORIZED === "true"
        ? status("middle-east-eye")
        : { state: "permission" },
  };
}

// Store successful results only. A pending refresh is shared by concurrent readers.
export class RequestCache<T> {
  private entries = new Map<string, { until: number; value: T }>();
  private pending = new Map<string, Promise<T>>();
  constructor(
    private max: number,
    private ttl: number,
  ) {}

  async get(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.entries.get(key);
    if (hit && hit.until > Date.now()) return hit.value;
    const active = this.pending.get(key);
    if (active) return active;
    const promise = load()
      .then((value) => {
        this.entries.delete(key);
        if (this.entries.size >= this.max) {
          const oldest = this.entries.keys().next().value;
          if (oldest !== undefined) this.entries.delete(oldest);
        }
        const entry = { until: Date.now() + this.ttl, value };
        this.entries.set(key, entry);
        setTimeout(() => {
          if (this.entries.get(key) === entry) this.entries.delete(key);
        }, this.ttl).unref();
        return value;
      })
      .finally(() => this.pending.delete(key));
    this.pending.set(key, promise);
    return promise;
  }
}

export function limited(service: Service, retryAfter: string | null, fallback = 60): never {
  const seconds =
    retryAfter && /^\d+$/.test(retryAfter)
      ? Number(retryAfter)
      : (Date.parse(retryAfter ?? "") - Date.now()) / 1000;
  const delay = Number.isFinite(seconds) ? Math.max(1, Math.ceil(seconds)) : fallback;
  cooldown.set(service, Math.max(cooldown.get(service) ?? 0, Date.now() + delay * 1000));
  throw new ServiceError(429, "Provider rate limit reached.", delay);
}

export async function providerRequest<T>(
  name: "youtube" | "middle-east-eye",
  url: URL,
  headers: Record<string, string>,
  parse: (body: string, status: number, retry: string | null) => Promise<T>,
  beforeFetch?: () => void,
): Promise<T> {
  const wait = (cooldown.get(name) ?? 0) - Date.now();
  if (wait > 0) throw new ServiceError(429, "Provider rate limit reached.", Math.ceil(wait / 1000));
  beforeFetch?.();
  const signal = AbortSignal.timeout(6500);
  try {
    const response = await fetch(url, { signal, headers, redirect: "error" });
    const retry = response.headers.get("retry-after");
    if (response.status === 429) {
      await response.body?.cancel();
      limited(name, retry);
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (response.body) {
      for await (const chunk of response.body) {
        size += chunk.byteLength;
        if (size > 2_000_000) throw new Error("Oversize response");
        chunks.push(chunk);
      }
    }
    const value = await parse(Buffer.concat(chunks).toString("utf8"), response.status, retry);
    observe(name, 200);
    return value;
  } catch (error) {
    const safeError =
      error instanceof ServiceError
        ? error
        : signal.aborted
          ? new ServiceError(504, "The provider timed out.")
          : new ServiceError(502, "The provider returned an unavailable or invalid response.");
    if (safeError.code !== 400 && safeError.code !== 404) observe(name, safeError.code);
    throw safeError;
  }
}
