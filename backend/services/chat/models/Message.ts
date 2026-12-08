import mongoose from "mongoose";
export interface IMessage {
  chatId: mongoose.Types.ObjectId;
  role: "ai" | "user";
  content: string;
  images: string[];
  requestId?: string;
  createdAt: Date;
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
    requestId: String,
  },
  { timestamps: true },
);
messageSchema.index({ chatId: 1, requestId: 1 }, {
  partialFilterExpression: { requestId: { $exists: true } },
});
messageSchema.index({ chatId: 1, createdAt: -1, _id: -1 });
export default mongoose.model<IMessage>("message", messageSchema);
