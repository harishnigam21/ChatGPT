import type { Types } from "mongoose";
import type { AuthUser } from "../types/AuthRequest";
import { signedProfilePictureUrl } from "./cloudinary";

export const profileFields = "firstName lastName email gender dob fid pic picFallbackKey preferences";

export function publicProfile(user: {
  _id: Types.ObjectId;
  firstName: string;
  lastName?: string | null;
  email: string;
  gender?: AuthUser["gender"] | null;
  dob?: string | null;
  fid?: string | null;
  pic?: string | null;
  picFallbackKey?: string | null;
  preferences?: {
    showMessageNavigator?: boolean;
    theme?: "system" | "light" | "dark";
  } | null;
}): AuthUser {
  return {
    _id: user._id.toString(),
    firstName: user.firstName,
    lastName: user.lastName ?? null,
    email: user.email,
    gender: user.gender ?? "other",
    dob: user.dob ?? "",
    fid: user.fid ?? null,
    pic: user.pic ?? null,
    picFallback: user.picFallbackKey ? signedProfilePictureUrl(user.picFallbackKey) : null,
    preferences: {
      showMessageNavigator: user.preferences?.showMessageNavigator !== false,
      theme: user.preferences?.theme === "light" || user.preferences?.theme === "dark"
        ? user.preferences.theme
        : "system",
    },
  };
}
