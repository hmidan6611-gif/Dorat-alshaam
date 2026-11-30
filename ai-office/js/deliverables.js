// Studio deliverables: what each studio agent actually hands over.
//  plan  → a measured floor plan (rooms, doors, windows in metres) drawn as SVG and exported to DXF for AutoCAD
//  brief → a client brief as a styled RTL HTML page
//  render / video → the prompt and spec; the image or clip itself is generated after approval (generate.js)
import { el, button, clip, on, $ } from './util.js';
import { S } from './state.js';
import { AI, aiReady } from './ai.js';
import { openModal, openFile, filePreviews, fileActions } from './modal.js';

export const KIND_LABEL = { text: 'مستند', plan: 'مخطط', brief: 'Brief', render: 'رندر', video: 'فيديو' };
const num = (v, lo, hi, d = 0) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

/* ------------------------------------------------------------------ what each kind of agent is asked to write */
export function deliverHint(kind) {
  if (kind === 'plan') return '\n\nأنت ترسم مسقطاً معمارياً: صف المسقط بدقة كمهندس، بأسماء الفراغات وأبعاد كل فراغ بالمتر وموقعه، وأماكن الأبواب والنوافذ، ثم ملاحظات التصميم.';
  if (kind === 'render') return '\n\nأنت تجهز صورة رندر: اكتب وصف المشهد بالعربية (الزاوية، المواد، الإضاءة، الوقت، الأجواء)، ثم في آخر الملف سطراً يبدأ بـ PROMPT: يليه وصف إنجليزي مفصل في فقرة واحدة لمولّد الصور (architectural visualization, photorealistic, ...).';
  if (kind === 'video') return '\n\nأنت تجهز فيديو قصيراً: اكتب السيناريو مقسماً إلى لقطات بالثواني وحركة الكاميرا، ثم في آخر الملف سطراً يبدأ بـ PROMPT: يليه وصف إنجليزي في فقرة واحدة لمولّد الفيديو لأهم لقطة (cinematic, slow dolly, ...).';
  if (kind === 'brief') return '\n\nأنت تكتب Brief للعميل: أقسام واضحة بعناوين قصيرة (نبذة، المتطلبات، المساحات، الأسلوب، الميزانية والمدة، التسليمات، الخطوات التالية).';
  return '';
}
export const promptOf = text => (String(text).match(/PROMPT:\s*([\s\S]+)$/i)?.[1] || '').trim().slice(0, 1800);

/* ------------------------------------------------------------------ floor plans */
/** Ask Claude to turn the written plan into geometry. Returns a clean plan or null. */
export async function planFromText(title, text) {
  if (!aiReady()) return null;
  try {
    const r = await AI.sample.json(`حوّل وصف المسقط المعماري التالي إلى هندسة دقيقة بالمتر.
الإحداثيات: نقطة الأصل أعلى يسار المبنى، x لليمين و y للأسفل. كل غرفة مستطيل لا يتداخل مع غيره، والغرف معاً تملأ المبنى تقريباً.
الأبواب والنوافذ على حدود الغرف: x,y بداية الفتحة، len طولها، dir "h" إذا كانت على جدار أفقي أو "v" على جدار عمودي.

العنوان: ${title}
الوصف:
${clip(text, 6000)}

أعد JSON فقط بهذا الشكل:
{"title":"...","width":14,"depth":10,"rooms":[{"name":"المجلس","x":0,"y":0,"w":6,"h":5}],"doors":[{"x":6,"y":2,"len":0.9,"dir":"v"}],"windows":[{"x":1.5,"y":0,"len":1.6,"dir":"h"}]}`, { modelTier: 'default' });
    return cleanPlan(r);
  } catch { return null; }
}
export function cleanPlan(p) {
  if (!p || !Array.isArray(p.rooms)) return null;
  const W = num(p.width, 3, 80, 12), D = num(p.depth, 3, 80, 10);
  const rooms = p.rooms.slice(0, 30).map(r => ({ name: String(r?.name || '').slice(0, 30), x: num(r?.x, 0, W), y: num(r?.y, 0, D), w: num(r?.w, 0.5, W), h: num(r?.h, 0.5, D) }))
    .filter(r => r.name).map(r => ({ ...r, w: Math.min(r.w, W - r.x), h: Math.min(r.h, D - r.y) })).filter(r => r.w > 0.3 && r.h > 0.3);
  if (!rooms.length) return null;
  const open = a => (Array.isArray(a) ? a : []).slice(0, 40).map(o => ({ x: num(o?.x, 0, W), y: num(o?.y, 0, D), len: num(o?.len, 0.5, 6, 0.9), dir: o?.dir === 'v' ? 'v' : 'h' }));
  return { title: String(p.title || '').slice(0, 60), width: W, depth: D, rooms, doors: open(p.doors), windows: open(p.windows) };
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f1 = n => (Math.round(n * 10) / 10).toLocaleString('en');
/** A plan as an SVG drawing (white lines on the dark studio background, or black on white for print). */
export function planSVG(p, { print = false, by = '' } = {}) {
  const k = 40, pad = 70, Wpx = p.width * k + pad * 2, Hpx = p.depth * k + pad * 2 + 30;
  const fg = print ? '#111' : '#f8fafc', dim = print ? '#555' : '#94a3b8', bg = print ? '#fff' : '#0b1020', accent = print ? '#b91c1c' : '#f472b6';
  const X = v => pad + v * k, Y = v => pad + v * k;
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Wpx} ${Hpx}" width="${Wpx}" height="${Hpx}" font-family="Tahoma, Arial, sans-serif">`,
    `<rect width="100%" height="100%" fill="${bg}"/>`];
  // rooms (inner walls), then the outer wall on top
  p.rooms.forEach(r => {
    out.push(`<rect x="${X(r.x)}" y="${Y(r.y)}" width="${r.w * k}" height="${r.h * k}" fill="none" stroke="${fg}" stroke-width="3"/>`);
    const cx = X(r.x + r.w / 2), cy = Y(r.y + r.h / 2);
    out.push(`<text x="${cx}" y="${cy - 4}" fill="${fg}" font-size="${Math.min(15, r.w * 5 + 6)}" text-anchor="middle" direction="rtl">${esc(r.name)}</text>`);
    out.push(`<text x="${cx}" y="${cy + 14}" fill="${dim}" font-size="11" text-anchor="middle">${f1(r.w)} × ${f1(r.h)} m · ${f1(r.w * r.h)} m²</text>`);
  });
  out.push(`<rect x="${X(0)}" y="${Y(0)}" width="${p.width * k}" height="${p.depth * k}" fill="none" stroke="${fg}" stroke-width="9"/>`);
  // windows: a gap with a thin double line
  p.windows.forEach(w => {
    const [x1, y1, x2, y2] = w.dir === 'h' ? [X(w.x), Y(w.y), X(w.x + w.len), Y(w.y)] : [X(w.x), Y(w.y), X(w.x), Y(w.y + w.len)];
    out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${bg}" stroke-width="10"/>`);
    const o = 3, [dx, dy] = w.dir === 'h' ? [0, o] : [o, 0];
    out.push(`<line x1="${x1 - dx}" y1="${y1 - dy}" x2="${x2 - dx}" y2="${y2 - dy}" stroke="${accent}" stroke-width="1.6"/><line x1="${x1 + dx}" y1="${y1 + dy}" x2="${x2 + dx}" y2="${y2 + dy}" stroke="${accent}" stroke-width="1.6"/>`);
  });
  // doors: a gap and the swing arc
  p.doors.forEach(d => {
    const L = d.len * k;
    if (d.dir === 'h') {
      const x = X(d.x), y = Y(d.y);
      out.push(`<line x1="${x}" y1="${y}" x2="${x + L}" y2="${y}" stroke="${bg}" stroke-width="10"/>`);
      out.push(`<path d="M${x} ${y} L${x} ${y + L} A${L} ${L} 0 0 0 ${x + L} ${y}" fill="none" stroke="${dim}" stroke-width="1.4"/>`);
    } else {
      const x = X(d.x), y = Y(d.y);
      out.push(`<line x1="${x}" y1="${y}" x2="${x}" y2="${y + L}" stroke="${bg}" stroke-width="10"/>`);
      out.push(`<path d="M${x} ${y} L${x + L} ${y} A${L} ${L} 0 0 1 ${x} ${y + L}" fill="none" stroke="${dim}" stroke-width="1.4"/>`);
    }
  });
  // overall dimensions
  const ty = Y(0) - 28, lx = X(0) - 28;
  out.push(`<line x1="${X(0)}" y1="${ty}" x2="${X(p.width)}" y2="${ty}" stroke="${dim}"/><line x1="${X(0)}" y1="${ty - 6}" x2="${X(0)}" y2="${ty + 6}" stroke="${dim}"/><line x1="${X(p.width)}" y1="${ty - 6}" x2="${X(p.width)}" y2="${ty + 6}" stroke="${dim}"/>`);
  out.push(`<text x="${X(p.width / 2)}" y="${ty - 8}" fill="${dim}" font-size="12" text-anchor="middle">${f1(p.width)} m</text>`);
  out.push(`<line x1="${lx}" y1="${Y(0)}" x2="${lx}" y2="${Y(p.depth)}" stroke="${dim}"/><line x1="${lx - 6}" y1="${Y(0)}" x2="${lx + 6}" y2="${Y(0)}" stroke="${dim}"/><line x1="${lx - 6}" y1="${Y(p.depth)}" x2="${lx + 6}" y2="${Y(p.depth)}" stroke="${dim}"/>`);
  out.push(`<text x="${lx - 8}" y="${Y(p.depth / 2)}" fill="${dim}" font-size="12" text-anchor="middle" transform="rotate(-90 ${lx - 8} ${Y(p.depth / 2)})">${f1(p.depth)} m</text>`);
  out.push(`<text x="${X(p.width)}" y="${Hpx - 14}" fill="${dim}" font-size="12" text-anchor="end" direction="rtl">${esc(p.title || '')}${by ? ' · رسم ' + esc(by) : ''} · المساحة ${f1(p.width * p.depth)} م²</text>`);
  out.push('</svg>');
  return out.join('');
}
/** DXF (R12, metres) with layers for walls, doors, windows and text; Arabic text as \U+ escapes. */
export function planDXF(p) {
  const L = [];
  const t = s => String(s).replace(/[^\x20-\x7e]/g, c => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
  const line = (layer, x1, y1, x2, y2) => L.push('0', 'LINE', '8', layer, '10', x1, '20', -y1, '30', 0, '11', x2, '21', -y2, '31', 0);
  const text = (layer, x, y, h, s) => L.push('0', 'TEXT', '8', layer, '10', x, '20', -y, '30', 0, '40', h, '1', t(s));
  const rect = (layer, x, y, w, h) => { line(layer, x, y, x + w, y); line(layer, x + w, y, x + w, y + h); line(layer, x + w, y + h, x, y + h); line(layer, x, y + h, x, y); };
  rect('WALLS-OUTER', 0, 0, p.width, p.depth);
  p.rooms.forEach(r => { rect('WALLS', r.x, r.y, r.w, r.h); text('TEXT', r.x + 0.2, r.y + r.h / 2, 0.25, `${r.name} ${f1(r.w)}x${f1(r.h)}`); });
  p.doors.forEach(d => (d.dir === 'h' ? line('DOORS', d.x, d.y, d.x + d.len, d.y) : line('DOORS', d.x, d.y, d.x, d.y + d.len)));
  p.windows.forEach(w => (w.dir === 'h' ? line('WINDOWS', w.x, w.y, w.x + w.len, w.y) : line('WINDOWS', w.x, w.y, w.x, w.y + w.len)));
  return ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '6', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', ...L, '0', 'ENDSEC', '0', 'EOF'].join('\n');
}

/* ------------------------------------------------------------------ briefs */
export function briefHTML(file) {
  const out = []; let inList = false;
  String(file.content).split('\n').map(l => l.trim()).filter(Boolean).slice(1).forEach(l => {
    const item = /^(\d+[.)]|[-•])\s+/.test(l);
    if (item && !inList) { out.push('<ul>'); inList = true; }
    if (!item && inList) { out.push('</ul>'); inList = false; }
    if (item) out.push(`<li>${esc(l.replace(/^(\d+[.)]|[-•])\s+/, ''))}</li>`);
    else if (l.length < 40 && !/[.،:]$/.test(l)) out.push(`<h2>${esc(l)}</h2>`);
    else out.push(`<p>${esc(l)}</p>`);
  });
  if (inList) out.push('</ul>');
  const body = out.join('\n');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(file.title)}</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;background:#0b1020;color:#e9edff;font:16px/1.8 Tahoma,Arial,sans-serif}main{max-width:820px;margin:0 auto;padding:48px 24px}
h1{font-size:30px;margin:0 0 4px;color:#fff}.by{color:#f472b6;margin:0 0 32px}h2{font-size:19px;color:#7dd3fc;margin:28px 0 8px;border-bottom:1px solid #263056;padding-bottom:6px}
ul{padding-inline-start:22px}li{margin:4px 0}@media print{body{background:#fff;color:#111}h1{color:#111}h2{color:#1e3a8a}}</style></head>
<body><main><h1>${esc(file.title)}</h1><p class="by">${esc(file.agentName || '')} · ${new Date(file.at).toLocaleDateString('ar')}</p>
${body}</main></body></html>`;
}

/* ------------------------------------------------------------------ previews and downloads in the file viewer */
let downloads = null;
if (window.claude?.use) window.claude.use('downloads').then(d => { downloads = d; }).catch(() => {});
async function save(name, data, type) {
  const safe = name.replace(/[\\/:*?"<>|]/g, '').slice(0, 60);
  if (downloads) { try { await downloads.save({ filename: safe, data }); return; } catch { /* fall back */ } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = safe; a.click();
}
filePreviews.plan = file => {
  const box = el('div', 'plan-view');
  if (!file.plan) { box.append(el('p', 'muted', 'لم يُرسم المخطط (يحتاج Claude). الوصف المكتوب أدناه.')); return box; }
  const img = new Image(); img.alt = 'مخطط ' + file.title; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(planSVG(file.plan, { by: file.agentName }));
  box.append(img);
  return box;
};
filePreviews.brief = file => {
  const f = document.createElement('iframe'); f.className = 'brief-view'; f.title = file.title; f.sandbox = ''; f.srcdoc = briefHTML(file);
  return f;
};
fileActions.push(file => {
  if (file.kind === 'plan' && file.plan) return [
    button('btn', 'تنزيل SVG', () => save(file.title + '.svg', planSVG(file.plan, { print: true, by: file.agentName }), 'image/svg+xml')),
    button('btn', 'تنزيل DXF', () => save(file.title + '.dxf', planDXF(file.plan), 'application/dxf')),
  ];
  if (file.kind === 'brief') return [button('btn', 'تنزيل الصفحة HTML', () => save(file.title + '.html', briefHTML(file), 'text/html'))];
  return [];
});

/* ------------------------------------------------------------------ the deliverables gallery */
export function openDeliverables(filter = '') {
  const frag = document.createDocumentFragment();
  const chips = el('div', 'chips dfilter'); chips.style.padding = '0';
  const grid = el('div', 'dgallery');
  const draw = () => {
    chips.replaceChildren(); grid.replaceChildren();
    [['', 'الكل'], ...Object.entries(KIND_LABEL)].forEach(([k, l]) => { const n = k ? S.files.filter(f => (f.kind || 'text') === k).length : S.files.length; if (k && !n) return; const b = button('', `${l} ${n}`, () => { filter = k; draw(); }); b.setAttribute('aria-pressed', String(filter === k)); chips.append(b); });
    const list = S.files.filter(f => !filter || (f.kind || 'text') === filter).slice(0, 60);
    if (!list.length) grid.append(el('p', 'empty', 'لا تسليمات بعد. أسند مهمة لفريق الاستوديو من لوحة المهام.'));
    list.forEach(f => {
      const c = button('dcard-item', null, () => openFile(f)); c.setAttribute('aria-label', f.title);
      const th = el('div', 'thumb'); th.dataset.kind = f.kind || 'text';
      if (f.kind === 'plan' && f.plan) { const im = new Image(); im.alt = ''; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(planSVG(f.plan)); th.append(im); }
      else if (f.media?.url && f.kind === 'render') { const im = new Image(); im.alt = ''; im.loading = 'lazy'; im.src = f.media.url; th.append(im); }
      else if (f.media?.url && f.kind === 'video') { const v = document.createElement('video'); v.src = f.media.url; v.muted = true; v.preload = 'metadata'; th.append(v); }
      else th.append(el('span', '', KIND_LABEL[f.kind || 'text']));
      c.append(th, el('b', '', clip(f.title, 40)), el('small', 'muted', `${f.agentName || ''} · ${new Date(f.at).toLocaleDateString('ar')}`));
      grid.append(c);
    });
  };
  draw();
  frag.append(chips, grid);
  openModal('التسليمات', frag);
}
export function initDeliverables() {
  const b = $('deliveries-btn'); if (b) b.onclick = () => openDeliverables();
  on('files-changed', () => {});
}
