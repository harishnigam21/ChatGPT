import express from "express";
import { LogIn } from "../controllers/Auth";
import { refreshSession } from "../controllers/Session";
const router = express.Router();
router.route("/login").post(LogIn);
router.post("/refresh", refreshSession);
export default router;
