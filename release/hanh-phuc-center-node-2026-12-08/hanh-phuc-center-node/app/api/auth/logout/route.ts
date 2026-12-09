import { NextResponse } from "next/server";
import { oauthCookieNames, sessionCookieName, sessionCookieOptions } from "@/lib/google-auth";

export async function GET(request: Request) {
  const response = NextResponse.redirect(new URL("/", request.url));
  for (const name of [sessionCookieName, ...Object.values(oauthCookieNames)]) response.cookies.set(name, "", { ...sessionCookieOptions(0), maxAge: 0 });
  return response;
}

export const POST = GET;
