import { Router } from "express";
import { redirectSite } from "../controllers/siteController.js";

const router = Router();
router.get("/:id", redirectSite);
export default router;
