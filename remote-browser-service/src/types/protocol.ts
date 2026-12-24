export type Command =
  | { type: "click"; x: number; y: number }
  | { type: "scroll"; delta: number }
  | { type: "key"; key: string }
  | { type: "resize"; width: number; height: number }
  | { type: "search"; query: string }
  | { type: "back" | "forward" | "refresh" | "ping" | "close" };

const keys = new Set([
  "Backspace",
  "Delete",
  "Enter",
  "Tab",
  "ArrowUp",
  "ArrowDown",
  "ArrowRight",
  "ArrowLeft",
  "Home",
  "End",
  "PageDown",
  "PageUp",
  "Escape",
]);
function bounded(n: unknown, max: number): n is number {
  return typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max;
}

export function parseCommand(text: string): Command | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const { type, x, y, delta, key, width, height, query } = value as Record<string, unknown>;
  switch (type) {
    case "click":
      return bounded(x, 1) && bounded(y, 1) ? { type, x, y } : null;
    case "scroll":
      return typeof delta === "number" && Math.abs(delta) <= 1200 ? { type, delta } : null;
    case "key":
      return typeof key === "string" && (keys.has(key) || /^[^\p{C}]$/u.test(key))
        ? { type, key }
        : null;
    case "resize":
      return bounded(width, 1440) &&
        bounded(height, 900) &&
        Number.isInteger(width) &&
        Number.isInteger(height) &&
        width >= 320 &&
        height >= 240
        ? { type, width, height }
        : null;
    case "search":
      return typeof query === "string" && query.trim().length > 0 && query.length <= 120 && !/[\p{C}]/u.test(query)
        ? { type, query: query.trim() }
        : null;
    case "back":
    case "forward":
    case "refresh":
    case "ping":
    case "close":
      return { type };
    default:
      return null;
  }
}
