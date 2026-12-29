import type { NextConfig } from "next";

// The auth handler iframe lives on the Firebase auth domain
// (`<project>.firebaseapp.com/__/auth/iframe`). signInWithPopup uses it to
// check web-storage support and signInWithRedirect needs it to restore the
// pending sign-in after the round-trip through Google — without frame-src
// access the redirect returns to an app that still looks signed out, and the
// popup flow cannot persist the session. Keep it in sync with
// NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN (build-time env), with the current project
// as a fallback so a missing var degrades to the known-good domain instead of
// the literal string "undefined".
const FIREBASE_AUTH_DOMAIN =
  process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "campus-maintenance-2820d.firebaseapp.com";

// Domains Google's AdSense runtime needs (AdUnit.tsx loads the loader script
// and ads render inside third-party iframes). From Google's official CSP
// guidance for AdSense: https://support.google.com/adsense/answer/12159865
const AD_SCRIPTS = "https://pagead2.googlesyndication.com https://tpc.googlesyndication.com https://googleads.g.doubleclick.net https://adtrafficquality.google https://*.adtrafficquality.google";
const AD_FRAMES = "https://googleads.g.doubleclick.net https://td.doubleclick.net https://tpc.googlesyndication.com https://www.gstatic.com https://adtrafficquality.google https://*.adtrafficquality.google";
const AD_IMAGES = "https://pagead2.googlesyndication.com https://googleads.g.doubleclick.net https://tpc.googlesyndication.com https://www.google.com";

const CSP = [
  "default-src 'self'",
  // `apis.google.com` serves the Google Identity Services script that
  // `signInWithPopup` injects. Without it CSP blocks it and Google sign-in
  // fails outright with "Loading the script ... violates ... script-src".
  // The popup/One Tap iframe it talks to is allowed via frame-src +
  // connect-src (accounts.google.com).
  `script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com ${AD_SCRIPTS}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://lh3.googleusercontent.com ${AD_IMAGES}`,
  "media-src 'self' https://d8j0ntlcm91z4.cloudfront.net",
  "font-src 'self' data:",
  // `fcm.googleapis.com` is required by firebase/messaging `getToken()`, which
  // POSTs there to create the push subscription. Without it every getToken()
  // call is blocked and surfaces as `TypeError: Failed to fetch` in the console.
  // `*.adtrafficquality.google` is the AdSense traffic-quality measurement
  // endpoint (sodar), loaded by the adsbygoogle runtime in AdUnit.tsx.
  `connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com https://firestore.googleapis.com https://www.google.com https://www.gstatic.com https://accounts.google.com https://fcm.googleapis.com https://adtrafficquality.google https://*.adtrafficquality.google ${AD_SCRIPTS}`,
  // `accounts.google.com` (Google picker) + `www.google.com` (One Tap) frame
  // here during sign-in; `FIREBASE_AUTH_DOMAIN` hosts the auth handler iframe
  // both popup and redirect flows depend on (see the comment above).
  `frame-src https://www.google.com https://accounts.google.com https://${FIREBASE_AUTH_DOMAIN} ${AD_FRAMES}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  allowedDevOrigins: ["192.168.56.1", "192.168.1.3"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: CSP },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
