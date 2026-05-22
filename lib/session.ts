// Minimal cookie-based session for single-user MVP.
// For multi-user prod, replace with Supabase Auth + RLS.
import { cookies } from "next/headers";
import { supabaseAdmin } from "./supabase";

const COOKIE_NAME = "dx_uid";

export function setSessionUserId(userId: string) {
  cookies().set(COOKIE_NAME, userId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export function getSessionUserId(): string | null {
  return cookies().get(COOKIE_NAME)?.value ?? null;
}

export function clearSession() {
  cookies().delete(COOKIE_NAME);
}

export async function requireUser() {
  const id = getSessionUserId();
  if (!id) throw new Error("unauthenticated");
  const { data, error } = await supabaseAdmin()
    .from("users")
    .select("*")
    .eq("id", id)
    .single();
  if (error || !data) throw new Error("user not found");
  return data;
}
