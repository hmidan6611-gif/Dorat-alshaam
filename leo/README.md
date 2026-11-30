# ليو

A personal AI agent app in Arabic (Kuwaiti dialect): an agent chat that plans and acts with tools, memory,
tasks with due dates, budget, Gmail (read and drafts after approval), bookings, shopping cart, a daily morning brief,
voice input and output, and a glowing orb that moves with the voice.

Arabic (default, right-to-left) or English (left-to-right): the switch in the header remembers the choice per device;
the agent, the brief and the voice follow the chosen language.

One file, `index.html`, runs in two places:

| | Inside claude.ai (artifact) | Standalone site (GitHub Pages) |
| --- | --- | --- |
| Claude | the viewer's Claude (`sample`) | `office-api` → Anthropic API |
| Gmail | the viewer's Gmail connector | Composio, connected per signed-in user |
| Google Calendar | not available | Composio: «تقويمي» tab, agent reads and adds events after approval, confirmed bookings go to the calendar |
| Slack | not available | Composio: saved channel, agent posts after approval, optional morning brief to Slack |
| Receipts | photo → amount, store, category (confirm before logging) | same, image sent through `office-api` |
| Timed reminders | due date in the morning brief | phone notification at the set time: `reminders` table, pg_cron every minute → Edge Function `leo-reminders` → web push |
| Install | – | installable app (manifest + `sw.js`), works offline for the shell |
| WhatsApp | – | Twilio: link a phone with a one-time code, chat with the agent (tasks, reminders, expenses, today's brief), reminders on WhatsApp. Webhook `leo-whatsapp`; tasks and expenses wait in `inbox` until the app opens |
| Sync | across devices through the artifact database | across devices through Supabase (`sync/state`); the newest change wins, a device pulls before it writes |
| Recurring tasks, goals, monthly report | yes | yes; the report downloads as an HTML file |
| Family | – | `families`, `family_members`, `family_items` (row-level security, invite code): shared shopping list and expenses |
| Documents | – | private Storage bucket `leo-docs` + `documents` table; reminders 30 and 7 days before expiry |
| Phone app | – | fingerprint/Face ID lock, Android home-screen widget (see `mobile/README.md`) |
| Voice out | Claude's voice (standard Arabic) | ElevenLabs, voice set on the server |
| Voice in | Claude dictation | browser speech recognition (`ar-KW`) |
| Orb and voice | simulated rhythm | real loudness of the agent's voice and the microphone |
| Data | artifact database + browser storage | Supabase `docs` table under `data/users/<id>/` |

`standalone.js` is loaded before the app's script. On `*.github.io` (or with `?standalone`) it shows a login and
provides the same `window.claude.use(...)` backed by Supabase; anywhere else it does nothing.

## Standalone setup

Uses the same Supabase project and `office-api` function as `ai-office` (`supabase/functions/office-api`).
Secrets in Supabase → Edge Functions → Secrets (never in the page):

- `ANTHROPIC_API_KEY`, or for a free start `GEMINI_API_KEY` (Google AI Studio; optional `GEMINI_MODEL`, default `gemini-3.5-flash-lite`; Claude is used when both are set);, `COMPOSIO_API_KEY` (already used by ai-office), `ALLOWED_EMAILS`, optional `DAILY_REQUEST_LIMIT`
- `ELEVENLABS_API_KEY`: ElevenLabs key with text-to-speech access
- `ELEVENLABS_VOICE_ID`: the voice id of a Gulf/Kuwaiti voice from the ElevenLabs voice library
- `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM` (e.g. `whatsapp:+14155238886`) for WhatsApp; optional `TWILIO_REMINDER_CONTENT_SID` (an approved template with one variable) so reminders reach WhatsApp more than 24 h after your last message. In Twilio, set the WhatsApp number's incoming-message webhook to `https://kurlpqljtslbuqlqymoi.supabase.co/functions/v1/leo-whatsapp` (POST).
- Voice with a Kuwaiti accent on Azure's free tier: `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION` (e.g. `uaenorth`), optional `AZURE_SPEECH_VOICE` (default `ar-KW-FahedNeural`; `ar-KW-NouraNeural` for a female voice) and `AZURE_SPEECH_VOICE_EN`. When Azure is set it is used first; ElevenLabs is the fallback.
- optional `ELEVENLABS_MODEL` (default `eleven_multilingual_v2`; `eleven_v3` also sends `language_code: ar`)

The page is served from GitHub Pages at `/leo/` once this folder is on the branch Pages publishes.

Morning brief: inside claude.ai the 7:00 scheduled task writes it to the artifact database (with a phone notification).
On the standalone site the page writes it itself the first time it is opened each day after 5:00 Kuwait time
(tasks, budget, unread Gmail, today's calendar), saved under `data/users/<id>/briefs/<date>`. «حدّث الملخص» rewrites it in both.
