"use client";

import { LoaderCircle, Settings2, X } from "lucide-react";
import { useState } from "react";
import toast from "react-hot-toast";
import { setUserPreferences, type ThemePreference, type UserPreferences } from "../redux/slices/User";
import { useAppDispatch, useAppSelector } from "../redux/store";

export default function UserSettings({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const dispatch = useAppDispatch();
  const user = useAppSelector((state) => state.user.userInfo);
  const [saving, setSaving] = useState(false);
  const [optimisticNavigator, setOptimisticNavigator] = useState<
    boolean | null
  >(null);
  const [optimisticTheme, setOptimisticTheme] = useState<ThemePreference | null>(null);
  if (!open || !user) return null;

  const showMessageNavigator =
    optimisticNavigator ?? user.preferences?.showMessageNavigator ?? true;
  const theme = optimisticTheme ?? user.preferences?.theme ?? "system";

  async function savePreferences(update: Partial<UserPreferences>) {
    const previousPreferences: UserPreferences = {
      showMessageNavigator: user.preferences?.showMessageNavigator ?? true,
      theme: user.preferences?.theme ?? "system",
    };
    // Apply locally first so the UI (including the workspace theme) responds
    // immediately; restore the previous value if the server rejects the save.
    dispatch(setUserPreferences(update));
    setSaving(true);
    try {
      const response = await fetch("/api/auth/user/preferences", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Session-Request": "1",
        },
        credentials: "include",
        body: JSON.stringify(update),
        signal: AbortSignal.timeout(10_000),
      });
      const result = (await response.json().catch(() => null)) as {
        data?: { preferences?: UserPreferences };
        message?: string;
      } | null;
      const preferences = result?.data?.preferences;
      if (
        !response.ok ||
        !preferences ||
        typeof preferences.showMessageNavigator !== "boolean" ||
        !["system", "light", "dark"].includes(preferences.theme)
      ) {
        throw new Error(result?.message || "Could not save this preference.");
      }
      dispatch(setUserPreferences(preferences));
      setOptimisticNavigator(null);
      setOptimisticTheme(null);
    } catch (error) {
      dispatch(setUserPreferences(previousPreferences));
      setOptimisticNavigator(null);
      setOptimisticTheme(null);
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not save this preference.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function toggleNavigator() {
    if (saving) return;
    const next = !showMessageNavigator;
    setOptimisticNavigator(next);
    await savePreferences({ showMessageNavigator: next });
  }

  async function changeTheme(next: ThemePreference) {
    if (saving || next === theme) return;
    setOptimisticTheme(next);
    await savePreferences({ theme: next });
  }

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-70 grid place-items-center bg-black/65 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="w-full max-w-lg rounded-3xl border border-borderhl bg-bgpri p-5 text-txpri shadow-2xl sm:p-7"
      >
        <header className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-txsec">
              <Settings2 size={18} aria-hidden="true" />
              <span className="text-xs uppercase tracking-[0.18em]">
                Preferences
              </span>
            </div>
            <div className="flex mt-2 items-center flex-nowrap gap-1">
              <h2 id="settings-title" className="text-xl font-semibold">
                User settings
              </h2>
              {saving && (
                <LoaderCircle
                  size={16}
                  className="animate-spin text-blue-500"
                />
              )}
            </div>
            <p className="mt-1 text-sm text-txsec">
              Personalize how your chat workspace behaves.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="grid size-8 place-items-center rounded-lg text-txsec hover:bg-bgsec hover:text-txpri"
          >
            <X size={17} />
          </button>
        </header>

        <div className="mt-6 rounded-2xl border border-border bg-bgsec/45 p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h3 className="font-medium">Message navigator</h3>
              <p className="mt-1 text-sm leading-5 text-txsec">
                Show the right-side markers for quickly jumping between your
                messages. This also works on mobile.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={showMessageNavigator}
              aria-busy={saving}
              aria-label="Toggle message navigator"
              disabled={saving}
              onClick={() => void toggleNavigator()}
              className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full border border-borderhl/60 transition-colors flex items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-borderhl disabled:cursor-wait ${showMessageNavigator ? "bg-pri" : "bg-borderhl"}`}
            >
              <span
                className={`absolute left-0.5 size-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${showMessageNavigator ? "translate-x-6" : "translate-x-0"}`}
              />
            </button>
          </div>
        </div>
        <div className="mt-3 rounded-2xl border border-border bg-bgsec/45 p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h3 className="font-medium">Theme</h3>
              <p className="mt-1 text-sm leading-5 text-txsec">Choose a fixed theme or follow your device appearance.</p>
            </div>
            <select value={theme} disabled={saving} aria-label="Choose theme" onChange={(event) => void changeTheme(event.target.value as ThemePreference)}
              className="shrink-0 rounded-lg border border-borderhl bg-bgpri px-2.5 py-2 text-sm text-txpri outline-none focus-visible:outline-2 focus-visible:outline-borderhl disabled:cursor-wait">
              <option value="system">System</option>
              <option value="dark">Dark</option>
              <option value="light">Light</option>
            </select>
          </div>
        </div>
      </section>
    </div>
  );
}
