import { NextResponse } from "next/server";
import crypto from "crypto";
import { authUrl } from "@/lib/gmail";
import { cookies } from "next/headers";

export const runtime = "nodejs";

export async function GET() {
  const state = crypto.randomBytes(16).toString("hex");
  cookies().set("dx_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return NextResponse.redirect(authUrl(state));
}
