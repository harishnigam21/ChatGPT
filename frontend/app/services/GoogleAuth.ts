import { isAxiosError } from "axios";
import { FirebaseError } from "firebase/app";
import { GoogleAuthProvider, signInWithPopup } from "firebase/auth";
import { eAxios } from "@/utils/axios";
import { getFirebaseAuth } from "@/utils/firebase";
import type { User } from "../redux/slices/User";
import type { Data } from "@/types/data";

export async function LogInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(getFirebaseAuth(), new GoogleAuthProvider());
  const token = await result.user.getIdToken();
  const { data } = await eAxios.post<Data<User>>(
    "api/auth/login",
    { token },
    {
      headers: { "X-Session-Request": "1" },
      timeout: 15_000,
    },
  );
  if (!data?.data?._id) throw new Error("Google sign-in returned an incomplete session. Please try again.");
  return data.data;
}

export function googleLoginError(error: unknown): string {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case "auth/popup-closed-by-user":
      case "auth/cancelled-popup-request":
        return "Sign-in was cancelled. Select Continue with Google to try again.";
      case "auth/popup-blocked":
        return "Your browser blocked the sign-in popup. Allow popups for this site and try again.";
      case "auth/network-request-failed":
        return "Couldn't reach Google. Check your connection and try again.";
      case "auth/unauthorized-domain":
      case "auth/operation-not-allowed":
      case "auth/invalid-api-key":
        return "Google sign-in is unavailable for this site.";
      case "auth/account-exists-with-different-credential":
        return "This email is already linked to another sign-in method.";
      default:
        return "Google couldn't complete sign-in. Please try again.";
    }
  }

  if (isAxiosError(error)) {
    if (error.response?.status === 401) return "Your Google session expired. Please sign in again.";
    if (error.response?.status === 409) return "This email is already linked to another account.";
    if (error.response?.status === 422) return "Use a Google account with a verified email address.";
    if (error.response?.status === 429) return "Too many sign-in attempts. Wait a moment and try again.";
    return "Couldn't start your app session. Check your connection and try again.";
  }

  return error instanceof Error ? error.message : "Couldn't sign in. Please try again.";
}
