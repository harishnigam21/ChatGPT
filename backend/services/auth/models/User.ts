import mongoose from "mongoose";
export interface IUser extends Document {
  fid: string | null;
  firstName: string;
  lastName: string | null;
  email: string;
  gender: string;
  dob: string;
  pic: string | null;
  picFallbackKey: string | null;
  password: string;
  refreshToken: string;
  sessionId?: string;
  preferences: {
    showMessageNavigator: boolean;
    theme: "system" | "light" | "dark";
  };
}
const UserSchema = new mongoose.Schema(
  {
    fid: {
      type: String,
      default: null,
    },
    firstName: {
      type: String,
      required: true,
    },
    lastName: String,
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    gender: {
      type: String,
      enum: ["male", "female", "other"],
      default: "other",
    },
    dob: {
      type: String,
      default: "",
    },
    pic: {
      type: String,
      default: null,
    },
    // Private Cloudinary copy of the provider avatar. The key is kept instead
    // of a signed URL so a fresh URL can be generated for every response.
    picFallbackKey: {
      type: String,
      default: null,
    },
    password: {
      type: String,
      default: null,
    },
    sessionId: { type: String, select: false },
    previousRefreshToken: { type: String, select: false },
    previousRefreshUntil: { type: Date, select: false },
    refreshToken: {
      type: String,
      select: false,
      default: "",
    },
    preferences: {
      showMessageNavigator: {
        type: Boolean,
        default: true,
      },
      theme: {
        type: String,
        enum: ["system", "light", "dark"],
        default: "system",
      },
    },
  },
  { timestamps: true },
);
UserSchema.index({ fid: 1 }, {
  unique: true,
  partialFilterExpression: { fid: { $type: "string" } },
});
export default mongoose.model("user", UserSchema);
