// Agent store: ready-made agents (writer, marketer, accountant, designer, support...) installed with one click.
import { el, button } from './util.js';
import { S } from './state.js';
import { openModal } from './modal.js';
import { installAgent, hasRoom } from './newagent.js';
import { floorById, expandFloor } from './floors.js';
import { addFloor } from './floorsui.js';
import { canAddAgent, openPlans } from './plans.js';

export const TEMPLATES = [
  { id: 'writer', name: 'لين', role: 'كاتبة محتوى', gender: 'f', color: '#f472b6', voice: 'glassy', personality: 'مبدع ويقترح أفكاراً جريئة', shape: { head: 'round', antenna: 'ball', acc: 'headphones' },
    desc: 'تكتب المقالات والمنشورات ونصوص الإعلانات بأسلوب جذاب وواضح.', tasks: ['أكتب مقالاً', 'أصيغ منشورات الأسبوع', 'أراجع النبرة'], questions: ['اكتبي منشوراً لإنستغرام', 'اقترحي 5 عناوين لمقال'] },
  { id: 'marketer', name: 'ماجد', role: 'مسوّق رقمي', gender: 'm', color: '#fb923c', voice: 'buttery', personality: 'ودود ومتعاون', shape: { head: 'box', antenna: 'double', acc: 'cap' },
    desc: 'يخطط للحملات ويختار القنوات والميزانيات ويقيس النتائج.', tasks: ['أخطط حملة', 'أحلل الإعلانات', 'أوزّع الميزانية'], questions: ['خطة حملة بـ250 دينار', 'أي قناة أفضل لمنتجنا؟'] },
  { id: 'accountant', name: 'سالم', role: 'محاسب', gender: 'm', color: '#a3e635', voice: 'rounded', personality: 'دقيق ويحب التفاصيل', shape: { head: 'tall', antenna: 'none', acc: 'none' },
    desc: 'يعد الميزانيات والتقارير المالية ويحسب الربحية والتدفق النقدي.', tasks: ['أراجع القيود', 'أعد الميزانية', 'أحسب الربحية'], questions: ['ميزانية تقديرية لربع سنة', 'كيف نخفض المصاريف؟'] },
  { id: 'designer', name: 'ريم', role: 'مصممة واجهات', gender: 'f', color: '#c084fc', voice: 'airy', personality: 'مبدع ويقترح أفكاراً جريئة', shape: { head: 'round', antenna: 'double', acc: 'none' },
    desc: 'تصمم الشاشات وتجربة المستخدم وتكتب مواصفات التصميم للمطورين.', tasks: ['أرسم الشاشات', 'أختبر التجربة', 'أكتب المواصفات'], questions: ['صممي صفحة هبوط', 'راجعي تجربة التسجيل'] },
  { id: 'support', name: 'هادي', role: 'دعم فني', gender: 'm', color: '#22d3ee', voice: 'buttery', personality: 'هادئ ومختصر', shape: { head: 'box', antenna: 'ball', acc: 'headphones' },
    desc: 'يرد على العملاء ويحل المشكلات التقنية ويكتب مقالات المساعدة.', tasks: ['أرد على التذاكر', 'أكتب حلاً', 'أحدّث الأسئلة الشائعة'], questions: ['رد على عميل غاضب', 'اكتب مقال مساعدة'] },
  { id: 'sales', name: 'نور', role: 'مندوبة مبيعات', gender: 'f', color: '#facc15', voice: 'airy', personality: 'ودود ومتعاون', shape: { head: 'box', antenna: 'ball', acc: 'headphones' },
    desc: 'تتابع العملاء المحتملين وتكتب العروض وتجهز المكالمات.', tasks: ['أتابع العملاء', 'أكتب عرض سعر', 'أجهز مكالمة'], questions: ['اكتبي عرض سعر', 'رسالة متابعة لعميل'] },
  { id: 'developer', name: 'زياد', role: 'مطوّر برمجيات', gender: 'm', color: '#60a5fa', voice: 'rounded', personality: 'دقيق ويحب التفاصيل', shape: { head: 'tall', antenna: 'double', acc: 'headphones' },
    desc: 'يكتب الكود ويقترح الحلول التقنية ويشرحها بوضوح.', tasks: ['أكتب الكود', 'أصلح خطأ', 'أراجع الأداء'], questions: ['اكتب دالة تحقق', 'اشرح هذا الخطأ'] },
  { id: 'pm', name: 'دانة', role: 'مديرة مشاريع', gender: 'f', color: '#94a3b8', voice: 'glassy', personality: 'رسمي ومنظم', shape: { head: 'tall', antenna: 'ball', acc: 'none' },
    desc: 'تخطط المشاريع وتحدد المراحل والمخاطر وتتابع المواعيد.', tasks: ['أخطط المراحل', 'أتابع المواعيد', 'أكتب تقرير الحالة'], questions: ['خطة مشروع لشهرين', 'ما أكبر المخاطر؟'] },
];

// A design & architecture studio: people (not robots) with halos, each with a real deliverable type.
export const STUDIO = [
  { id: 'st_cad', name: 'ريما', role: 'مخططات CAD وثري دي', gender: 'f', color: '#e11d48', voice: 'glassy', personality: 'دقيق ويحب التفاصيل', deliver: 'plan',
    shape: { body: 'human', hair: 'hijab', skin: 'medium', acc: 'glasses' },
    desc: 'ترسم المخططات المعمارية (مساقط أفقية بالأبعاد) وتسلّمها كملف رسم SVG وDXF يفتح في أوتوكاد.', tasks: ['أرسم المسقط', 'أضبط الأبعاد', 'أجهز ملف DXF'], questions: ['ارسمي مسقط فيلا دورين', 'مخطط شقة 3 غرف'] },
  { id: 'st_viz', name: 'جود', role: 'تصوّر ورندر', gender: 'f', color: '#a855f7', voice: 'airy', personality: 'مبدع ويقترح أفكاراً جريئة', deliver: 'render',
    shape: { body: 'human', hair: 'long', skin: 'light', acc: 'none' },
    desc: 'تحوّل الفكرة إلى صور رندر واقعية للواجهات والداخل، وتكتب وصف المشهد والإضاءة والمواد.', tasks: ['أجهز مشهد الرندر', 'أختار المواد', 'أضبط الإضاءة'], questions: ['رندر واجهة فيلا مودرن', 'صالة بإضاءة مسائية'] },
  { id: 'st_anim', name: 'فهد', role: 'مخرج أنيميشن وفيديو', gender: 'm', color: '#0ea5e9', voice: 'rounded', personality: 'مرح وخفيف الظل', deliver: 'video',
    shape: { body: 'human', hair: 'ghutra', skin: 'tan', acc: 'headphones' },
    desc: 'يكتب سيناريو الفيديو واللقطات ويخرج مقاطع قصيرة للمشاريع والريلز.', tasks: ['أكتب السيناريو', 'أقسم اللقطات', 'أجهز الريل'], questions: ['ريل 15 ثانية لمشروع فيلا', 'جولة فيديو داخل الشقة'] },
  { id: 'st_int', name: 'يوسف', role: 'مصمم داخلي', gender: 'm', color: '#f59e0b', voice: 'buttery', personality: 'هادئ ومختصر', deliver: 'text',
    shape: { body: 'human', hair: 'short', skin: 'medium', acc: 'glasses' },
    desc: 'يقترح توزيع الأثاث والألوان والمواد ولوحات الإلهام، ويكتب جداول التشطيبات.', tasks: ['أوزع الأثاث', 'أختار الخامات', 'أكتب جدول التشطيب'], questions: ['تصميم مجلس عربي حديث', 'ألوان لغرفة نوم هادئة'] },
  { id: 'st_pm', name: 'منيرة', role: 'مديرة المشاريع والعروض', gender: 'f', color: '#10b981', voice: 'glassy', personality: 'رسمي ومنظم', deliver: 'brief',
    shape: { body: 'human', hair: 'bun', skin: 'light', acc: 'none' },
    desc: 'تكتب الـBrief والعروض للعملاء وتتابع المراحل والمواعيد وتجمع التسليمات.', tasks: ['أكتب الـBrief', 'أجهز العرض', 'أتابع المراحل'], questions: ['Brief لمشروع فيلا', 'عرض سعر تصميم داخلي'] },
];
/** Install one template on `floor` (or the best floor). Returns the agent, or a reason string. */
export function installTemplate(tp, floor = null) {
  if (!canAddAgent()) return 'plan';
  floor = floor || [floorById(S.viewFloor), ...S.floors].find(f => f && hasRoom(f));
  if (!floor) return 'full';
  if (!hasRoom(floor) && floor.size !== 20) expandFloor(floor);
  const a = { key: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: tp.name, role: tp.role, desc: tp.desc, gender: tp.gender, color: tp.color, voice: tp.voice,
    personality: tp.personality, shape: tp.shape, tasks: tp.tasks, chips: Object.fromEntries(tp.questions.map(q => [q, ''])),
    intro: `${tp.name}، ${tp.role}. ${tp.desc}`, working: true, custom: true, history: [], template: tp.id, deliver: tp.deliver || 'text' };
  return installAgent(a, floor) || 'full';
}
/** The whole studio team on its own floor. */
export function installStudio() {
  let floor = S.floors.find(f => f.dept === 'studio');
  if (!floor) { floor = addFloor({ name: 'الاستوديو', dept: 'studio', color: '#e11d48' }); expandFloor(floor, false); }
  const have = new Set(S.agents.map(o => o.a.template));
  const out = [];
  for (const tp of STUDIO) { if (have.has(tp.id)) continue; const r = installTemplate(tp, floor); out.push(r); if (r === 'plan') break; }
  return out;
}
export function openStore() {
  const frag = document.createDocumentFragment();
  frag.append(el('p', 'lead', 'وكلاء جاهزون بشخصياتهم وأصواتهم وأشكالهم. اضغط «ركّب» فينضم الوكيل فوراً إلى الطابق الحالي بمكتب جديد.'));
  const studio = el('section', 'studio-pack');
  studio.append(el('b', '', 'فريق استوديو التصميم والعمارة'), el('p', 'muted', 'خمسة مصممين بشخصيات بشرية في طابق خاص: مخططات CAD، رندر، فيديو، تصميم داخلي، وBriefs للعملاء.'));
  const sRow = el('div', 'row'); STUDIO.forEach(tp => { const s = el('span', 'chip-dot', `${tp.name} · ${tp.role}`); s.style.setProperty('--c', tp.color); sRow.append(s); });
  const sBtn = button('btn gold', 'ركّب فريق الاستوديو', () => {
    const r = installStudio();
    if (r.includes('plan')) { close(); openPlans('وصلت إلى حد الوكلاء في خطتك. اختر خطة أكبر لإكمال فريق الاستوديو.'); return; }
    sBtn.disabled = true; sBtn.textContent = r.length ? 'انضم الفريق إلى طابق «الاستوديو»' : 'الفريق موجود في المكتب';
  });
  studio.append(sRow, sBtn); frag.append(studio);
  const grid = el('div', 'store');
  TEMPLATES.forEach(tp => {
    const c = el('div', 'tpl'); c.style.setProperty('--c', tp.color);
    const ava = el('span', 'ava'); ava.append(el('i'));
    const head = el('div', 'row'); head.style.alignItems = 'center'; head.append(ava, el('b', '', `${tp.name} · ${tp.role}`));
    c.append(head, el('p', '', tp.desc), el('small', 'muted', tp.personality));
    const b = button('btn primary', 'ركّب', () => {
      if (!canAddAgent()) { close(); openPlans('وصلت إلى حد الوكلاء في خطتك. اختر خطة أكبر لإضافة المزيد.'); return; }
      // the floor you are looking at first, then any other floor with space
      let floor = [floorById(S.viewFloor), ...S.floors].find(f => f && hasRoom(f));
      if (!floor) {
        // first grow a floor that can still grow, then add a new floor
        const small = [floorById(S.viewFloor), ...S.floors].find(f => f && f.size !== 20);
        if (!b.dataset.grow) { b.dataset.grow = '1'; b.textContent = small ? `«${small.name}» ممتلئ: اضغط لتوسعته وتركيب الوكيل` : 'كل الطوابق ممتلئة: اضغط لإضافة طابق وتركيبه'; return; }
        if (small) { expandFloor(small); if (hasRoom(small)) floor = small; }
        if (!floor) floor = addFloor({ name: `فريق ${S.floors.length + 1}`, color: tp.color });
      }
      const a = { key: 'c' + Date.now().toString(36), name: tp.name, role: tp.role, desc: tp.desc, gender: tp.gender, color: tp.color, voice: tp.voice,
        personality: tp.personality, shape: tp.shape, tasks: tp.tasks, chips: Object.fromEntries(tp.questions.map(q => [q, ''])),
        intro: `${tp.name}، ${tp.role}. ${tp.desc}`, working: true, custom: true, history: [], template: tp.id };
      installAgent(a, floor);
      b.disabled = true; b.textContent = 'انضم إلى الفريق';
    });
    c.append(b); grid.append(c);
  });
  frag.append(grid);
  const close = openModal('متجر الوكلاء', frag);
}
