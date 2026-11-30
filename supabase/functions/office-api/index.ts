// Server side of the standalone office (GitHub Pages + Supabase).
// Holds the secrets (ANTHROPIC_API_KEY or GEMINI_API_KEY, COMPOSIO_API_KEY, AZURE_SPEECH_KEY or ELEVENLABS_API_KEY): they are set in Supabase → Edge Functions → Secrets,
// never in the page. Every call needs a signed-in user; optional ALLOWED_EMAILS limits who may use the paid APIs,
// and DAILY_REQUEST_LIMIT caps requests per user per day.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import Anthropic from "npm:@anthropic-ai/sdk@1.14.0";
import { Composio } from "npm:@composio/core@0.32.0";
import webpush from "npm:web-push@3.6.7";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const env = (k: string) => Deno.env.get(k) || "";
const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "content-type": "application/json" } });

// only what the office uses
const TOOLKITS = new Set(["gmail", "googledrive", "googlecalendar", "slack"]);
const SLUGS = new Set(["GMAIL_SEND_EMAIL", "GMAIL_FETCH_EMAILS", "GMAIL_FETCH_MESSAGE_BY_THREAD_ID", "GMAIL_CREATE_EMAIL_DRAFT", "GOOGLEDRIVE_CREATE_FILE_FROM_TEXT", "GOOGLECALENDAR_CREATE_EVENT", "GOOGLECALENDAR_EVENTS_LIST_ALL_CALENDARS", "SLACK_SEND_MESSAGE"]);
const EFFORT: Record<string, string> = { quick: "low", default: "medium", complex: "high" };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ code: "bad_request" }, 405);
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: auth } = await admin.auth.getUser(token);
  const user = auth?.user;
  if (!user) return json({ code: "unauthorized", message: "سجّل الدخول أولاً." }, 401);
  const allowed = env("ALLOWED_EMAILS").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const permitted = !allowed.length || allowed.includes((user.email || "").toLowerCase());
  let body: Record<string, any>;
  try { body = await req.json(); } catch { return json({ code: "bad_request" }, 400); }

  if (body.route === "push_key") return json({ key: (await vapid()).pub });
  if (body.route === "status") return json({ ai: !!(env("ANTHROPIC_API_KEY") || env("GEMINI_API_KEY")) && permitted, composio: !!env("COMPOSIO_API_KEY") && permitted, tts: !!(env("ELEVENLABS_API_KEY") || (env("AZURE_SPEECH_KEY") && env("AZURE_SPEECH_REGION"))) && permitted, wa: !!(env("TWILIO_ACCOUNT_SID") && env("TWILIO_AUTH_TOKEN") && env("TWILIO_WHATSAPP_FROM")), call: !!env("BLAND_API_KEY") && permitted, web: !!env("GEMINI_API_KEY") && permitted, permitted });
  if (!permitted) return json({ code: "not_granted", message: "حسابك غير مسموح له باستخدام الذكاء والخدمات في هذا المكتب." }, 403);
  const cap = Number(env("DAILY_REQUEST_LIMIT")) || 300;
  const { data: ok, error } = await admin.rpc("bump_usage", { p_user: user.id, p_cap: cap });
  if (error) return json({ code: "unavailable", message: "تعذّر التحقق من الاستخدام." }, 503);
  if (ok === false) return json({ code: "rate_limited", message: "وصلت إلى الحد اليومي للطلبات. جرّب غداً." }, 429);

  if (typeof body.route === "string" && body.route.startsWith("wa_")) return whatsapp(user.id, body);
  if (body.route === "sample") return sample(body);
  if (body.route === "composio") return composio(user.id, body);
  if (body.route === "tts") return tts(body);
  if (body.route === "ai_call" || body.route === "ai_call_status") return aiCall(user.id, body);
  if (body.route === "web") return webSearch(body);
  return json({ code: "bad_request" }, 400);
});

/** Claude: one round of a conversation, streamed back as NDJSON lines {t} (text delta) then {final} or {error}. */
function sample(body: Record<string, any>) {
  if (!Array.isArray(body.messages) || !body.messages.length) return json({ code: "bad_request" }, 400);
  if (!env("ANTHROPIC_API_KEY")) {
    if (env("GEMINI_API_KEY")) return geminiSample(body);
    return json({ code: "capability_disabled", message: "مفتاح الذكاء (ANTHROPIC_API_KEY أو GEMINI_API_KEY) غير مضبوط في الخادم." }, 503);
  }
  const client = new Anthropic({ apiKey: env("ANTHROPIC_API_KEY") });
  // a conversation that started on Gemini carries a "sig" on its tool calls; Claude does not accept extra fields
  const messages = body.messages.map((m: any) => Array.isArray(m.content) ? { ...m, content: m.content.map((b: any) => b && b.type === "tool_use" ? { type: "tool_use", id: b.id, name: b.name, input: b.input } : b) } : m);
  const params: Record<string, unknown> = {
    model: "claude-opus-5-5",
    max_tokens: 32000,
    messages,
    output_config: { effort: EFFORT[body.tier] || "medium" },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
  };
  if (typeof body.system === "string" && body.system) params.system = body.system;
  if (Array.isArray(body.tools) && body.tools.length) params.tools = body.tools.slice(0, 40).map((t: any) => ({ name: String(t.name), description: String(t.description || ""), input_schema: t.input_schema || { type: "object", properties: {} } }));
  const enc = new TextEncoder();
  // deno-lint-ignore no-explicit-any
  const stream = (client.beta.messages as any).stream(params);
  const out = new ReadableStream({
    async start(c) {
      const send = (o: unknown) => c.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        stream.on("text", (d: string) => send({ t: d }));
        const m = await stream.finalMessage();
        send({ final: { content: m.content, stop_reason: m.stop_reason, usage: m.usage } });
      } catch (e: any) {
        const status = e?.status;
        send({ error: { code: status === 429 ? "rate_limited" : status === 400 ? "invalid_request" : status === 401 ? "capability_disabled" : "unavailable", message: String(e?.message || e).slice(0, 300) } });
      }
      c.close();
    },
    cancel() { try { stream.abort(); } catch { /* already done */ } },
  });
  return new Response(out, { headers: { ...CORS, "content-type": "application/x-ndjson" } });
}

/** Google Gemini (free tier, GEMINI_API_KEY) when there is no Anthropic key. The page speaks Anthropic's format:
 *  messages with text / image / tool_use / tool_result blocks in, NDJSON {t} deltas and an Anthropic-shaped
 *  {final} out. Gemini's thought signature rides along on each tool_use block as "sig" so the next round can return it.
 *  GEMINI_MODEL picks the first model to try (default gemini-3.5-flash-lite: on the free tier the big flash models are
 *  often congested and can take a minute to answer "busy", the lite ones answer in about a second). Each attempt gets
 *  12 s to start answering; on "busy" (503), "too many requests" (429), "not available" (404) or that timeout the next
 *  model is tried. Gemini 3 models run with low thinking for quick replies. */
const GEM = "https://generativelanguage.googleapis.com/v1beta";
let gemList: string[] = [], gemListAt = 0;
async function geminiModels(key: string): Promise<string[]> {
  const first = env("GEMINI_MODEL") || "gemini-3.5-flash-lite";
  if (!gemList.length || Date.now() - gemListAt > 6 * 3600e3) {
    try {
      const r = await fetch(`${GEM}/models?pageSize=200`, { headers: { "x-goog-api-key": key } });
      const names: string[] = r.ok ? ((await r.json()).models || []).filter((m: any) => (m.supportedGenerationMethods || []).includes("generateContent")).map((m: any) => String(m.name).replace("models/", "")) : [];
      const ver = (n: string) => parseFloat((n.match(/gemini-([\d.]+)/) || [])[1] || "0");
      gemList = names.filter((n) => /^gemini-[\d.]+-flash(-lite)?$/.test(n)).sort((a, b) => ver(b) - ver(a) || (a.includes("lite") ? 1 : 0) - (b.includes("lite") ? 1 : 0));
      gemListAt = Date.now();
    } catch { /* keep the default only */ }
  }
  // fast lite models first, then the newest full flash model as a stronger fallback
  const flash = gemList.filter((n) => !n.includes("lite")), lite = gemList.filter((n) => n.includes("lite"));
  return [...new Set([first, "gemini-flash-lite-latest", ...lite.slice(0, 1), ...flash.slice(0, 1)])].slice(0, 4);
}
function gemSchema(s: any): any {
  if (!s || typeof s !== "object") return s;
  const out: any = {};
  for (const k of ["type", "description", "enum", "required", "format", "nullable"]) if (s[k] !== undefined) out[k] = s[k];
  if (s.items) out.items = gemSchema(s.items);
  if (s.properties) { out.properties = {}; for (const [k, v] of Object.entries(s.properties)) out.properties[k] = gemSchema(v); }
  return out;
}
function geminiSample(body: Record<string, any>) {
  const key = env("GEMINI_API_KEY");
  const names = new Map<string, string>();
  for (const m of body.messages) if (Array.isArray(m.content)) for (const b of m.content) if (b?.type === "tool_use") names.set(b.id, b.name);
  const parts = (c: any): any[] => {
    if (typeof c === "string") return [{ text: c || " " }];
    const out: any[] = [];
    for (const b of c || []) {
      if (b?.type === "text" && b.text) out.push({ text: b.text });
      else if (b?.type === "image" && b.source?.data) out.push({ inlineData: { mimeType: b.source.media_type || "image/jpeg", data: b.source.data } });
      else if (b?.type === "tool_use") out.push({ functionCall: { name: b.name, args: b.input || {} }, ...(b.sig ? { thoughtSignature: b.sig } : {}) });
      else if (b?.type === "tool_result") out.push({ functionResponse: { name: names.get(b.tool_use_id) || "tool", response: { content: typeof b.content === "string" ? b.content : JSON.stringify(b.content ?? null), ...(b.is_error ? { error: true } : {}) } } });
    }
    return out.length ? out : [{ text: " " }];
  };
  const contents = body.messages.map((m: any) => ({ role: m.role === "assistant" ? "model" : "user", parts: parts(m.content) }));
  const req: Record<string, any> = { contents, generationConfig: { maxOutputTokens: 8192 } };
  if (typeof body.system === "string" && body.system) req.systemInstruction = { parts: [{ text: body.system }] };
  if (Array.isArray(body.tools) && body.tools.length) {
    req.tools = [{ functionDeclarations: body.tools.slice(0, 40).map((t: any) => {
      const p = gemSchema(t.input_schema || {});
      return { name: String(t.name), description: String(t.description || ""), ...(p.properties && Object.keys(p.properties).length ? { parameters: p } : {}) };
    }) }];
  }
  const enc = new TextEncoder();
  const out = new ReadableStream({
    async start(c) {
      const send = (o: unknown) => c.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        const models = await geminiModels(key);
        let r: Response | null = null;
        for (let i = 0; i < models.length; i++) {
          const m = models[i], body = { ...req, generationConfig: { ...req.generationConfig, ...(/^gemini-3/.test(m) ? { thinkingConfig: { thinkingLevel: "low" } } : /^gemini-2\.5/.test(m) ? { thinkingConfig: { thinkingBudget: 0 } } : {}) } };
          const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 12000);
          try {
            r = await fetch(`${GEM}/models/${encodeURIComponent(m)}:streamGenerateContent?alt=sse`, { method: "POST", headers: { "x-goog-api-key": key, "content-type": "application/json" }, body: JSON.stringify(body), signal: ac.signal });
          } catch { r = new Response("timed out", { status: 503 }); }
          clearTimeout(timer);
          if (![404, 429, 500, 503].includes(r.status)) break;
          if (i < models.length - 1) await r.text();
        }
        if (!r || !r.ok) {
          const st = r?.status || 0, msg = r ? (await r.text()).slice(0, 300) : "no response";
          send({ error: { code: st === 429 ? "rate_limited" : st === 400 ? "invalid_request" : st === 401 || st === 403 ? "capability_disabled" : "unavailable", message: msg } });
          c.close(); return;
        }
        const reader = r.body!.getReader(), dec = new TextDecoder();
        let buf = "", text = "", finish = "";
        const calls: any[] = [];
        for (;;) {
          const { done, value } = await reader.read(); if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
            if (!line.startsWith("data:")) continue;
            let j: any; try { j = JSON.parse(line.slice(5)); } catch { continue; }
            const cand = j.candidates?.[0];
            for (const p of cand?.content?.parts || []) {
              if (p.thought) continue;
              if (typeof p.text === "string" && p.text) { text += p.text; send({ t: p.text }); }
              if (p.functionCall) calls.push({ type: "tool_use", id: "g" + crypto.randomUUID().replace(/-/g, "").slice(0, 20), name: p.functionCall.name, input: p.functionCall.args || {}, ...(p.thoughtSignature ? { sig: p.thoughtSignature } : {}) });
            }
            if (cand?.finishReason) finish = cand.finishReason;
          }
        }
        const content: any[] = [];
        if (text) content.push({ type: "text", text });
        content.push(...calls);
        send({ final: { content, stop_reason: calls.length ? "tool_use" : finish === "MAX_TOKENS" ? "max_tokens" : "end_turn", usage: {} } });
      } catch (e: any) {
        send({ error: { code: "unavailable", message: String(e?.message || e).slice(0, 300) } });
      }
      c.close();
    },
  });
  return new Response(out, { headers: { ...CORS, "content-type": "application/x-ndjson" } });
}

/** Web search for the agent: Gemini answers with Google Search grounding (works on the free GEMINI_API_KEY).
 *  Returns a short answer and up to 4 sources. Same model order and 15 s per-model limit as the chat. */
async function webSearch(body: Record<string, any>) {
  const q = String(body.q || "").trim().slice(0, 500);
  if (!q) return json({ code: "bad_request" }, 400);
  const key = env("GEMINI_API_KEY");
  if (!key) return json({ code: "capability_disabled", message: "البحث يحتاج GEMINI_API_KEY في الخادم." }, 503);
  const now = new Date().toISOString().slice(0, 16).replace("T", " ");
  const prompt = `${q}\n\nAnswer accurately and briefly (at most 5 short sentences) using current Google Search results. ${body.lang === "en" ? "Reply in English." : "Reply in Arabic (Gulf dialect is fine)."} Give concrete numbers, dates and names when they matter. The user is in Kuwait unless the question says otherwise. Now (UTC): ${now}.`;
  let last = "";
  for (const m of await geminiModels(key)) {
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 15000);
    let r: Response;
    try {
      r = await fetch(`${GEM}/models/${encodeURIComponent(m)}:generateContent`, {
        method: "POST", signal: ac.signal,
        headers: { "x-goog-api-key": key, "content-type": "application/json" },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], tools: [{ google_search: {} }], generationConfig: { maxOutputTokens: 1024, ...(/^gemini-3/.test(m) ? { thinkingConfig: { thinkingLevel: "low" } } : {}) } }),
      });
    } catch { clearTimeout(timer); last = "timed out"; continue; }
    clearTimeout(timer);
    if ([404, 429, 500, 503].includes(r.status)) { last = (await r.text()).slice(0, 200); continue; }
    if (!r.ok) return json({ code: r.status === 400 ? "invalid_request" : "upstream_error", message: (await r.text()).slice(0, 300) }, 502);
    const d = await r.json().catch(() => ({}));
    const c = d?.candidates?.[0];
    const text = (c?.content?.parts || []).filter((p: any) => !p.thought && typeof p.text === "string").map((p: any) => p.text).join("").trim();
    const sources = (c?.groundingMetadata?.groundingChunks || []).map((g: any) => ({ title: String(g?.web?.title || ""), url: String(g?.web?.uri || "") })).filter((x: any) => x.url).slice(0, 4);
    if (text) return json({ text, sources });
    last = "empty answer";
  }
  return json({ code: "unavailable", message: last || "no answer" }, 503);
}

/** Composio with the server's key, acting as this signed-in user (their own connected accounts). */
async function composio(userId: string, body: Record<string, any>) {
  if (!env("COMPOSIO_API_KEY")) return json({ code: "server_not_connected", message: "مفتاح Composio غير مضبوط في الخادم." }, 503);
  const cx = new Composio({ apiKey: env("COMPOSIO_API_KEY") });
  try {
    if (body.action === "execute") {
      const slug = String(body.slug || "");
      if (!SLUGS.has(slug)) return json({ code: "blocked_by_policy", message: "هذه الأداة غير مسموحة." }, 403);
      const r = await cx.tools.execute(slug, { userId, arguments: body.arguments || {}, dangerouslySkipVersionCheck: true });
      return json({ successful: r.successful, data: r.data, error: r.error });
    }
    const toolkit = String(body.toolkit || "");
    if (!TOOLKITS.has(toolkit)) return json({ code: "blocked_by_policy", message: "هذه الخدمة غير مسموحة." }, 403);
    if (body.action === "list") {
      const r = await cx.connectedAccounts.list({ userIds: [userId], toolkitSlugs: [toolkit] });
      return json({ accounts: (r.items || []).map((i: any) => ({ id: i.id, status: i.status })) });
    }
    if (body.action === "connect") {
      const r = await cx.toolkits.authorize(userId, toolkit);
      return json({ redirect_url: r.redirectUrl });
    }
    return json({ code: "bad_request" }, 400);
  } catch (e: any) {
    return json({ code: "tool_error", message: String(e?.message || e).slice(0, 300) }, 502);
  }
}

/** Voice: Microsoft Azure Speech first when it is set up (Kuwaiti neural voices, free tier),
 *  else ElevenLabs. Secrets: AZURE_SPEECH_KEY, AZURE_SPEECH_REGION (e.g. uaenorth), optional AZURE_SPEECH_VOICE
 *  (default ar-KW-FahedNeural) and AZURE_SPEECH_VOICE_EN for English text (default en-US-AndrewNeural). */
const xmlEsc = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]!));
async function azureTts(text: string): Promise<Response | null> {
  const key = env("AZURE_SPEECH_KEY"), region = env("AZURE_SPEECH_REGION").trim().toLowerCase();
  if (!key || !region || !/^[a-z0-9]+$/.test(region)) return null;
  const arabic = /[\u0600-\u06FF]/.test(text);
  const voice = arabic ? (env("AZURE_SPEECH_VOICE") || "ar-KW-FahedNeural") : (env("AZURE_SPEECH_VOICE_EN") || "en-US-AndrewNeural");
  const lang = voice.split("-").slice(0, 2).join("-");
  const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${xmlEsc(lang)}"><voice name="${xmlEsc(voice)}">${xmlEsc(text)}</voice></speak>`;
  const r = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: "POST",
    headers: { "Ocp-Apim-Subscription-Key": key, "content-type": "application/ssml+xml", "X-Microsoft-OutputFormat": "audio-24khz-96kbitrate-mono-mp3", "user-agent": "leo-app" },
    body: ssml,
  });
  if (!r.ok) {
    console.error("azure tts", r.status, (await r.text()).slice(0, 200));
    return null; // fall back to ElevenLabs if it is set up
  }
  return new Response(r.body, { headers: { ...CORS, "content-type": "audio/mpeg", "cache-control": "no-store" } });
}

async function tts(body: Record<string, any>) {
  const text = String(body.text || "").trim().slice(0, 2000);
  if (!text) return json({ code: "bad_request" }, 400);
  const az = await azureTts(text);
  if (az) return az;
  const key = env("ELEVENLABS_API_KEY");
  if (!key) return json({ code: "capability_disabled", message: "مفتاح الصوت (Azure أو ElevenLabs) غير مضبوط في الخادم." }, 503);
  const voice = env("ELEVENLABS_VOICE_ID") || "JBFqnCBsd6RMkjVDRZzb";
  const model = env("ELEVENLABS_MODEL") || "eleven_flash_v2_5"; // the fast model: speech starts much sooner
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({ text, model_id: model, ...(/v2_5|v3/.test(model) ? { language_code: /[\u0600-\u06FF]/.test(text) ? "ar" : "en" } : {}), voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.2, use_speaker_boost: true } }),
  });
  if (!r.ok) {
    const msg = (await r.text()).slice(0, 300);
    return json({ code: r.status === 429 ? "rate_limited" : r.status === 401 ? "capability_disabled" : "upstream_error", message: msg }, r.status === 429 ? 429 : 502);
  }
  return new Response(r.body, { headers: { ...CORS, "content-type": "audio/mpeg", "cache-control": "no-store" } });
}

/** «ليو» calls someone and talks for the user (Bland AI). BLAND_API_KEY is a secret; optional BLAND_VOICE, BLAND_LANGUAGE,
 *  BLAND_MAX_MINUTES, BLAND_FROM, DEFAULT_COUNTRY_CODE (965). Every call carries its owner in metadata, and only the owner can read it back. */
function e164(raw: string, cc = "965") {
  let n = String(raw || "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[^\d+]/g, "");
  if (n.startsWith("00")) n = "+" + n.slice(2);
  if (!n.startsWith("+")) n = n.length <= 8 ? "+" + cc + n.replace(/^0+/, "") : "+" + n;
  return /^\+[1-9]\d{7,14}$/.test(n) ? n : "";
}
function callTask(me: string, who: string, goal: string, lang: string) {
  const boss = me || "صاحبي";
  return [
    `You are Leo (ليو), the personal AI assistant of ${boss}. You are phoning ${who || "this person"} on ${boss}'s behalf.`,
    `The goal of this call: ${goal}`,
    lang === "en" ? "Speak English." : "Speak natural Gulf (Kuwaiti) Arabic. If the other person speaks another language, answer in their language.",
    `Early in the call, say plainly that you are an AI assistant calling for ${boss}. Never pretend to be ${boss} or a human.`,
    "Be polite, warm and brief. Keep each turn to one or two short sentences and let them talk.",
    `Stick to the goal. If they ask something you do not know, or want a decision only ${boss} can make, say you will pass it on to ${boss} and note their answer.`,
    `Never share any other personal information about ${boss}, never agree to payments, and never give out codes or passwords.`,
    "When the goal is done, or they want to end the call, thank them, say goodbye and end the call. If you reach voicemail, leave one short message with the goal and hang up.",
  ].join("\n");
}
async function aiCall(owner: string, body: Record<string, any>) {
  const key = env("BLAND_API_KEY");
  if (!key) return json({ code: "capability_disabled", message: "مفتاح المكالمات (BLAND_API_KEY) غير مضبوط في الخادم." }, 503);
  const H = { authorization: `Bearer ${key}`, "content-type": "application/json" };
  if (body.route === "ai_call_status") {
    const id = String(body.id || "").replace(/[^\w-]/g, "").slice(0, 80);
    if (!id) return json({ code: "bad_request" }, 400);
    const r = await fetch(`https://api.bland.ai/v1/calls/${id}`, { headers: H });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return json({ code: "upstream_error", message: String(d?.message || d?.errors?.[0]?.message || `HTTP ${r.status}`).slice(0, 300) }, 502);
    if (d?.metadata?.owner !== owner) return json({ code: "not_found" }, 404);
    const st = String(d.status || d.queue_status || "");
    const done = d.completed === true || /complete|fail|busy|no-answer|cancel|error/.test(st);
    return json({ id, status: st, done, answered_by: d.answered_by ?? null, minutes: d.call_length ?? null, summary: d.summary || "", transcript: String(d.concatenated_transcript || "").slice(0, 6000), error: d.error_message || null, price: d.price ?? null });
  }
  const to = e164(body.number, env("DEFAULT_COUNTRY_CODE") || "965");
  const goal = String(body.goal || "").trim().slice(0, 800);
  if (!to || !goal) return json({ code: "bad_request", message: "الرقم أو الهدف ناقص." }, 400);
  const who = String(body.name || "").trim().slice(0, 60), me = String(body.me || "").trim().slice(0, 40);
  const lang = body.lang === "en" ? "en" : "ar";
  const mins = Math.min(Math.max(Number(env("BLAND_MAX_MINUTES")) || 5, 1), 15);
  const req: Record<string, unknown> = {
    phone_number: to,
    task: callTask(me, who, goal, lang),
    first_sentence: lang === "en"
      ? `Hi${who ? " " + who : ""}, this is Leo, ${me ? me + "'s" : "an"} AI assistant, calling on ${me || "their"} behalf.`
      : `السلام عليكم${who ? " " + who : ""}، معاك ليو، المساعد الذكي${me ? " مال " + me : ""}، أتصل نيابةً عنه.`,
    language: env("BLAND_LANGUAGE") || (lang === "en" ? "en" : "babel"),
    max_duration: mins,
    wait_for_greeting: true,
    record: false,
    metadata: { owner, app: "leo" },
  };
  if (env("BLAND_VOICE")) req.voice = env("BLAND_VOICE");
  if (env("BLAND_FROM")) req.from = env("BLAND_FROM");
  const r = await fetch("https://api.bland.ai/v1/calls", { method: "POST", headers: H, body: JSON.stringify(req) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d?.call_id) {
    const msg = String(d?.message || d?.errors?.[0]?.message || d?.error || `HTTP ${r.status}`).slice(0, 300);
    return json({ code: r.status === 402 || /credit|balance|fund/i.test(msg) ? "no_credit" : r.status === 401 ? "capability_disabled" : "upstream_error", message: msg }, r.status === 429 ? 429 : 502);
  }
  return json({ id: d.call_id, to });
}

/** Web push keys for «ليو» reminders: public.app_keys (service role only), made once on first use.
 *  The leo-reminders function has the same helper and uses the private key to send. */
async function vapid() {
  const { data } = await admin.from("app_keys").select("k,v").in("k", ["vapid_public", "vapid_private"]);
  let pub = data?.find((r) => r.k === "vapid_public")?.v;
  if (!pub || !data?.find((r) => r.k === "vapid_private")) {
    const k = webpush.generateVAPIDKeys();
    await admin.from("app_keys").upsert([{ k: "vapid_public", v: k.publicKey }, { k: "vapid_private", v: k.privateKey }], { onConflict: "k", ignoreDuplicates: true });
    const again = await admin.from("app_keys").select("v").eq("k", "vapid_public").maybeSingle();
    pub = again.data?.v;
  }
  return { pub: pub as string };
}

/** «ليو» WhatsApp link (Twilio): ask for a one-time code for a phone, read the state, unlink, reminders on/off. */
async function whatsapp(owner: string, body: Record<string, any>) {
  const from = env("TWILIO_WHATSAPP_FROM").replace(/^whatsapp:/, "");
  if (!from) return json({ code: "capability_disabled", message: "واتساب غير مضبوط في الخادم (أسرار Twilio)." }, 503);
  const row = async () => (await admin.from("wa_links").select("phone,pending_phone,code_expires,remind").eq("owner", owner).maybeSingle()).data;
  if (body.route === "wa_status") { const r = await row(); return json({ number: from, phone: r?.phone || null, pending: r?.pending_phone || null, remind: r?.remind ?? true }); }
  if (body.route === "wa_link") {
    const phone = String(body.phone || "").replace(/[\s-]/g, "");
    if (!/^\+\d{8,15}$/.test(phone)) return json({ code: "bad_request", message: "اكتب الرقم بالصيغة الدولية، مثلاً +96550000000" }, 400);
    const { data: taken } = await admin.from("wa_links").select("owner").eq("phone", phone).maybeSingle();
    if (taken && taken.owner !== owner) return json({ code: "conflict", message: "هذا الرقم مربوط بحساب ثاني." }, 409);
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000);
    const { error } = await admin.from("wa_links").upsert({ owner, pending_phone: phone, code, code_expires: new Date(Date.now() + 15 * 60e3).toISOString(), updated_at: new Date().toISOString() }, { onConflict: "owner" });
    if (error) return json({ code: "unavailable", message: error.message }, 503);
    return json({ number: from, code, expires_in_min: 15 });
  }
  if (body.route === "wa_unlink") { await admin.from("wa_links").delete().eq("owner", owner); return json({ ok: true }); }
  if (body.route === "wa_remind") { await admin.from("wa_links").update({ remind: !!body.on, updated_at: new Date().toISOString() }).eq("owner", owner); return json({ ok: true }); }
  return json({ code: "bad_request" }, 400);
}
