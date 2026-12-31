"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import PhoneOtpPanel from "@/components/auth/PhoneOtpPanel";
import { GoogleIcon } from "@/components/auth/ProviderButtons";
import { LastUsedBadge } from "@/components/auth/LastUsedBadge";
import PasswordSetupModal from "@/components/auth/PasswordSetupModal";
import { ensureReporterProvisioned } from "@/components/auth/provisionReporter";
import { useAuth, type SessionClaims } from "@/components/auth/AuthProvider";
import { getClientAuth } from "@/lib/firebase";
import { homeFor } from "@/lib/nav";
import { setLastAuthMethod } from "@/lib/lastAuthMethod";

function friendlyGoogleError(err: unknown): string {
  const message = err instanceof Error ? err.message : "";
  if (message.includes("operation-not-allowed")) {
    return "Google sign-in isn't enabled yet. Ask an admin to enable the Google provider in Firebase.";
  }
  if (message.includes("unauthorized-domain")) {
    return "This domain isn't authorized for sign-in. Add it in Firebase Authentication settings.";
  }
  if (message.includes("popup-blocked")) return "POPUP_BLOCKED";
  if (message.includes("redirect-initiated") || message.includes("Opening Google sign-in")) {
    return "REDIRECT_INITIATED";
  }
  if (message.includes("popup-closed-by-user")) {
    return "You closed the Google sign-in window. Tap Continue with Google to try again.";
  }
  if (message.includes("cancelled-popup-request")) {
    return "The Google sign-in was interrupted. Tap Continue with Google to try again.";
  }
  return "Google sign-in failed. Please try again.";
}

function PhoneLoginInner() {
  const router = useRouter();
  const { user, claims, ready, refreshClaims, loginWithGoogle, loginWithGoogleRedirect } = useAuth();
  const redirected = useRef(false);
  const initialSessionChecked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [showFullPageGoogle, setShowFullPageGoogle] = useState(false);
  const [googleRedirectNote, setGoogleRedirectNote] = useState(false);

  const goHome = useCallback(
    (session: SessionClaims) => {
      router.replace(homeFor(session));
    },
    [router]
  );

  useEffect(() => {
    if (!ready || initialSessionChecked.current) return;
    initialSessionChecked.current = true;
    if (!user || !claims || redirected.current) return;
    redirected.current = true;
    router.replace(homeFor(claims));
  }, [ready, user, claims, router]);

  const handlePhoneVerified = useCallback(async () => {
    await ensureReporterProvisioned();
    setLastAuthMethod("phone");
    const session = await refreshClaims(true);
    goHome(session);
  }, [goHome, refreshClaims]);

  const submitGoogle = useCallback(async () => {
    setGoogleError(null);
    setShowFullPageGoogle(false);
    setGoogleRedirectNote(false);
    setBusy(true);
    try {
      const result = await loginWithGoogle();
      void ensureReporterProvisioned().catch(() => undefined);
      setLastAuthMethod("google");

      const currentUser = getClientAuth().currentUser;
      if (currentUser) {
        const hasPasswordProvider = currentUser.providerData.some((provider) => provider.providerId === "password");
        const hasPhoneProvider = currentUser.providerData.some((provider) => provider.providerId === "phone");
        if (!hasPasswordProvider && !hasPhoneProvider && !result.hasPassword) {
          setNeedsPassword(true);
          return;
        }
      }

      const session = await refreshClaims();
      goHome(session);
    } catch (err) {
      const friendly = friendlyGoogleError(err);
      if (friendly === "REDIRECT_INITIATED") {
        setGoogleRedirectNote(true);
        return;
      }
      if (friendly === "POPUP_BLOCKED") {
        try {
          await loginWithGoogleRedirect();
          setGoogleRedirectNote(true);
        } catch {
          setShowFullPageGoogle(true);
        }
        return;
      }
      setGoogleError(friendly);
    } finally {
      setBusy(false);
    }
  }, [goHome, loginWithGoogle, loginWithGoogleRedirect, refreshClaims]);

  const handlePasswordSetupComplete = useCallback(async () => {
    setNeedsPassword(false);
    const session = await refreshClaims();
    goHome(session);
  }, [goHome, refreshClaims]);

  return (
    <>
      <div className="card w-full">
        <h2 className="font-display text-xl font-semibold text-ink">Sign in with phone</h2>
        <p className="mt-1 text-sm text-slate">
          Verify your phone number with a one-time SMS code.
        </p>

        <div className="relative mt-5 rounded-2xl border border-silver px-10 py-8 max-md:px-4 max-md:py-3">
          <PhoneOtpPanel onVerified={handlePhoneVerified} />
          <LastUsedBadge method="phone" />
        </div>

        <div className="mt-4 flex items-center gap-3 text-xs text-stone">
          <span className="h-px flex-1 bg-silver" aria-hidden />
          or
          <span className="h-px flex-1 bg-silver" aria-hidden />
        </div>

        <div className="mt-3 flex flex-col gap-2">
          <div className="relative">
            <button
              type="button"
              onClick={() => void submitGoogle()}
              disabled={busy}
              className="btn btn-secondary w-full max-md:whitespace-normal"
            >
              <GoogleIcon />
              Continue with Google
            </button>
            <LastUsedBadge method="google" />
          </div>
          <Link href="/login" className="btn btn-secondary w-full">
            Sign in with email
          </Link>
          <Link href="/signup" className="btn btn-ghost w-full">
            Create account
          </Link>
        </div>

        {googleRedirectNote && (
          <p className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
            Taking you to Google to sign in — you&apos;ll come straight back here.
          </p>
        )}
        {googleError && <p role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{googleError}</p>}
        {showFullPageGoogle && (
          <div className="mt-3 rounded-lg bg-warning-soft px-3 py-2.5 text-sm text-warning">
            <p>Your browser blocked the Google popup, so sign-in can&apos;t open over this page here.</p>
            <button
              type="button"
              className="mt-1.5 font-medium text-accent hover:underline"
              onClick={() => void loginWithGoogleRedirect()}
            >
              Continue with full-page Google sign-in →
            </button>
          </div>
        )}
      </div>
      <PasswordSetupModal open={needsPassword} onComplete={() => void handlePasswordSetupComplete()} />
    </>
  );
}

export default function PhoneLoginPage() {
  return <PhoneLoginInner />;
}
