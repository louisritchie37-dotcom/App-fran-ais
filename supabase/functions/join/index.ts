// Cree un compte (identifiant + mot de passe) si le code d'invitation est valable. Aucun courriel n'est demande ni envoye.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, code: string) =>
  new Response(JSON.stringify({ code }), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, "method");
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply(400, "invalid"); }
  const invite = String(b?.invite ?? "").trim().toUpperCase();
  const username = String(b?.username ?? "").trim().toLowerCase();
  const password = String(b?.password ?? "");
  if (!/^[a-z0-9][a-z0-9_-]{2,29}$/.test(username)) return reply(400, "username");
  if (!invite || password.length < 8 || new TextEncoder().encode(password).length > 72) return reply(400, "invalid");

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(invite));
  const hash = [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
  const { data: ok, error } = await db.rpc("claim_invite", { p_hash: hash });
  if (error) return reply(500, "server");
  if (!ok) return reply(403, "invite");

  // Supabase a besoin d'une adresse : on en fabrique une avec un domaine reserve qui n'existe pas.
  const made = await db.auth.admin.createUser({ email: `${username}@appli-francais.invalid`, password, email_confirm: true });
  if (made.error) {
    await db.rpc("release_invite", { p_hash: hash });
    console.error("creation", made.error.code);
    return made.error.code === "email_exists" ? reply(409, "exists") : made.error.code === "weak_password" ? reply(400, "weak") : reply(500, "server");
  }
  await db.from("profiles").insert({ user_id: made.data.user.id, display_name: username });
  return reply(200, "ok");
});

