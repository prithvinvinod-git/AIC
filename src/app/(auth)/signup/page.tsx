"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createUserWithEmailAndPassword, fetchSignInMethodsForEmail, sendEmailVerification, updateProfile, type User } from "firebase/auth";
import { getClientAuth } from "@/lib/firebase";
import { useAuth } from "@/components/auth/AuthProvider";
import { GoogleIcon } from "@/components/auth/ProviderButtons";
import { LastUsedBadge } from "@/components/auth/LastUsedBadge";
import PhoneOtpPanel from "@/components/auth/PhoneOtpPanel";
import { ensureReporterProvisioned } from "@/components/auth/provisionReporter";
import { api } from "@/lib/clientApi";
import { capitalizeName } from "@/lib/format";
import { setLastAuthMethod } from "@/lib/lastAuthMethod";
import { COLLEGES, DEPARTMENTS_BY_COLLEGE, type College } from "@/lib/constants";
import PasswordSetupModal from "@/components/auth/PasswordSetupModal";

function friendlyAuthError(err: unknown): string {
  const msg = err instanceof Error ? err.message : "";
  // Server-side provisioning failures arrive as ApiError with the server's
  // own message (e.g. "Internal server error." when Admin SDK env is missing
  // on Vercel) — show it instead of a generic failure so the cause is visible.
  if (err instanceof Error && err.name === "ApiError") {
    return msg.includes("Internal server error")
      ? "Account created, but server setup failed. Please sign in — if this repeats, the server's Firebase Admin keys need checking in Vercel."
      : msg;
  }
  if (msg.includes("email-already-in-use")) return "An account with this email already exists.";
  if (msg.includes("invalid-email")) return "Please enter a valid email address.";
  if (msg.includes("weak-password")) return "Password is too weak. Use at least 6 characters.";
  if (msg.includes("operation-not-allowed"))
    return "Google sign-in isn't enabled yet — ask an admin to enable the Google provider in Firebase Console → Authentication → Sign-in method.";
  if (msg.includes("unauthorized-domain"))
    return "This domain isn't authorized for sign-in. Add it in Firebase Console → Authentication → Settings → Authorized domains.";
  if (msg.includes("popup-blocked"))
    return "POPUP_BLOCKED";
  if (msg.includes("redirect-initiated") || msg.includes("Opening Google sign-in"))
    return "REDIRECT_INITIATED";
  if (msg.includes("popup-closed-by-user"))
    return "You closed the Google sign-in window. Tap Continue with Google to try again.";
  if (msg.includes("cancelled-popup-request"))
    return "The Google sign-in was interrupted. Tap Continue with Google to try again.";
  return "Sign up failed. Please try again.";
}

export default function SignupPage() {
  const { user, claims, ready, loginWithGoogle, loginWithGoogleRedirect, refreshClaims } = useAuth();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [college, setCollege] = useState<College | "">("");
  const [department, setDepartment] = useState("");
  const [password, setPassword] = useState("");
  const [signupMethod, setSignupMethod] = useState<"email" | "phone">("email");
  const [phoneName, setPhoneName] = useState("");
  const [phoneCollege, setPhoneCollege] = useState<College | "">("");
  const [phoneDepartment, setPhoneDepartment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showGoogleGlow, setShowGoogleGlow] = useState(false);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [showFullPageGoogle, setShowFullPageGoogle] = useState(false);
  const redirectedHome = useRef(false);
  const initialSessionChecked = useRef(false);

  // Redirect-return landing (installed-app Google flow): already signed in
  // on return — go to the role home instead of showing the signup form.
  useEffect(() => {
    if (!ready || initialSessionChecked.current) return;
    initialSessionChecked.current = true;
    if (!user || !claims || redirectedHome.current) return;
    redirectedHome.current = true;
    router.replace("/");
  }, [ready, user, claims, router]);

  const submit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      setShowGoogleGlow(false);
      if (!college || !department) {
        setError("Please select your college and department.");
        return;
      }
      setBusy(true);
      try {
        const auth = getClientAuth();
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const fullName = name.trim();
        await updateProfile(cred.user, { displayName: capitalizeName(fullName) });
        await sendEmailVerification(cred.user, {
          url: `${window.location.origin}/verify-email`,
          handleCodeInApp: true,
        });
        // fromQueue: signup provisioning must hit the server now. Through
        // the offline queue a server rejection would be swallowed as a
        // queued write and the user would land unprovisioned with no error.
        await api(
          "/api/auth/self-provision",
          {
            method: "POST",
            body: JSON.stringify({
              name: fullName,
              email: email.trim(),
              college,
              department,
            }),
          },
          { fromQueue: true }
        );
        // Force a token refresh so the freshly-minted requiresEmailVerification
        // claim is visible immediately — AppShell then sends the user to the
        // verify-email screen instead of letting them wander over 403s.
        await refreshClaims(true);
        setLastAuthMethod("email");
        router.replace("/");
      } catch (err) {
        setError(friendlyAuthError(err));
      } finally {
        setBusy(false);
      }
    },
    [name, email, password, college, department, router, refreshClaims]
  );

  const submitPhoneSignup = useCallback(
    async (phoneUser: User) => {
      setBusy(true);
      setError(null);
      try {
        const fullName = phoneName.trim();
        if (!fullName || !phoneCollege || !phoneDepartment) {
          throw new Error("Please enter your name and select your college and department before verifying your phone.");
        }
        await updateProfile(phoneUser, { displayName: capitalizeName(fullName) });
        await api(
          "/api/auth/self-provision",
          {
            method: "POST",
            body: JSON.stringify({
              name: fullName,
              college: phoneCollege,
              department: phoneDepartment,
            }),
          },
          { fromQueue: true }
        );
        await refreshClaims(true);
        setLastAuthMethod("phone");
        router.replace("/");
      } finally {
        setBusy(false);
      }
    },
    [phoneName, phoneCollege, phoneDepartment, refreshClaims, router]
  );

  const submitGoogle = useCallback(async () => {
    setError(null);
    setShowFullPageGoogle(false);
    setShowGoogleGlow(false);
    setBusy(true);
    try {
      const result = await loginWithGoogle();
      // Background provisioning (see HeroAuthCard) — never block on it.
      void ensureReporterProvisioned().catch(() => undefined);
      setLastAuthMethod("google");

      const user = getClientAuth().currentUser;
      if (user) {
        const hasPwProvider = user.providerData.some((p) => p.providerId === "password");
        const hasPhoneProvider = user.providerData.some((p) => p.providerId === "phone");
        if (!hasPwProvider && !hasPhoneProvider && !result.hasPassword) {
          setBusy(false);
          setNeedsPassword(true);
          return;
        }
      }

      await refreshClaims(true);
      router.replace("/");
    } catch (err) {
      const emailAddr = email.trim().toLowerCase();
      if (emailAddr) {
        try {
          const methods = await fetchSignInMethodsForEmail(getClientAuth(), emailAddr);
          if (methods.length > 0 && !methods.includes("password")) {
            setError("This account uses Google Sign-In. Please sign in with Google.");
            setShowGoogleGlow(true);
            setBusy(false);
            return;
          }
        } catch {
          // fall through to generic error
        }
      }
      const friendly = friendlyAuthError(err);
      if (friendly === "REDIRECT_INITIATED") {
        // Mobile / installed-app flow: browser is leaving for Google and
        // returns to finish sign-in — no error to show.
        setBusy(false);
        return;
      }
      if (friendly === "POPUP_BLOCKED") {
        // Popup truly could not open. Retry once with the redirect flow,
        // which needs no popup window; if that fails, show the button.
        try {
          await loginWithGoogleRedirect();
        } catch {
          setError(null);
          setShowFullPageGoogle(true);
        }
        setBusy(false);
        return;
      } else {
        setError(friendly);
      }
      setBusy(false);
    }
  }, [loginWithGoogle, loginWithGoogleRedirect, refreshClaims, router, email]);

  const handlePasswordSetupComplete = useCallback(async () => {
    setNeedsPassword(false);
    setBusy(false);
    await refreshClaims();
    router.replace("/");
  }, [refreshClaims, router]);

  return (
    <>
    <div className="card w-full max-w-md max-md:!p-3">
      <h2 className="font-display text-xl max-md:text-base font-semibold text-ink">Create your account</h2>
      <p className="mt-1 text-sm max-md:text-xs text-slate">Report issues and track their resolution.</p>

      {signupMethod === "email" ? (
      <div className="mt-5 rounded-2xl border border-silver px-10 py-8 max-md:px-4 max-md:py-3">
        <form onSubmit={submit} className="flex flex-col gap-3 max-md:gap-2">
          <div>
            <label className="label" htmlFor="name">
              Full name
            </label>
            <input
              id="name"
              required
              className="input max-md:!py-1.5 max-md:!text-xs"
              placeholder="Your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="email">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              className="input max-md:!py-1.5 max-md:!text-xs"
              placeholder="you@campus.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="college">
              College
            </label>
            <select
              id="college"
              required
              className="input max-md:!py-1.5 max-md:!text-xs"
              value={college}
              onChange={(e) => {
                const c = e.target.value as College;
                setCollege(c);
                setDepartment("");
              }}
            >
              <option value="">Select your college…</option>
              {COLLEGES.map((c) => (
                <option key={c} value={c}>
                  {c} College
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="department">
              Department
            </label>
            <select
              id="department"
              required
              className="input max-md:!py-1.5 max-md:!text-xs"
              value={department}
              disabled={!college}
              onChange={(e) => setDepartment(e.target.value)}
            >
              <option value="">Select your department…</option>
              {college &&
                DEPARTMENTS_BY_COLLEGE[college].map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={6}
              className="input max-md:!py-1.5 max-md:!text-xs"
              placeholder="At least 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm max-md:text-xs text-danger">{error}</p>}

          <button type="submit" disabled={busy} className="btn btn-brand btn-lg w-full text-white! font-bold! max-md:!text-xs max-md:!px-3 max-md:!py-1.5">
            {busy ? "Creating account…" : "Create account"}
          </button>
        </form>
      </div>
      ) : (
      <div className="mt-5 rounded-2xl border border-silver px-10 py-8 max-md:px-4 max-md:py-3">
        <h3 className="font-display text-base font-semibold text-ink">Create an account with phone OTP</h3>
        <p className="mt-1 text-sm text-slate">Verify your phone by SMS, then use it to sign in without a password.</p>
        <div className="mt-4 flex flex-col gap-3 max-md:mt-2 max-md:gap-2">
          <div>
            <label className="label" htmlFor="phone-signup-name">Full name</label>
            <input
              id="phone-signup-name"
              className="input max-md:!py-1.5 max-md:!text-xs"
              placeholder="Your name"
              value={phoneName}
              onChange={(event) => setPhoneName(event.target.value)}
              disabled={busy}
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="phone-signup-college">College</label>
            <select
              id="phone-signup-college"
              className="input max-md:!py-1.5 max-md:!text-xs"
              value={phoneCollege}
              onChange={(event) => {
                setPhoneCollege(event.target.value as College);
                setPhoneDepartment("");
              }}
              disabled={busy}
              required
            >
              <option value="">Select your college…</option>
              {COLLEGES.map((c) => <option key={c} value={c}>{c} College</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="phone-signup-department">Department</label>
            <select
              id="phone-signup-department"
              className="input max-md:!py-1.5 max-md:!text-xs"
              value={phoneDepartment}
              disabled={busy || !phoneCollege}
              onChange={(event) => setPhoneDepartment(event.target.value)}
              required
            >
              <option value="">Select your department…</option>
              {phoneCollege && DEPARTMENTS_BY_COLLEGE[phoneCollege].map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div className="relative">
            <PhoneOtpPanel
              onVerified={submitPhoneSignup}
              disabled={busy || !phoneName.trim() || !phoneCollege || !phoneDepartment}
            />
            <LastUsedBadge method="phone" />
          </div>
          {(!phoneName.trim() || !phoneCollege || !phoneDepartment) && (
            <p className="text-xs text-slate">Enter your name and select your college and department to request an OTP.</p>
          )}
        </div>
      </div>
      )}

      <div className="mt-4 max-md:mt-2 flex items-center gap-3 text-xs text-stone">
        <span className="h-px flex-1 bg-silver" aria-hidden />
        or
        <span className="h-px flex-1 bg-silver" aria-hidden />
      </div>

      <div className="relative mt-4 max-md:mt-2">
        <button type="button" onClick={() => void submitGoogle()} disabled={busy} className={`btn btn-secondary btn-lg h-[50px] w-full max-md:h-[30px] max-md:!text-xs max-md:!px-3 max-md:!py-1.5 max-md:whitespace-normal ${showGoogleGlow ? "animate-google-glow" : ""}`}>
          <GoogleIcon />
          Continue with Google
        </button>
        <LastUsedBadge method="google" />
      </div>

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
          <p className="mt-1 text-xs text-slate">
            Tip: opening this site in Chrome directly usually lets the popup work.
          </p>
        </div>
      )}

      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setSignupMethod((method) => (method === "email" ? "phone" : "email"));
          setError(null);
        }}
        className="btn btn-secondary btn-lg mt-3 h-[50px] max-md:mt-2 max-md:h-[30px] w-full max-md:!text-xs max-md:!px-3 max-md:!py-1.5"
      >
        {signupMethod === "email" ? "Sign up with phone" : "Sign up with email"}
      </button>

      <Link href="/login" className="btn btn-ghost btn-lg mt-3 h-[50px] max-md:mt-2 max-md:h-[30px] w-full max-md:!text-xs max-md:!px-3 max-md:!py-1.5">
        Already registered? Sign in
      </Link>
    </div>

    <PasswordSetupModal open={needsPassword} onComplete={() => void handlePasswordSetupComplete()} />
    </>
  );
}
