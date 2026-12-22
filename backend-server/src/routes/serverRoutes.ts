import { json } from "express";
import { chat } from "../controllers/chat.js";
import { Router } from "express";
import { health, serverInfo } from "../controllers/serverController.js";
const router = Router();
router.get("/health", health);
router.get("/server-info", serverInfo);
router.post("/chat", json({ limit: "1mb" }), chat);
export default router;
