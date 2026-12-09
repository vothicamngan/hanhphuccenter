import { cookies } from "next/headers";
import { createRemoteJWKSet, jwtVerify, SignJWT } from "jose";

export const sessionCookieName = "hpc_session";
const stateCookieName = "hpc_oauth_state";
const nonceCookieName = "hpc_oauth_nonce";
const returnCookieName = "hpc_oauth_return";
const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export type GoogleUser = { userId: string; email: string; displayName: string };
export type GoogleConfig = { clientId: string; clientSecret: string; redirectUri: string };

export function getGoogleConfig(): GoogleConfig {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim();
  if (!clientId || !clientSecret || !redirectUri) throw new Error("Google OAuth is not configured.");
  return { clientId, clientSecret, redirectUri };
}

export function sessionCookieOptions(maxAge = 60 * 60 * 24 * 7) {
  return { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge };
}

export function transientCookieOptions() {
  return { ...sessionCookieOptions(600), sameSite: "lax" as const };
}

export function randomOAuthValue(): string {
  return crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
}

export function safeReturnTo(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
  return value;
}

function sessionKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must contain at least 32 characters.");
  return new TextEncoder().encode(secret);
}

export async function signSession(user: GoogleUser): Promise<string> {
  return new SignJWT({ email: user.email, displayName: user.displayName })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.userId)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(sessionKey());
}

export async function getGoogleUser(): Promise<GoogleUser | null> {
  const token = (await cookies()).get(sessionCookieName)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, sessionKey());
    if (typeof payload.sub !== "string" || typeof payload.email !== "string") return null;
    return { userId: payload.sub, email: payload.email.toLowerCase(), displayName: typeof payload.displayName === "string" ? payload.displayName : payload.email };
  } catch {
    return null;
  }
}

export async function verifyGoogleIdToken(idToken: string, expectedNonce: string): Promise<GoogleUser> {
  const config = getGoogleConfig();
  const { payload } = await jwtVerify(idToken, googleKeys, { audience: config.clientId, issuer: ["accounts.google.com", "https://accounts.google.com"] });
  if (typeof payload.sub !== "string" || typeof payload.email !== "string" || payload.email_verified !== true || payload.nonce !== expectedNonce) {
    throw new Error("Google account verification failed.");
  }
  return { userId: payload.sub, email: payload.email.toLowerCase(), displayName: typeof payload.name === "string" ? payload.name : payload.email };
}

export async function clearAuthCookies() {
  const jar = await cookies();
  for (const name of [sessionCookieName, stateCookieName, nonceCookieName, returnCookieName]) jar.delete(name);
}

export const oauthCookieNames = { state: stateCookieName, nonce: nonceCookieName, returnTo: returnCookieName };
