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
  searchMessages,
  unpinChat,
} from "../controllers/Chat";
import { getTurn, saveMemorySummary, saveTurn, selectTurnVariant } from "../controllers/Messages";
import { getAttachmentForAgent, getAttachmentUrl, uploadAttachment } from "../controllers/Attachments";
import { getUsage } from "../controllers/Usage";
const router = express.Router();
router.route("/new").post(jwtVerifier, newChat);
router.route("/pin/:id").patch(jwtVerifier, pinChat);
router.route("/unpin/:id").patch(jwtVerifier, unpinChat);
router.route("/recent").get(jwtVerifier, recentChatList);
router.route("/usage").get(jwtVerifier, getUsage);
router.get("/search", jwtVerifier, searchMessages);
router.route("/:id").get(jwtVerifier, getChat);
router.route("/:id").delete(jwtVerifier, deleteChat);
router.route("/:id").patch(jwtVerifier, renameChat);
router.patch("/:id/turn/:turnId/variant", jwtVerifier, selectTurnVariant);
router.route("/title/:id").get(jwtVerifier, getTitle);
router.get("/turn/:id/:requestId", jwtVerifier, getTurn);
router.patch("/memory/:id", requireAgent, jwtVerifier, saveMemorySummary);
router.post("/turn", requireAgent, jwtVerifier, saveTurn);
router.post("/:id/attachments", jwtVerifier, uploadAttachment);
router.get("/:id/attachments/:attachmentId/url", jwtVerifier, getAttachmentUrl);
router.get("/:id/attachments/:attachmentId", requireAgent, jwtVerifier, getAttachmentForAgent);
export default router;
