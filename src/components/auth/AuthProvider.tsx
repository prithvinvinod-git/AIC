"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  GoogleAuthProvider,
  getRedirectResult,
  browserPopupRedirectResolver,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type User,
} from "firebase/auth";
import { getClientAuth } from "@/lib/firebase";
import { getAuthToken, setAuthToken, setTokenRefreshHandler } from "@/lib/clientApi";
import { setOfflineUser, nuke } from "@/lib/offlineStore";
import type { Role } from "@/lib/types";

/** True when running as an installed app (Chrome PWA / WebAPK standalone,
 *  iOS home-screen app, TWA). In standalone there is no browser chrome and
 *  Chrome/Android cannot open a small popup window — signInWithPopup is
 *  silently promoted to a full-screen Custom Tab on accounts.google.com,
 *  away from the login UI (user-reported). The redirect flow is the
 *  reliable path there: Google returns the user into the installed app. */
export function isStandaloneApp(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches ||
      window.matchMedia("(display-mode: minimal-ui)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
      document.referrer.startsWith("android-app://")
    );
  } catch {
    return false;
  }
}

export interface SessionClaims {
  role: Role;
  portal?: Role;
  department: string;
  college?: string;
  /** Category a maintenance-family role is assigned to (admin-managed). */
  categoryId?: string;
  categoryName?: string;
  name: string;
  profilePromptDismissed?: boolean;
  /** Dismissed the "data is admin-managed" banner for staff accounts. */
  assignmentNoticeDismissed?: boolean;
  hasPassword?: boolean;
  requiresEmailVerification?: boolean;
}

interface AuthContextValue {
  user: User | null;
  claims: SessionClaims | null;
  ready: boolean;
  needsPasswordSetup: boolean;
  needsEmailVerification: boolean;
  login: (email: string, password: string) => Promise<SessionClaims>;
  loginWithGoogle: () => Promise<SessionClaims>;
  /** Manual last resort: full-page Google sign-in. Only used when the user
   *  explicitly taps it after the popup could not open — never automatic. */
  loginWithGoogleRedirect: () => Promise<void>;
  logout: () => Promise<void>;
  /** Fetch claims; `force` mints a fresh ID token instead of reading the cached one. */
  refreshClaims: (force?: boolean) => Promise<SessionClaims>;
  clearNeedsPasswordSetup: () => void;
  reloadUser: () => Promise<void>;
  sendVerificationEmail: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [claims, setClaims] = useState<SessionClaims | null>(null);
  const [ready, setReady] = useState(false);
  const [needsPasswordSetup, setNeedsPasswordSetup] = useState(false);

  const refreshClaims = useCallback(async (force = false): Promise<SessionClaims> => {
    const auth = getClientAuth();
    const current = auth.currentUser;
    if (!current) {
      setClaims(null);
      setAuthToken(null);
      return { role: "reporter", department: "", name: "User" };
    }
    const result = await current.getIdTokenResult(force);
    setAuthToken(result.token);
    const next: SessionClaims = {
      role: (result.claims.role as Role) || "reporter",
      portal: result.claims.portal as Role | undefined,
      department: (result.claims.department as string) || "",
      college: result.claims.college as string | undefined,
      categoryId: (result.claims.categoryId as string) || undefined,
      categoryName: (result.claims.categoryName as string) || undefined,
      profilePromptDismissed: Boolean(result.claims.profilePromptDismissed),
      assignmentNoticeDismissed: Boolean(result.claims.assignmentNoticeDismissed),
      hasPassword: Boolean(result.claims.hasPassword),
      requiresEmailVerification: Boolean(result.claims.requiresEmailVerification),
      name:
        (result.claims.name as string) ||
        current.displayName ||
        current.email?.split("@")[0] ||
        "User",
    };
    setClaims(next);
    return next;
  }, []);

  useEffect(() => {
    let auth: Auth;
    try {
      auth = getClientAuth();
    } catch (error) {
      // Keep public routes usable when Firebase configuration is unavailable;
      // login actions still surface the configuration error when invoked.
      console.error("[v0] Firebase auth initialization failed", error);
      queueMicrotask(() => setReady(true));
      return;
    }

    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (u) {
        setOfflineUser(u.uid);
        // Boot with the token the session restore already issued (no extra
        // network round trip) so `ready` flips and the shell paints fast...
        // `ready` must flip even if the token/claims read fails or stalls —
        // otherwise the shell sits on "Checking session…" forever while the
        // user is in fact signed in.
        void (async () => {
          let c: SessionClaims | null = null;
          try {
            c = await refreshClaims();
          } catch {
            c = null;
          }
          const hasPwProvider = u.providerData.some((p) => p.providerId === "password");
          const hasPhoneProvider = u.providerData.some((p) => p.providerId === "phone");
          setNeedsPasswordSetup(!hasPwProvider && !hasPhoneProvider && !c?.hasPassword);
          setReady(true);
          // ...then reconcile claims that may have changed since that token was
          // minted (e.g. an admin reseated this role) without blocking paint.
          refreshClaims(true).catch(() => undefined);
        })();
      } else {
        // Sign-out / switch: wipe the offline store so a different account
        // never sees the previous user's cached data or queued writes.
        void nuke();
        setOfflineUser(null);
        setClaims(null);
        setAuthToken(null);
        setNeedsPasswordSetup(false);
        setReady(true);
      }
    });
    // Consume a redirect sign-in result (installed-app Google flow, or the
    // manual full-page button). No-op on normal loads. When present, finish
    // exactly what the popup path finishes inline — provision a first-time
    // Google user and record the auth method — because after a full-page
    // redirect there is no click handler left to do it. Dynamic import
    // keeps AuthProvider free of a static cycle with provisionReporter
    // (which itself reads getClientAuth).
    void (async () => {
      try {
        const cred = await getRedirectResult(auth);
        if (!cred?.user) return;
        try {
          const { ensureReporterProvisioned } = await import(
            "@/components/auth/provisionReporter"
          );
          await ensureReporterProvisioned();
          const { setLastAuthMethod } = await import("@/lib/lastAuthMethod");
          setLastAuthMethod("google");
        } catch {
          // Provisioning is retried on next sign-in / onboarding; never let
          // it block the session that onAuthStateChanged is restoring.
        }
      } catch {
        // No redirect result (normal load) — nothing to do.
      }
    })();
    return unsub;
  }, [refreshClaims]);

  // Let `clientApi` refresh an expired ID token on 401 instead of failing.
  useEffect(() => {
    setTokenRefreshHandler(async () => {
      try {
        await refreshClaims(true);
        return getAuthToken();
      } catch {
        return null;
      }
    });
    return () => setTokenRefreshHandler(null);
  }, [refreshClaims]);

  const login = useCallback(
    async (email: string, password: string): Promise<SessionClaims> => {
      await signInWithEmailAndPassword(getClientAuth(), email, password);
      return refreshClaims();
    },
    [refreshClaims]
  );

  const makeGoogleProvider = useCallback(() => {
    const provider = new GoogleAuthProvider();
    provider.addScope("email");
    provider.addScope("profile");
    // Always let the user pick the account — no silent single-account jump.
    provider.setCustomParameters({ prompt: "select_account" });
    return provider;
  }, []);

  const loginWithGoogle = useCallback(async (): Promise<SessionClaims> => {
    // Mobile Chrome (regular tab or installed PWA): Android Chrome has no
    // small popup window. window.open(…, 500×600) is promoted to a
    // full-screen Custom Tab / new tab on accounts.google.com — the page
    // never visibly navigates, so it reads as "redirected away". Firebase's
    // own docs say the redirect method is preferred on mobile, and a
    // redirect inside the installed app returns into the app itself.
    // Desktop Chrome / Firefox / Safari tabs keep the small popup over
    // this page (signInWithPopup opens a 500×600 window).
    const isMobile = (() => {
      try {
        return (
          window.matchMedia("(pointer: coarse)").matches ||
          /Android|iPhone|iPad|iPod/i.test(window.navigator.userAgent)
        );
      } catch {
        return false;
      }
    })();
    if (isStandaloneApp() || isMobile) {
      await signInWithRedirect(getClientAuth(), makeGoogleProvider());
      // Browser is navigating away — callers must not treat this as a
      // completed sign-in (same marker the login cards already handle).
      throw Object.assign(new Error("Opening Google sign-in…"), {
        code: "auth/redirect-initiated",
      });
    }
    // Desktop tab: popup over THIS page. This call must stay synchronous
    // in the click handler — any await before it spends the user gesture
    // and Chrome blocks the popup. If the popup genuinely cannot open
    // (auth/popup-blocked, e.g. an in-app webview), the error surfaces
    // honestly and the login cards offer the explicit full-page option —
    // never an automatic redirect.
    await signInWithPopup(
      getClientAuth(),
      makeGoogleProvider(),
      browserPopupRedirectResolver
    );
    return refreshClaims();
  }, [makeGoogleProvider, refreshClaims]);

  const loginWithGoogleRedirect = useCallback(async (): Promise<void> => {
    await signInWithRedirect(getClientAuth(), makeGoogleProvider());
  }, [makeGoogleProvider]);

  const logout = useCallback(async () => {
    await signOut(getClientAuth());
  }, []);

  const clearNeedsPasswordSetup = useCallback(() => {
    setNeedsPasswordSetup(false);
  }, []);

  const sendVerificationEmail = useCallback(async (): Promise<void> => {
    const auth = getClientAuth();
    const current = auth.currentUser;
    if (!current) return;
    await sendEmailVerification(current, {
      url: `${window.location.origin}/verify-email`,
      handleCodeInApp: true,
    });
  }, []);

  const reloadUser = useCallback(async (): Promise<void> => {
    const auth = getClientAuth();
    const current = auth.currentUser;
    if (!current) return;
    await current.reload();
    setUser(auth.currentUser);
    if (current.emailVerified) {
      await refreshClaims(true);
    }
  }, [refreshClaims]);

  const needsEmailVerification = Boolean(
    claims?.requiresEmailVerification && user && !user.emailVerified
  );

  const value = useMemo(
    () => ({
      user,
      claims,
      ready,
      needsPasswordSetup,
      needsEmailVerification,
      login,
      loginWithGoogle,
      loginWithGoogleRedirect,
      logout,
      refreshClaims,
      clearNeedsPasswordSetup,
      reloadUser,
      sendVerificationEmail,
    }),
    [
      user,
      claims,
      ready,
      needsPasswordSetup,
      needsEmailVerification,
      login,
      loginWithGoogle,
      loginWithGoogleRedirect,
      logout,
      refreshClaims,
      clearNeedsPasswordSetup,
      reloadUser,
      sendVerificationEmail,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
