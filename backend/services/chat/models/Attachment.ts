import mongoose from "mongoose";

export interface IAttachment {
  chatId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  name: string;
  kind: "document" | "image";
  mimeType: string;
  size: number;
  extractedText: string;
  pageCount?: number;
  storageKey?: string;
  width?: number;
  height?: number;
  createdAt: Date;
  updatedAt: Date;
}

const attachmentSchema = new mongoose.Schema<IAttachment>(
  {
    chatId: { type: mongoose.Schema.Types.ObjectId, ref: "chat", required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
    name: { type: String, required: true, maxlength: 160 },
    kind: { type: String, enum: ["document", "image"], default: "document" },
    mimeType: { type: String, required: true, maxlength: 120 },
    size: { type: Number, required: true, min: 1, max: 5 * 1024 * 1024 },
    extractedText: { type: String, default: "", maxlength: 120_000 },
    pageCount: { type: Number, min: 1 },
    storageKey: { type: String, maxlength: 300 },
    width: { type: Number, min: 1, max: 20_000 },
    height: { type: Number, min: 1, max: 20_000 },
  },
  { timestamps: true },
);

attachmentSchema.index({ chatId: 1, userId: 1, createdAt: -1 });

export default mongoose.model<IAttachment>("attachment", attachmentSchema);
