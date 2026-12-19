import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

function sanitizeReturnTo(raw: string | undefined): string {
  const v = String(raw || "/").trim();
  if (!v.startsWith("/") || v.startsWith("//")) return "/";
  return v.slice(0, 500);
}

function redirectWithError(origin: string, returnTo: string, errCode: string) {
  const sep = returnTo.includes("?") ? "&" : "?";
  const res = NextResponse.redirect(
    new URL(`${returnTo}${sep}auth_error=${encodeURIComponent(errCode)}`, origin)
  );
  res.cookies.delete("eca_google_oauth_state");
  return res;
}

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const code = (req.nextUrl.searchParams.get("code") || "").trim();
  const state = (req.nextUrl.searchParams.get("state") || "").trim();
  const oauthErr = (req.nextUrl.searchParams.get("error") || "").trim();

  let returnTo = "/";
  let expectedState = "";
  let rawNonce = "";

  const cookieVal = req.cookies.get("eca_google_oauth_state")?.value || "";
  if (cookieVal) {
    try {
      const parsed = JSON.parse(Buffer.from(cookieVal, "base64url").toString("utf8"));
      expectedState = String(parsed?.state || "");
      rawNonce = String(parsed?.rawNonce || "");
      returnTo = sanitizeReturnTo(parsed?.returnTo);
    } catch {}
  }

  if (oauthErr) {
    return redirectWithError(origin, returnTo, oauthErr);
  }
  if (!code || !state || !expectedState || state !== expectedState) {
    return redirectWithError(origin, returnTo, "invalid_oauth_state");
  }

  const clientId = (
    process.env.GOOGLE_OAUTH_CLIENT_ID ||
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
    ""
  ).trim();
  const clientSecret = (process.env.GOOGLE_OAUTH_CLIENT_SECRET || "").trim();
  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const supabaseAnonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();

  if (!clientId || !clientSecret || !supabaseUrl || !supabaseAnonKey) {
    return redirectWithError(origin, returnTo, "oauth_not_configured");
  }

  try {
    const redirectUri = `${origin}/api/auth/google/callback`;
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
      cache: "no-store",
    });

    const tokenData = await tokenRes.json().catch(() => ({}));
    const idToken = String(tokenData?.id_token || "").trim();
    if (!tokenRes.ok || !idToken) {
      return redirectWithError(origin, returnTo, "google_token_exchange_failed");
    }

    const sb = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Sign into the exact same Supabase Auth user via verified Google ID Token
    let authRes = await sb.auth.signInWithIdToken({
      provider: "google",
      token: idToken,
      ...(rawNonce ? { nonce: rawNonce } : {}),
    });

    // Fallback without nonce in case Supabase Google provider has nonce check disabled differently
    if ((authRes.error || !authRes.data?.session) && rawNonce) {
      authRes = await sb.auth.signInWithIdToken({
        provider: "google",
        token: idToken,
      });
    }

    const session = authRes.data?.session;
    if (authRes.error || !session?.access_token || !session?.refresh_token) {
      return redirectWithError(origin, returnTo, "supabase_signin_failed");
    }

    const hashParams = new URLSearchParams({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      expires_in: String(session.expires_in || 3600),
      token_type: session.token_type || "bearer",
      type: "oauth",
    });

    const finalUrl = `${origin}${returnTo}#${hashParams.toString()}`;
    const res = NextResponse.redirect(finalUrl);
    res.cookies.delete("eca_google_oauth_state");
    return res;
  } catch {
    return redirectWithError(origin, returnTo, "oauth_callback_exception");
  }
}
