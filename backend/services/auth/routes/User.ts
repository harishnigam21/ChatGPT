import express from "express";
import { getUser, updatePreferences } from "../controllers/Auth";
import jwtVerifier from "../middlewares/jwtVerifier";
const router = express.Router();
router.route("/user").get(jwtVerifier, getUser);
router.route("/user/preferences").patch(jwtVerifier, updatePreferences);
export default router;
