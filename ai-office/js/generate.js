// Real renders and videos through the viewer's Higgsfield connector. A render or video agent writes the prompt;
// generating it costs credits, so the price is quoted first and the job only starts after you approve it in the
// approvals box. The finished image or clip is attached to the deliverable.
import { el, button, emit, clip } from './util.js';
import { S, byKey } from './state.js';
import { put } from './store.js';
import { callIntegration } from './integrations.js';
import { requestApproval, registerExecutor, openApproval } from './approvals.js';
import { filePreviews, fileActions } from './modal.js';
import { addEvent } from './log.js';
import { notify } from './notify.js';
import { promptOf } from './deliverables.js';

const MODELS = { render: 'gpt_image_2_6', video: 'seedance_2_5' };
const paramsFor = (kind, prompt, o = {}) => kind === 'render'
  ? { model: MODELS.render, prompt, aspect_ratio: o.ratio || '16:9', quality: 'medium', resolution: '1k', use_unlim: false }
  : { model: MODELS.video, prompt, aspect_ratio: o.ratio || '9:16', duration: o.seconds || 5, resolution: '720p', use_unlim: false };

/* ------------------------------------------------------------------ reading the connector's answers defensively */
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
function walk(o, fn, depth = 0) { if (!o || typeof o !== 'object' || depth > 6) return; for (const [k, v] of Object.entries(o)) { fn(k, v); walk(v, fn, depth + 1); } }
function jobIdOf(r) {
  let id = null;
  walk(r, (k, v) => { if (!id && typeof v === 'string' && /job_?id$|^id$/i.test(k) && UUID.test(v)) id = v.match(UUID)[0]; });
  if (!id) { const m = JSON.stringify(r || '').match(UUID); if (m) id = m[0]; }
  return id;
}
function mediaOf(r, kind) {
  let url = null;
  const want = kind === 'video' ? /\.(mp4|webm|mov)(\?|$)/i : /\.(png|jpe?g|webp|gif)(\?|$)/i;
  walk(r, (k, v) => { if (!url && typeof v === 'string' && v.startsWith('https://') && (want.test(v) || /url|result|output/i.test(k))) url = v; });
  return url;
}
const statusOf = r => { let s = ''; walk(r, (k, v) => { if (!s && /^status$/i.test(k) && typeof v === 'string') s = v.toLowerCase(); }); return s; };
const creditsOf = r => { let c = null; walk(r, (k, v) => { if (c === null && /^credits(_exact)?$/.test(k) && typeof v === 'number') c = v; }); return c; };

/* ------------------------------------------------------------------ ask: quote, then approval */
export async function askGenerate(file, kind, opts = {}) {
  const prompt = clip(opts.prompt || promptOf(file.content) || file.content, 1800);
  const params = paramsFor(kind, prompt, opts);
  let cost = null, balance = null;
  try { cost = creditsOf(await callIntegration('gen', kind === 'render' ? 'estimate_image_cost' : 'estimate_video_cost', { params })); } catch { /* quoted again on approval screen */ }
  try { balance = (await callIntegration('gen', 'balance', {}))?.credits ?? null; } catch { /* unknown */ }
  const a = requestApproval({
    kind, agentKey: file.agentKey,
    title: `${kind === 'render' ? 'توليد صورة رندر' : 'توليد فيديو'}: «${clip(file.title, 40)}»${cost !== null ? ` · ${cost} رصيد` : ''}`,
    preview: `${cost !== null ? `التكلفة: ${cost} رصيد Higgsfield${balance !== null ? ` (رصيدك ${balance})` : ''}\n` : 'التكلفة: تُحسب عند التنفيذ\n'}النموذج: ${params.model} · ${params.aspect_ratio}${kind === 'video' ? ` · ${params.duration} ثوانٍ` : ''}\n\nالوصف المرسل للمولّد:\n${prompt}`,
    payload: { fileId: file.id, kind, params },
  });
  openApproval(a);
}

/* ------------------------------------------------------------------ run after approval */
async function run(a) {
  const { fileId, kind, params } = a.payload;
  const file = S.files.find(f => f.id === fileId);
  const r = await callIntegration('gen', kind === 'render' ? 'generate_image' : 'generate_video', { params, context: 'Studio deliverable approved by the user' });
  let url = mediaOf(r, kind), id = jobIdOf(r);
  if (!url && !id) throw { code: 'tool_error', message: 'لم يرجع المولّد رقم مهمة.' };
  const ag = byKey(a.agentKey);
  if (ag) addEvent(ag, `بدأ توليد ${kind === 'render' ? 'الصورة' : 'الفيديو'} لـ«${clip(file?.title || '', 40)}»`);
  // wait for the job (images take seconds, videos a few minutes)
  const until = Date.now() + (kind === 'render' ? 4 : 12) * 60000;
  while (!url && Date.now() < until) {
    const w = await callIntegration('gen', 'jobs_wait', { jobs: [{ index: 0, job_id: id }], timeout_seconds: 15 });
    url = mediaOf(w, kind);
    const st = statusOf(w);
    if (/fail|nsfw|ip_detected|cancel/.test(st)) throw { code: 'tool_error', message: `فشل التوليد (${st}).` };
  }
  if (!url) throw { code: 'tool_error', message: 'التوليد ما زال يعمل. ستجده لاحقاً في حسابك على Higgsfield.' };
  if (file) {
    file.media = { url, type: kind, jobId: id || '', at: Date.now() };
    put('files', file.id, file); emit('files-changed', ag);
  }
  notify({ text: `${kind === 'render' ? 'صورة الرندر' : 'الفيديو'} جاهز: «${clip(file?.title || '', 50)}»`, kind: 'done', agentKey: a.agentKey });
  return `تم التوليد · ${url}`;
}
registerExecutor('render', run);
registerExecutor('video', run);

/* ------------------------------------------------------------------ in the file viewer */
const mediaView = file => {
  if (!file.media?.url) return null;
  const box = el('div', 'media-view');
  if (file.media.type === 'video') { const v = document.createElement('video'); v.src = file.media.url; v.controls = true; v.playsInline = true; box.append(v); }
  else { const im = new Image(); im.src = file.media.url; im.alt = file.title; box.append(im); }
  const link = el('a', '', 'افتح الملف الأصلي'); link.href = file.media.url; link.target = '_blank'; link.rel = 'noopener'; box.append(link);
  return box;
};
filePreviews.render = mediaView;
filePreviews.video = mediaView;
fileActions.push(file => {
  if (file.kind !== 'render' && file.kind !== 'video') return [];
  const label = file.kind === 'render' ? (file.media ? 'ولّد صورة أخرى' : 'ولّد الصورة') : (file.media ? 'ولّد فيديو آخر' : 'ولّد الفيديو');
  return [button('btn gold', label, () => askGenerate(file, file.kind))];
});
