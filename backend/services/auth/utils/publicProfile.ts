import type { Types } from "mongoose";
import type { AuthUser } from "../types/AuthRequest";

export const profileFields = "firstName lastName email gender dob fid pic";

export function publicProfile(user: {
  _id: Types.ObjectId;
  firstName: string;
  lastName?: string | null;
  email: string;
  gender?: AuthUser["gender"] | null;
  dob?: string | null;
  fid?: string | null;
  pic?: string | null;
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
  };
}
