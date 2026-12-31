"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  RecaptchaVerifier,
  signInWithPhoneNumber,
  type ConfirmationResult,
  type User,
} from "firebase/auth";
import { getClientAuth } from "@/lib/firebase";

type PhoneOtpPanelProps = {
  onVerified: (user: User) => Promise<void>;
  disabled?: boolean;
};

function phoneAuthError(err: unknown): string {
  if (err instanceof Error && err.name === "ApiError") return err.message;

  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code || "")
      : "";
  switch (code) {
    case "auth/invalid-phone-number":
    case "auth/missing-phone-number":
      return "Enter a valid mobile number with the +91 country code.";
    case "auth/invalid-verification-code":
      return "That verification code is incorrect. Check the SMS and try again.";
    case "auth/code-expired":
    case "auth/session-expired":
      return "That verification code has expired. Send a new code and try again.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a while before requesting another verification code.";
    case "auth/quota-exceeded":
      return "Firebase has temporarily reached its SMS limit. Try again later or use a configured test number.";
    case "auth/operation-not-allowed":
      return "Phone sign-in is not enabled. In Firebase Console, enable Authentication → Sign-in method → Phone.";
    case "auth/unauthorized-domain":
      return "This website domain is not authorized for Firebase phone sign-in. Add it under Authentication → Settings → Authorized domains.";
    case "auth/captcha-check-failed":
    case "auth/invalid-app-credential":
      return "The reCAPTCHA check could not be completed. Refresh the page and try again; also confirm this domain is authorized in Firebase.";
    case "auth/network-request-failed":
      return "A network error interrupted phone verification. Check your connection and try again.";
    case "auth/app-not-authorized":
      return "This app is not authorized for phone sign-in. Check that the Firebase project and app configuration match.";
    default:
      return "Phone verification could not be completed. Please try again.";
  }
}

export default function PhoneOtpPanel({ onVerified, disabled = false }: PhoneOtpPanelProps) {
  const reactId = useId().replace(/:/g, "");
  const recaptchaButtonId = `phone-otp-submit-${reactId}`;
  const verifierRef = useRef<RecaptchaVerifier | null>(null);
  const [countryCode, setCountryCode] = useState("+91");
  const [phone, setPhone] = useState("");
  const [submittedPhone, setSubmittedPhone] = useState("");
  const [code, setCode] = useState("");
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => () => verifierRef.current?.clear(), []);

  useEffect(() => {
    if (!resendAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [resendAt]);

  const resendSeconds = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const nationalNumber = phone.replace(/\D/g, "");
  const countryCodeDigits = countryCode.replace(/\D/g, "");
  const normalizedNationalNumber =
    nationalNumber.startsWith(countryCodeDigits) && nationalNumber.length > 10
      ? nationalNumber.slice(countryCodeDigits.length)
      : nationalNumber;
  const internationalPhone = `${countryCode}${normalizedNationalNumber}`;

  function clearVerifier() {
    verifierRef.current?.clear();
    verifierRef.current = null;
  }

  async function requestCode(event?: FormEvent) {
    event?.preventDefault();
    setError(null);

    if (disabled || busy) return;
    if (!/^\+[1-9]\d{7,14}$/.test(internationalPhone)) {
      setError(`Enter a valid mobile number for ${countryCode}.`);
      return;
    }
    if (confirmation && resendSeconds > 0) return;

    setBusy(true);
    try {
      clearVerifier();
      const verifier = new RecaptchaVerifier(getClientAuth(), recaptchaButtonId, {
        size: "invisible",
        "expired-callback": () => setError("The reCAPTCHA expired. Please request the code again."),
      });
      verifierRef.current = verifier;
      const result = await signInWithPhoneNumber(getClientAuth(), internationalPhone, verifier);
      setConfirmation(result);
      setSubmittedPhone(internationalPhone);
      setCode("");
      const timestamp = Date.now();
      setNow(timestamp);
      setResendAt(timestamp + 30_000);
    } catch (err) {
      clearVerifier();
      setError(phoneAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirmCode(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!confirmation || disabled || busy) return;
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Enter the 6-digit code from the SMS.");
      return;
    }

    setBusy(true);
    try {
      const credential = await confirmation.confirm(code.trim());
      await onVerified(credential.user);
    } catch (err) {
      setError(phoneAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  function changePhone() {
    clearVerifier();
    setConfirmation(null);
    setCode("");
    setError(null);
    setResendAt(0);
  }

  return (
    <div className="flex flex-col gap-3">
      {!confirmation ? (
        <form onSubmit={(event) => void requestCode(event)} className="flex flex-col gap-3">
          <div>
            <label className="label" htmlFor={`phone-number-${reactId}`}>
              Mobile number
            </label>
            <div className="flex w-full min-w-0 gap-2">
              <label className="sr-only" htmlFor={`country-code-${reactId}`}>
                Country code
              </label>
              <select
                id={`country-code-${reactId}`}
                aria-label="Country code"
                className="input !w-[88px] shrink-0 px-2 text-center text-sm max-md:!w-[82px] max-md:!py-1.5 max-md:!text-xs"
                value={countryCode}
                onChange={(event) => setCountryCode(event.target.value)}
                disabled={disabled || busy}
              >
                <option value="+91">+91</option>
              </select>
              <input
                id={`phone-number-${reactId}`}
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                className="input min-w-0 flex-1 max-md:!py-1.5 max-md:!text-xs"
                placeholder="9876543210"
                value={phone}
                onChange={(event) => setPhone(event.target.value.replace(/[^\d\s()+-]/g, ""))}
                disabled={disabled || busy}
                required
              />
            </div>
            <p className="mt-1 text-xs text-slate">India (+91). Standard SMS rates may apply.</p>
          </div>
          <button
            id={recaptchaButtonId}
            type="submit"
            disabled={disabled || busy}
            className="btn btn-brand btn-lg w-full max-md:!text-xs max-md:!px-3 max-md:!py-1.5"
          >
            {busy ? "Sending code…" : "Send verification code"}
          </button>
        </form>
      ) : (
        <>
          <p className="text-sm text-slate">
            Enter the 6-digit code sent to <span className="font-semibold text-ink">{submittedPhone}</span>.
          </p>
          <form onSubmit={(event) => void confirmCode(event)} className="flex flex-col gap-3">
            <div>
              <label className="label" htmlFor={`phone-code-${reactId}`}>
                Verification code
              </label>
              <input
                id={`phone-code-${reactId}`}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                className="input text-center tracking-[0.3em] max-md:!py-1.5 max-md:!text-xs"
                placeholder="123456"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                disabled={disabled || busy}
                required
              />
            </div>
            <button type="submit" disabled={disabled || busy} className="btn btn-brand btn-lg w-full max-md:!text-xs max-md:!px-3 max-md:!py-1.5">
              {busy ? "Verifying…" : "Verify code and continue"}
            </button>
          </form>
          <div className="flex items-center justify-between gap-3 text-xs">
            <button
              id={recaptchaButtonId}
              type="button"
              onClick={() => void requestCode()}
              disabled={disabled || busy || resendSeconds > 0}
              className="font-medium text-accent hover:underline disabled:cursor-not-allowed disabled:text-stone disabled:no-underline"
            >
              {resendSeconds > 0 ? `Send another code in ${resendSeconds}s` : "Send another code"}
            </button>
            <button
              type="button"
              onClick={changePhone}
              disabled={busy}
              className="font-medium text-accent hover:underline disabled:cursor-not-allowed disabled:text-stone"
            >
              Change number
            </button>
          </div>
        </>
      )}

      {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
    </div>
  );
}
