// «وكيلي» reminders: pg_cron calls this every minute (header x-cron, checked against the vault).
// Sends a web push to every device of the owner for each reminder that is due, then marks it sent.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import webpush from "npm:web-push@3.6.7";

const env = (k: string) => Deno.env.get(k) || "";
const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });

/** VAPID keys live in public.app_keys (service role only); made once on first use (office-api has the same helper). */
async function vapid() {
  const { data } = await admin.from("app_keys").select("k,v").in("k", ["vapid_public", "vapid_private"]);
  let pub = data?.find((r) => r.k === "vapid_public")?.v, priv = data?.find((r) => r.k === "vapid_private")?.v;
  if (!pub || !priv) {
    const k = webpush.generateVAPIDKeys();
    await admin.from("app_keys").upsert([{ k: "vapid_public", v: k.publicKey }, { k: "vapid_private", v: k.privateKey }], { onConflict: "k", ignoreDuplicates: true });
    const again = await admin.from("app_keys").select("k,v").in("k", ["vapid_public", "vapid_private"]);
    pub = again.data?.find((r) => r.k === "vapid_public")?.v; priv = again.data?.find((r) => r.k === "vapid_private")?.v;
  }
  return { pub: pub as string, priv: priv as string };
}

Deno.serve(async (req) => {
  const token = req.headers.get("x-cron") || "";
  const { data: ok } = await admin.rpc("wakeeli_cron_ok", { p_token: token });
  if (!token || ok !== true) return json({ code: "unauthorized" }, 401);

  const { data: due, error } = await admin.from("reminders").select("id,owner,title,due_at").is("sent_at", null).lte("due_at", new Date().toISOString()).order("due_at").limit(100);
  if (error) return json({ code: "unavailable", message: error.message }, 503);
  if (!due?.length) return json({ sent: 0 });

  const keys = await vapid();
  webpush.setVapidDetails("https://kurlpqljtslbuqlqymoi.supabase.co", keys.pub, keys.priv);
  const owners = [...new Set(due.map((r) => r.owner))];
  const { data: subs } = await admin.from("push_subs").select("endpoint,owner,p256dh,auth").in("owner", owners);
  const { data: wa } = await admin.from("wa_links").select("owner,phone,remind,last_inbound").in("owner", owners).not("phone", "is", null);
  let sent = 0;
  for (const r of due) {
    const payload = JSON.stringify({ title: "وكيلي", body: r.title, tag: "rem-" + r.id, url: "./index.html" });
    for (const s of (subs || []).filter((x) => x.owner === r.owner)) {
      try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600, urgency: "high" }); sent++; }
      catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) await admin.from("push_subs").delete().eq("endpoint", s.endpoint); }
    }
    // WhatsApp: free text within 24 h of the user's last message; after that only with an approved template
    const w = (wa || []).find((x) => x.owner === r.owner && x.remind);
    if (w) {
      const fresh = w.last_inbound && Date.now() - new Date(w.last_inbound).getTime() < 23.5 * 3600e3;
      const tpl = env("TWILIO_REMINDER_CONTENT_SID");
      if (fresh || tpl) { await sendWhatsApp(w.phone, "⏰ " + r.title, fresh ? undefined : tpl); sent++; }
    }
    // marked sent even with no device, so an old reminder is not pushed days later
    await admin.from("reminders").update({ sent_at: new Date().toISOString() }).eq("id", r.id);
  }
  return json({ due: due.length, sent });
});

async function sendWhatsApp(to: string, body: string, contentSid?: string) {
  const sid = env("TWILIO_ACCOUNT_SID"), tok = env("TWILIO_AUTH_TOKEN"), from = env("TWILIO_WHATSAPP_FROM");
  if (!sid || !tok || !from) return;
  const p = new URLSearchParams({ From: from, To: "whatsapp:" + to });
  if (contentSid) { p.set("ContentSid", contentSid); p.set("ContentVariables", JSON.stringify({ 1: body.replace(/^⏰ /, "") })); } else p.set("Body", body);
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, { method: "POST", headers: { authorization: "Basic " + btoa(`${sid}:${tok}`), "content-type": "application/x-www-form-urlencoded" }, body: p });
  if (!r.ok) console.error("twilio", r.status, (await r.text()).slice(0, 200));
}
