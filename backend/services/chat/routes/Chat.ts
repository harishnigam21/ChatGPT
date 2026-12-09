import express from "express";
import jwtVerifier from "../middlewares/jwtVerifier";
import { requireAgent } from "../middlewares/requireAgent";
import {
  deleteChat,
  getChat,
  getTitle,
  newChat,
  pinChat,
  recentChatList,
  renameChat,
  unpinChat,
} from "../controllers/Chat";
import { getTurn, saveMemorySummary, saveTurn } from "../controllers/Messages";
const router = express.Router();
router.route("/new").post(jwtVerifier, newChat);
router.route("/pin/:id").patch(jwtVerifier, pinChat);
router.route("/unpin/:id").patch(jwtVerifier, unpinChat);
router.route("/recent").get(jwtVerifier, recentChatList);
router.route("/:id").get(jwtVerifier, getChat);
router.route("/:id").delete(jwtVerifier, deleteChat);
router.route("/:id").patch(jwtVerifier, renameChat);
router.route("/title/:id").get(jwtVerifier, getTitle);
router.get("/turn/:id/:requestId", jwtVerifier, getTurn);
router.patch("/memory/:id", requireAgent, jwtVerifier, saveMemorySummary);
router.post("/turn", requireAgent, jwtVerifier, saveTurn);
export default router;
