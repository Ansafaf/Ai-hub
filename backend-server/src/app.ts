import "dotenv/config";
import express from "express";
import cors from "cors";
import routes from "./routes/serverRoutes.js";
import { errorHandler } from "./middleware/errorHandler.js";

const app = express();
app.use(cors({
  origin: [
    "http://localhost:5173",
    "https://ai-hub-tau-neon.vercel.app"
  ]
}));
app.get("/", (_req, res) => {
  res.send("backend is running");
});
app.use("/api", routes);
app.use((_req, res) => {
  res
    .status(404)
    .json({ success: false, message: "Route not found", status: "unknown" });
});
app.use(errorHandler);
export default app;
