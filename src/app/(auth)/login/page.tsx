"use client";

import { useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import HeroAuthCard from "@/components/home/HeroAuthCard";
import { useAuth, type SessionClaims } from "@/components/auth/AuthProvider";
import { homeFor } from "@/lib/nav";

function LoginInner() {
  const router = useRouter();
  const { user, claims, ready } = useAuth();
  const redirected = useRef(false);
  const initialSessionChecked = useRef(false);

  const goHome = useCallback(
    (session: SessionClaims) => {
      router.replace(homeFor(session));
    },
    [router]
  );

  // Redirect-return landing: after the installed-app Google flow the user
  // comes back to /login already signed in, but no click handler runs to
  // navigate them onward — without this they'd sit on the login form
  // looking signed-out. Send them to their role home once claims settle.
  // Password-setup / onboarding modals render on that home page.
  useEffect(() => {
    if (!ready || initialSessionChecked.current) return;
    initialSessionChecked.current = true;
    if (!user || !claims || redirected.current) return;
    redirected.current = true;
    router.replace(homeFor(claims));
  }, [ready, user, claims, router]);

  return <HeroAuthCard onSuccess={goHome} />;
}

export default function LoginPage() {
  return <LoginInner />;
}
