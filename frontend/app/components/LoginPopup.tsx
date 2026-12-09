"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FcGoogle } from "react-icons/fc";
import { loginSwitch } from "../redux/slices/Popup";
import { setLoginStatus, setUser } from "../redux/slices/User";
import { useAppDispatch, useAppSelector } from "../redux/store";

export default function LoginPopup() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const googleButton = useRef<HTMLButtonElement>(null);
  const open = useAppSelector((store) => store.popup.login);
  const expired = useAppSelector((store) => store.user.loginStatus === "expired");
  const dispatch = useAppDispatch();
  const router = useRouter();

  useEffect(() => {
    if (open) googleButton.current?.focus();
  }, [open]);

  function close() {
    if (busy.current) return;
    setError(null);
    dispatch(loginSwitch(false));
  }

  async function signIn() {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError(null);
    const { googleLoginError, LogInWithGoogle } = await import("../services/GoogleAuth").catch(() => ({
      googleLoginError: () => "Couldn't load Google sign-in. Please try again.",
      LogInWithGoogle: async () => { throw new Error("Google sign-in module unavailable"); },
    }));
    try {
      const user = await LogInWithGoogle();
      dispatch(setUser(user));
      dispatch(setLoginStatus("authenticated"));
      dispatch(loginSwitch(false));
      router.refresh();
    } catch (error) {
      setError(googleLoginError(error));
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  if (!open) return null;

  return (
    <section
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-title"
      className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-sm"
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
    >
      <div className="relative flex w-100 max-w-9/10 flex-col items-center gap-3 rounded-xl bg-bgsec p-8">
        <h2 id="login-title" className="text-2xl">Log in or sign up</h2>
        <p className="text-center font-light">
          {expired ? "Your session expired. Log in again to continue." : "Log in to access your saved chats."}
        </p>
        <button
          ref={googleButton}
          type="button"
          className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-borderhl bg-bgpri/30 p-3 hover:bg-transparent disabled:cursor-wait"
          onClick={() => void signIn()}
          aria-busy={loading}
          disabled={loading}
        >
          {loading ? (
            <>
              <span className="sr-only">Signing in with Google</span>
              <span aria-hidden="true" className="size-6 rounded-full bg-current opacity-15 motion-safe:animate-pulse" />
              <span aria-hidden="true" className="h-3 w-32 rounded-full bg-current opacity-15 motion-safe:animate-pulse" />
            </>
          ) : (
            <>
              <FcGoogle className="size-6" aria-hidden="true" />
              <span className="font-medium">Continue with Google</span>
            </>
          )}
        </button>
        {error && <p role="alert" className="text-center text-sm text-red-300">{error}</p>}
        <button
          type="button"
          aria-label="Close sign-in"
          onClick={close}
          disabled={loading}
          className="absolute top-5 right-5 rounded p-1 text-txpri hover:bg-bgpri disabled:opacity-50"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
