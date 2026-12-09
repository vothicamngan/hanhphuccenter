import { NextResponse } from "next/server";
import { getGoogleConfig, oauthCookieNames, randomOAuthValue, transientCookieOptions } from "@/lib/google-auth";
import { safeReturnTo } from "@/lib/google-auth";

export async function GET(request: Request) {
  try {
    const config = getGoogleConfig();
    const url = new URL(request.url);
    const state = randomOAuthValue();
    const nonce = randomOAuthValue();
    const returnTo = safeReturnTo(url.searchParams.get("returnTo"));
    const authorize = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authorize.search = new URLSearchParams({ client_id: config.clientId, redirect_uri: config.redirectUri, response_type: "code", scope: "openid email profile", state, nonce, prompt: "select_account" }).toString();
    const response = NextResponse.redirect(authorize);
    const options = transientCookieOptions();
    response.cookies.set(oauthCookieNames.state, state, options);
    response.cookies.set(oauthCookieNames.nonce, nonce, options);
    response.cookies.set(oauthCookieNames.returnTo, returnTo, options);
    return response;
  } catch (error) {
    console.error("Google OAuth start failed", error);
    return NextResponse.redirect(new URL("/?auth=configuration", request.url));
  }
}
