import { Router } from "express";
import { article, news } from "../controllers/newsController.js";

const router = Router();
router.get("/", news);
router.get("/:id", article);
export default router;
