import mongoose from "mongoose";
export interface IChat extends Document {
  title: string;
  userId: mongoose.Types.ObjectId;
  pinned: boolean;
  createdAt: Date;
  updatedAt: Date;
  historyVersion?: number;
  creationRequestId?: string;
}
const ChatSchema = new mongoose.Schema<IChat>(
  {
    title: {
      type: String,
      required: true,
      default: "New Chat",
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
      required: true,
    },
    pinned: {
      type: Boolean,
      default: false,
    },
    historyVersion: Number,
    creationRequestId: String,
  },
  { timestamps: true },
);
ChatSchema.index({ userId: 1, createdAt: -1, _id: -1 });
export default mongoose.model<IChat>("chat", ChatSchema);
