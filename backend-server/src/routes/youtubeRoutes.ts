import { Router } from "express";
import { channel, search, video } from "../controllers/youtubeController.js";

const router = Router();
router.get("/search", search);
router.get("/videos/:videoId", video);
router.get("/channels/:channelId", channel);
export default router;
