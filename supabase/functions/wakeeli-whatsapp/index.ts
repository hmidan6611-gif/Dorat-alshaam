// «وكيلي» on WhatsApp (Twilio). Twilio posts each incoming WhatsApp message here.
// - Checks Twilio's signature (TWILIO_AUTH_TOKEN), so only Twilio can call it.
// - A 6-digit code links the phone to the account that asked for it on the site.
// - From a linked phone, the message goes to Claude with a few tools; the answer is sent back with Twilio's API.
// Secrets: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM (e.g. whatsapp:+14155238886), ANTHROPIC_API_KEY.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import Anthropic from "npm:@anthropic-ai/sdk@1.14.0";

const env = (k: string) => Deno.env.get(k) || "";
const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
const URL_SELF = "https://kurlpqljtslbuqlqymoi.supabase.co/functions/v1/wakeeli-whatsapp";
const twiml = (msg = "") => new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${msg ? `<Message>${msg.replace(/[<&>]/g, (c) => ({ "<": "&lt;", "&": "&amp;", ">": "&gt;" }[c]!))}</Message>` : ""}</Response>`, { headers: { "content-type": "text/xml" } });

async function validSignature(req: Request, params: URLSearchParams) {
  const sig = req.headers.get("x-twilio-signature") || "";
  const token = env("TWILIO_AUTH_TOKEN");
  if (!sig || !token) return false;
  const data = URL_SELF + [...params.keys()].sort().map((k) => k + params.getAll(k).join("")).join("");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(token), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));
  const b64 = btoa(String.fromCharCode(...mac));
  return b64.length === sig.length && [...b64].every((c, i) => c === sig[i]);
}

async function sendWhatsApp(to: string, body: string) {
  const sid = env("TWILIO_ACCOUNT_SID"), tok = env("TWILIO_AUTH_TOKEN"), from = env("TWILIO_WHATSAPP_FROM");
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: { authorization: "Basic " + btoa(`${sid}:${tok}`), "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ From: from, To: "whatsapp:" + to, Body: body.slice(0, 1500) }),
  });
  if (!r.ok) console.error("twilio send", r.status, (await r.text()).slice(0, 300));
}

const kwDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuwait" });
const kwNow = () => new Date().toLocaleString("sv-SE", { timeZone: "Asia/Kuwait" }).replace(" ", "T").slice(0, 16);

async function agent(owner: string, text: string, history: { role: string; content: string }[]) {
  const base = `data/users/${owner}`;
  const [{ data: st }, { data: br }] = await Promise.all([
    admin.from("docs").select("data").eq("col", base + "/sync").eq("id", "state").maybeSingle(),
    admin.from("docs").select("data").eq("col", base + "/briefs").eq("id", kwDay()).maybeSingle(),
  ]);
  const inbox = async (data: Record<string, unknown>) => {
    const id = crypto.randomUUID();
    await admin.from("docs").insert({ col: base + "/inbox", id, owner, data: { ...data, at: new Date().toISOString() } });
  };
  const tools = [
    { name: "get_overview", description: "حالة المستخدم: المهام والميزانية والمصاريف والذاكرة (آخر مزامنة من التطبيق)، وملخص اليوم إن وجد.", input_schema: { type: "object", properties: {} } },
    { name: "add_task", description: "أضف مهمة. due بصيغة YYYY-MM-DD، و at بصيغة YYYY-MM-DDTHH:MM بتوقيت الكويت لإشعار بوقت محدد.", input_schema: { type: "object", properties: { title: { type: "string" }, due: { type: "string" }, at: { type: "string" } }, required: ["title"] } },
    { name: "add_expense", description: "سجّل مصروف بالدينار. category واحد من: أكل، مواصلات، فواتير، تسوق، ترفيه، أخرى.", input_schema: { type: "object", properties: { name: { type: "string" }, amount: { type: "number" }, category: { type: "string" } }, required: ["name", "amount"] } },
    { name: "list_reminders", description: "التذكيرات القادمة.", input_schema: { type: "object", properties: {} } },
  ];
  const run = async (name: string, i: any): Promise<string> => {
    if (name === "get_overview") return JSON.stringify({ state: st?.data?.json ? JSON.parse(st.data.json) : null, today_brief: br?.data?.text || null });
    if (name === "add_task") {
      const t: Record<string, unknown> = { type: "task", t: String(i.title).slice(0, 200) };
      if (/^\d{4}-\d{2}-\d{2}$/.test(i.due || "")) t.due = i.due;
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(i.at || "")) {
        t.at = i.at.slice(0, 16); t.due = t.at!.toString().slice(0, 10);
        const due = new Date(t.at + ":00+03:00");
        if (due > new Date()) await admin.from("reminders").insert({ owner, title: t.t, due_at: due.toISOString() });
      }
      await inbox(t); return "تم";
    }
    if (name === "add_expense") {
      if (!(+i.amount > 0)) return "مبلغ غير صحيح";
      await inbox({ type: "expense", n: String(i.name).slice(0, 80), a: +i.amount, c: String(i.category || "أخرى"), d: kwDay() }); return "تم";
    }
    if (name === "list_reminders") {
      const { data } = await admin.from("reminders").select("title,due_at").eq("owner", owner).is("sent_at", null).order("due_at").limit(20);
      return JSON.stringify(data || []);
    }
    return "أداة غير معروفة";
  };
  const system = `أنت "وكيلي"، مساعد شخصي على واتساب. رد بلغة رسالة المستخدم (اللهجة الكويتية إذا كتب بالعربي، وإنجليزي إذا كتب بالإنجليزي). ردود قصيرة جداً تناسب واتساب، بدون Markdown. العملة الدينار الكويتي. الوقت الحين ${kwNow()} بتوقيت الكويت.
تقدر تضيف مهام وتذكيرات بوقت ومصاريف، وتقرأ حالة المستخدم وملخص اليوم. المهام والمصاريف توصل للتطبيق أول ما يفتحه. لا تدفع ولا ترسل إيميلات من هنا.`;
  const client = new Anthropic({ apiKey: env("ANTHROPIC_API_KEY") });
  let messages: any[] = [...history.slice(-10), { role: "user", content: text.slice(0, 2000) }];
  for (let round = 0; round < 5; round++) {
    const m = await client.messages.create({ model: "claude-opus-5-5", max_tokens: 1500, system, tools, messages, output_config: { effort: "low" } } as any);
    if (m.stop_reason !== "tool_use") return m.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").trim() || "تم ✓";
    messages = [...messages, { role: "assistant", content: m.content }];
    const results = [];
    for (const b of m.content as any[]) if (b.type === "tool_use") results.push({ type: "tool_result", tool_use_id: b.id, content: await run(b.name, b.input || {}) });
    messages.push({ role: "user", content: results });
  }
  return "تم ✓";
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  const params = new URLSearchParams(await req.text());
  if (!(await validSignature(req, params))) return new Response("forbidden", { status: 403 });
  const from = (params.get("From") || "").replace(/^whatsapp:/, "");
  const body = (params.get("Body") || "").trim();
  if (!from) return twiml();

  // linking: a 6-digit code asked for on the site
  const code = body.replace(/[^\d٠-٩]/g, "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const { data: linked } = await admin.from("wa_links").select("owner,history").eq("phone", from).maybeSingle();
  if (!linked && code.length === 6) {
    const { data: row } = await admin.from("wa_links").select("owner,pending_phone,code_expires").eq("code", code).maybeSingle();
    if (row && row.pending_phone === from && new Date(row.code_expires) > new Date()) {
      await admin.from("wa_links").update({ phone: from, pending_phone: null, code: null, code_expires: null, last_inbound: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("owner", row.owner);
      return twiml("✓ تم ربط واتساب بوكيلي. اكتب لي أي شي، مثلاً: ذكّرني بكرة الساعة 9 أتصل بالبنك.\n✓ WhatsApp is linked to Wakeeli.");
    }
    return twiml("الرمز غير صحيح أو انتهى. اطلب رمز جديد من التطبيق.\nThe code is wrong or expired. Get a new one in the app.");
  }
  if (!linked) return twiml("هذا الرقم مو مربوط بوكيلي. افتح التطبيق ← بريدي ← واتساب، واطلب رمز الربط.\nThis number is not linked. Open the app → Mail → WhatsApp to get a link code.");

  await admin.from("wa_links").update({ last_inbound: new Date().toISOString() }).eq("owner", linked.owner);
  const { data: ok } = await admin.rpc("bump_usage", { p_user: linked.owner, p_cap: Number(env("DAILY_REQUEST_LIMIT")) || 300 });
  if (ok === false) return twiml("وصلت للحد اليومي. جرّب بكرة.");

  // answer after Twilio's 15 s window: reply now with nothing, send the answer with the API
  // deno-lint-ignore no-explicit-any
  (globalThis as any).EdgeRuntime?.waitUntil((async () => {
    try {
      const hist = Array.isArray(linked.history) ? linked.history : [];
      const answer = await agent(linked.owner, body || "(رسالة بدون نص)", hist);
      await sendWhatsApp(from, answer);
      const next = [...hist, { role: "user", content: body.slice(0, 1000) }, { role: "assistant", content: answer.slice(0, 1500) }].slice(-12);
      await admin.from("wa_links").update({ history: next, updated_at: new Date().toISOString() }).eq("owner", linked.owner);
    } catch (e) { console.error(e); await sendWhatsApp(from, "تعذّر الرد الحين، جرّب بعد شوي."); }
  })());
  return twiml();
});
