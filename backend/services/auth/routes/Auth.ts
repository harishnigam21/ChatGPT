import express from "express";
import { LogIn } from "../controllers/Auth";
import { logoutSession, refreshSession } from "../controllers/Session";
const router = express.Router();
router.route("/login").post(LogIn);
router.post("/refresh", refreshSession);
router.post("/logout", logoutSession);
export default router;
