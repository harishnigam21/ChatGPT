import mongoose from "mongoose";
export interface IMessage {
  chatId: mongoose.Types.ObjectId;
  role: "ai" | "user";
  content: string;
  images: string[];
  sources: MessageSource[];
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
