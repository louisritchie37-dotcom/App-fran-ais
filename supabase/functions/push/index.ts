// GET : cle publique pour s'abonner. POST (planificateur seulement) : envoie les rappels dus.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const secret = async (name: string) => {
  const { data, error } = await db.from("app_secrets").select("value").eq("name", name).maybeSingle();
  if (error) throw error;
  return data?.value as string | undefined;
};
async function keys() {
  let v = await secret("vapid");
  if (!v) {
    await db.from("app_secrets").upsert({ name: "vapid", value: JSON.stringify(webpush.generateVAPIDKeys()) }, { onConflict: "name", ignoreDuplicates: true });
    v = await secret("vapid");
  }
  return JSON.parse(v!) as { publicKey: string; privateKey: string };
}
const TEXT = {
  todo: { title: "C'est l'heure de ton français", body: "Ta séance du jour t'attend. Es hora de tu sesión de francés." },
  done: { title: "Encore un peu de français ?", body: "Séance faite, bravo ! Un rappel pour réviser. ¡Bien hecho! ¿Repasamos un poco?" },
};
async function send(s: { endpoint: string; p256dh: string; auth: string }, msg: unknown) {
  const k = await keys();
  const r = webpush.generateRequestDetails({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), {
    vapidDetails: { subject: "https://pxjrogtneqmsbsghxoep.supabase.co", publicKey: k.publicKey, privateKey: k.privateKey }, TTL: 3600, urgency: "high",
  });
  const h = { ...r.headers } as Record<string, string>;
  delete h["Content-Length"];
  const res = await fetch(r.endpoint, { method: "POST", headers: h, body: r.body as unknown as BodyInit, redirect: "error", signal: AbortSignal.timeout(10000) });
  await res.body?.cancel();
  return res.status;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    if (req.method === "GET") return json({ key: (await keys()).publicKey });
    if (req.method !== "POST") return json({ code: "method" }, 405);
    const cron = await secret("cron");
    if (!cron || req.headers.get("x-cron-secret") !== cron) return json({ code: "forbidden" }, 403);
    const { mode } = await req.json().catch(() => ({}));
    if (mode === "check") {
      // Verifie cles, chiffrement et acces au service d'envoi avec un abonnement fictif.
      const fake = webpush.generateVAPIDKeys();
      const auth = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      return json({ status: await send({ endpoint: "https://fcm.googleapis.com/fcm/send/verification", p256dh: fake.publicKey, auth }, TEXT.todo) });
    }
    const { data, error } = await db.rpc("claim_reminders");
    if (error) throw error;
    const out = await Promise.all((data ?? []).map(async (s: { endpoint: string; p256dh: string; auth: string; done: boolean }) => {
      try {
        const status = await send(s, s.done ? TEXT.done : TEXT.todo);
        if (status === 404 || status === 410) await db.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
        if (status >= 400) console.error("envoi", status);
        return status;
      } catch (e) { console.error("envoi", String(e)); return 0; }
    }));
    return json({ sent: out.filter((x) => x >= 200 && x < 300).length, total: out.length });
  } catch (e) { console.error(String(e)); return json({ code: "server" }, 500); }
});

