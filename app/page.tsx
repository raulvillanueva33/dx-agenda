import { getSessionUserId } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase";
import LandingClient from "./_components/LandingClient";
import Dashboard from "./_components/Dashboard";

export const dynamic = "force-dynamic";

export default async function Home() {
  const id = getSessionUserId();
  if (!id) return <LandingClient />;
  const sb = supabaseAdmin();
  const { data: user } = await sb.from("users").select("*").eq("id", id).single();
  if (!user) return <LandingClient />;
  return <Dashboard user={user} />;
}
