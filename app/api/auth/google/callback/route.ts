import { NextResponse } from "next/server";
import { getGoogleConfig, oauthCookieNames, safeReturnTo, sessionCookieName, sessionCookieOptions, signSession, verifyGoogleIdToken } from "@/lib/google-auth";

// Sau reverse proxy (LiteSpeed -> :3000), request.url là http://localhost:3000, nên redirect theo domain của GOOGLE_REDIRECT_URI.
function appBaseUrl(request: Request) {
  const redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim();
  if (redirectUri) {
    try {
      return new URL(redirectUri).origin;
    } catch {
      // Cấu hình sai thì dùng URL của request.
    }
  }
  return request.url;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const baseUrl = appBaseUrl(request);
  const code = url.searchParams.get("code");
  const returnedState = url.searchParams.get("state");
  const jar = request.headers.get("cookie") ?? "";
  const cookieValue = (name: string) => jar.match(new RegExp(`(?:^|; )${name}=([^;]*)`))?.[1] ?? "";
  const expectedState = decodeURIComponent(cookieValue(oauthCookieNames.state));
  const nonce = decodeURIComponent(cookieValue(oauthCookieNames.nonce));
  const returnTo = safeReturnTo(decodeURIComponent(cookieValue(oauthCookieNames.returnTo)));

  if (!code || !returnedState || !expectedState || returnedState !== expectedState || !nonce) {
    return NextResponse.redirect(new URL("/?auth=failed", baseUrl));
  }

  try {
    const config = getGoogleConfig();
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: config.redirectUri, grant_type: "authorization_code" }),
      cache: "no-store",
    });
    const tokenBody = await tokenResponse.json() as { id_token?: string; error?: string };
    if (!tokenResponse.ok || !tokenBody.id_token) throw new Error("Google did not return an identity token.");
    const user = await verifyGoogleIdToken(tokenBody.id_token, nonce);
    const session = await signSession(user);
    const response = NextResponse.redirect(new URL(returnTo, baseUrl));
    response.cookies.set(sessionCookieName, session, sessionCookieOptions());
    for (const name of Object.values(oauthCookieNames)) response.cookies.set(name, "", { ...sessionCookieOptions(0), maxAge: 0 });
    return response;
  } catch (error) {
    console.error("Google OAuth callback failed", error);
    return NextResponse.redirect(new URL("/?auth=failed", baseUrl));
  }
}
