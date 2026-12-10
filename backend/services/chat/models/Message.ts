import mongoose from "mongoose";
export interface MessageUsage {
  provider: string;
  model: string;
  durationMs: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}
export interface IMessage {
  chatId: mongoose.Types.ObjectId;
  role: "ai" | "user";
  content: string;
  images: string[];
  attachments: MessageAttachment[];
  sources: MessageSource[];
  usage?: MessageUsage;
  requestId?: string;
  turnId?: string;
  variant?: number;
  active: boolean;
  createdAt: Date;
}
export interface MessageSource {
  title: string;
  url: string;
  snippet?: string;
  publishedDate?: string;
}
export interface MessageAttachment {
  attachmentId: string;
  kind: "document" | "image";
  name: string;
  mimeType: string;
  size: number;
  pageCount?: number;
  width?: number;
  height?: number;
}

const messageUsageSchema = new mongoose.Schema<MessageUsage>({
  provider: { type: String, required: true, maxlength: 40 },
  model: { type: String, required: true, maxlength: 160 },
  durationMs: { type: Number, required: true, min: 0, max: 900_000 },
  inputTokens: { type: Number, min: 0 },
  outputTokens: { type: Number, min: 0 },
  totalTokens: { type: Number, min: 0 },
}, { _id: false });

const messageSchema = new mongoose.Schema<IMessage>(
  {
    chatId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "chat",
      required: true,
    },
    role: {
      type: String,
      required: true,
      enum: ["ai", "user"],
      default: "ai",
    },
    content: {
      type: String,
      required: true,
    },
    images: {
      type: [String],
      default: null,
    },
    attachments: {
      type: [{
        _id: false,
        attachmentId: { type: String, required: true },
        kind: { type: String, enum: ["document", "image"], default: "document" },
        name: { type: String, required: true, maxlength: 160 },
        mimeType: { type: String, required: true, maxlength: 120 },
        size: { type: Number, required: true, min: 1, max: 5 * 1024 * 1024 },
        pageCount: { type: Number, min: 1 },
        width: { type: Number, min: 1, max: 20_000 },
        height: { type: Number, min: 1, max: 20_000 },
      }],
      default: [],
    },
    sources: {
      type: [{
        _id: false,
        title: { type: String, required: true, maxlength: 200 },
        url: { type: String, required: true, maxlength: 2048 },
        snippet: { type: String, maxlength: 500 },
        publishedDate: { type: String, maxlength: 80 },
      }],
      default: [],
    },
    usage: { type: messageUsageSchema, required: false },
    requestId: String,
    turnId: String,
    variant: {
      type: Number,
      default: 0,
    },
    active: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true },
);
messageSchema.index({ chatId: 1, requestId: 1 }, {
  partialFilterExpression: { requestId: { $exists: true } },
});
messageSchema.index({ chatId: 1, turnId: 1, role: 1 });
messageSchema.index({ chatId: 1, createdAt: -1, _id: -1 });
export default mongoose.model<IMessage>("message", messageSchema);
