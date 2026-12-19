import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

function getGoogleOAuthConfig() {
  const clientId = (
    process.env.GOOGLE_OAUTH_CLIENT_ID ||
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
    ""
  ).trim();
  const clientSecret = (process.env.GOOGLE_OAUTH_CLIENT_SECRET || "").trim();
  return { clientId, clientSecret, configured: Boolean(clientId && clientSecret) };
}

function sanitizeReturnTo(raw: string | null): string {
  const v = String(raw || "/").trim();
  if (!v.startsWith("/") || v.startsWith("//")) return "/";
  return v.slice(0, 500);
}

export async function GET(req: NextRequest) {
  const { clientId, configured } = getGoogleOAuthConfig();

  // Lightweight pre-check from StudentAuthButton so login gracefully falls back if env vars aren't added yet
  if (req.nextUrl.searchParams.get("check") === "1") {
    return NextResponse.json({ configured });
  }

  const returnTo = sanitizeReturnTo(req.nextUrl.searchParams.get("returnTo"));
  const origin = req.nextUrl.origin;

  if (!configured) {
    return NextResponse.redirect(new URL(`${returnTo}${returnTo.includes("?") ? "&" : "?"}google_oauth=unconfigured`, origin));
  }

  const state = crypto.randomBytes(24).toString("hex");
  const rawNonce = crypto.randomBytes(24).toString("hex");
  const hashedNonce = crypto.createHash("sha256").update(rawNonce).digest("hex");

  const redirectUri = `${origin}/api/auth/google/callback`;
  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("nonce", hashedNonce);
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("prompt", "select_account");

  const res = NextResponse.redirect(authUrl.toString());
  const cookiePayload = JSON.stringify({ state, rawNonce, returnTo });
  res.cookies.set("eca_google_oauth_state", Buffer.from(cookiePayload).toString("base64url"), {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });

  return res;
}
