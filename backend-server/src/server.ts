import { networkInterfaces } from "node:os";
import app from "./app.js";

const port = Number(process.env.PORT || 4000);
const development = process.env.NODE_ENV === "development";
const server = app.listen({ port, ...(development && { host: "0.0.0.0" }) }, () => {
  const address = server.address();
  if (!address || typeof address === "string") return;
  console.log("Server running successfully");
  console.log(`Local:   http://localhost:${address.port}`);
  if (!development) return;

  try {
    for (const entries of Object.values(networkInterfaces())) {
      for (const entry of entries ?? []) {
        if (entry.family === "IPv4" && !entry.internal) {
          console.log(`Network: http://${entry.address}:${address.port}`);
        }
      }
    }
  } catch {
    console.warn("Could not enumerate network interfaces.");
  }
});
