"use client";

import { useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import PhoneOtpPanel from "@/components/auth/PhoneOtpPanel";
import { LastUsedBadge } from "@/components/auth/LastUsedBadge";
import { ensureReporterProvisioned } from "@/components/auth/provisionReporter";
import { useAuth, type SessionClaims } from "@/components/auth/AuthProvider";
import { setLastAuthMethod } from "@/lib/lastAuthMethod";
import { homeFor } from "@/lib/nav";

function PhoneLoginInner() {
  const router = useRouter();
  const { user, claims, ready, refreshClaims } = useAuth();
  const redirected = useRef(false);
  const initialSessionChecked = useRef(false);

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

  return (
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

      <Link href="/login" className="btn btn-secondary btn-lg mt-4 w-full">
        Use email or Google instead
      </Link>
      <Link href="/signup" className="btn btn-ghost btn-lg mt-3 w-full">
        Create account
      </Link>
    </div>
  );
}

export default function PhoneLoginPage() {
  return <PhoneLoginInner />;
}
