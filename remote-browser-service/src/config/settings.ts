function numberSetting(name: string, fallback: number, min: number, max: number) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < min || value > max) throw Error("Invalid " + name);
  return value;
}

export const settings = {
  host: process.env.HOST || (process.env.RENDER === "true" ? "0.0.0.0" : "127.0.0.1"),
  port: numberSetting("PORT", 4100, 1, 65535),
  appOrigin: process.env.APP_ORIGIN || "http://localhost:5173",
  maxSessions: numberSetting("MAX_SESSIONS", 2, 1, 8),
  idleMs: numberSetting("IDLE_SECONDS", 120, 2, 300) * 1000,
  lifetimeMs: numberSetting("SESSION_SECONDS", 600, 5, 900) * 1000,
  publicOrigin: process.env.PUBLIC_DEMO_ORIGIN?.trim() || "",
  trustProxy: process.env.TRUST_ONE_PROXY === "true",
};
const app = new URL(settings.appOrigin);
if (
  app.origin !== settings.appOrigin ||
  !(
    app.protocol === "https:" ||
    (app.protocol === "http:" && ["localhost", "127.0.0.1"].includes(app.hostname))
  )
) {
  throw Error("APP_ORIGIN must be an exact HTTPS origin or local development origin.");
}

export const sites = {
  demo: { enabled: true, origin: settings.publicOrigin || "https://demo.test" },
  "middle-east-eye": { enabled: true, origin: "https://www.middleeasteye.net" },
  youtube: { enabled: false },
} as const;
