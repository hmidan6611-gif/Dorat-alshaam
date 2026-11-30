// «ليو» outside claude.ai (GitHub Pages): provides the same window.claude.use(...) the app uses inside Claude,
// backed by the existing Supabase project and its `office-api` function (Claude, Composio, ElevenLabs keys live there).
// Inside claude.ai this file does nothing. It is a classic script so window.claude exists before the app's script runs.
(function () {
  'use strict';
  var C = {
    supabaseUrl: 'https://kurlpqljtslbuqlqymoi.supabase.co',
    publishableKey: 'sb_publishable_AAVetEqcMYc70mYZATnyzQ_HT5c_eXM',
    fn: 'https://kurlpqljtslbuqlqymoi.supabase.co/functions/v1/office-api',
  };
  // the phone apps (Capacitor, Android and iPhone) run this same page from inside the app
  var NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  var PLUG = function (n) { return NATIVE && window.Capacitor.Plugins ? window.Capacitor.Plugins[n] : null; };
  // email links (sign-up, password reset) must open the website, not the app's internal address
  var SITE = 'https://hmidan6611-gif.github.io/Dorat-alshaam/leo/';
  var onOwnSite = NATIVE || /\.github\.io$/i.test(location.hostname) || new URLSearchParams(location.search).has('standalone');
  if (!onOwnSite || window.claude) return;

  window.LEO_STANDALONE = true;
  window.LEO_NATIVE = NATIVE;
  var EN = function () { return document.documentElement.lang === 'en'; };
  var L = function (a, e) { return EN() ? e : a; };
  var resolveReady, caps = {};
  var ready = new Promise(function (r) { resolveReady = r; });
  window.claude = { use: async function (name) { await ready; return caps[name] || null; } };
  boot().then(function (c) { Object.assign(caps, c); resolveReady(); })
    .catch(function (err) { console.error(err); notice(L('تعذّر الاتصال بالخادم. تحقق من الإنترنت ثم حدّث الصفحة.', 'Could not reach the server. Check your connection and reload the page.')); resolveReady(); });

  async function boot() {
    var mod = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm');
    var sb = mod.createClient(C.supabaseUrl, C.publishableKey, { auth: { persistSession: true, autoRefreshToken: true } });
    var session = (await sb.auth.getSession()).data.session;
    if (!session) session = await loginScreen(sb);
    sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_OUT') location.reload(); });
    var user = session.user;
    window.LEO_ACCOUNT = { email: user.email || '', signOut: function () { return sb.auth.signOut(); } };
    var fn = makeFn(sb);
    var status = {};
    try { var r = await fn('status'); status = r.ok ? await r.json() : {}; } catch (e) { status = {}; }
    if (status.permitted === false) notice(L('حسابك غير مسموح له باستخدام الذكاء والخدمات. اطلب إضافة بريدك إلى ALLOWED_EMAILS.', 'Your account is not allowed to use AI and services. Ask for your email to be added to ALLOWED_EMAILS.'));
    window.LEO_REMIND = makeReminders(sb, fn, user.id);
    window.LEO_FAMILY = makeFamily(sb, user.id);
    window.LEO_DOCS = makeDocs(sb, user.id);
    if (status.wa) window.LEO_WA = {
      call: async function (route, body) { var r = await fn(route, body || {}); if (!r.ok) throw await errOf(r); return r.json(); },
      status: function () { return this.call('wa_status'); },
      link: function (phone) { return this.call('wa_link', { phone: phone }); },
      unlink: function () { return this.call('wa_unlink'); },
      remind: function (on) { return this.call('wa_remind', { on: !!on }); },
    };
    if (status.web) window.LEO_WEB = async function (q) { var r = await fn('web', { q: q, lang: EN() ? 'en' : 'ar' }); if (!r.ok) throw await errOf(r); return r.json(); };
    if (status.call) window.LEO_AICALL = {
      start: async function (b) { var r = await fn('ai_call', b); if (!r.ok) throw await errOf(r); return r.json(); },
      status: async function (id) { var r = await fn('ai_call_status', { id: id }); if (!r.ok) throw await errOf(r); return r.json(); },
    };
    window.LEO_CONNECT = async function (toolkit) {
      var r = await fn('composio', { action: 'connect', toolkit: toolkit });
      if (!r.ok) throw await errOf(r);
      var j = await r.json(); return j.redirect_url;
    };
    return {
      db: makeDb(sb, user.id),
      user: { id: async function () { return user.id; }, me: async function () { return { id: user.id, name: (user.email || '').split('@')[0] }; }, isOwner: async function () { return true; }, canEdit: async function () { return true; }, can: async function () { return true; }, profiles: async function (ids) { return Object.fromEntries(ids.map(function (i) { return [i, { id: i, name: '' }]; })); } },
      sample: status.ai ? makeSample(fn) : null,
      mcp: status.composio ? makeMcp(fn) : null,
      tts: withFallback(status.tts ? makeTts(fn) : null, makeDeviceTts()),
      dictation: makeDictation(),
    };
  }

  function makeFn(sb) {
    return async function (route, body, signal) {
      var s = (await sb.auth.getSession()).data.session;
      return fetch(C.fn, { method: 'POST', signal: signal, headers: { 'content-type': 'application/json', apikey: C.publishableKey, authorization: 'Bearer ' + ((s && s.access_token) || '') }, body: JSON.stringify(Object.assign({ route: route }, body || {})) });
    };
  }
  async function errOf(r, fallback) {
    var e = {}; try { e = await r.json(); } catch (x) { /* not json */ }
    return { code: e.code || (r.status === 429 ? 'rate_limited' : fallback || 'unavailable'), message: e.message || ('HTTP ' + r.status) };
  }

  /* ---------------- database: the app's paths live under data/users/<uid>/ (row-level security) */
  function makeDb(sb, uid) {
    var base = 'data/users/' + uid + '/';
    var fail = function (e) { throw { code: 'unavailable', message: (e && e.message) || 'db error' }; };
    var split = function (p) { var i = p.lastIndexOf('/'); return [base + p.slice(0, i), p.slice(i + 1)]; };
    var meta = { fromCache: false, hasPendingWrites: false };
    function docRef(path) {
      var s = split(path), col = s[0], id = s[1];
      return {
        id: id, path: path,
        get: async function () { var q = await sb.from('docs').select('data').eq('col', col).eq('id', id).maybeSingle(); if (q.error) fail(q.error); return { id: id, exists: !!q.data, data: function () { return q.data ? q.data.data : undefined; }, metadata: meta }; },
        set: async function (data) { var q = await sb.from('docs').upsert({ col: col, id: id, owner: uid, data: data, updated_at: new Date().toISOString() }); if (q.error) fail(q.error); },
        update: async function (patch) { var cur = (await this.get()).data() || {}; return this.set(Object.assign({}, cur, patch)); },
        delete: async function () { var q = await sb.from('docs').delete().eq('col', col).eq('id', id); if (q.error) fail(q.error); },
      };
    }
    function query(colPath, order, lim) {
      var col = base + colPath;
      return {
        path: colPath,
        doc: function (id) { return docRef(colPath + '/' + id); },
        orderBy: function (f, dir) { return query(colPath, { f: f, dir: dir || 'asc' }, lim); },
        limit: function (n) { return query(colPath, order, n); },
        get: async function () {
          var q = await sb.from('docs').select('id,data').eq('col', col).limit(1000);
          if (q.error) fail(q.error);
          var rows = q.data.map(function (r) { return { id: r.id, exists: true, data: function () { return r.data; }, metadata: meta }; });
          if (order) rows.sort(function (a, b) { var x = a.data()[order.f], y = b.data()[order.f]; var c = x < y ? -1 : x > y ? 1 : 0; return order.dir === 'desc' ? -c : c; });
          if (lim) rows = rows.slice(0, lim);
          return { docs: rows, size: rows.length, empty: !rows.length, metadata: meta, docChanges: function () { return []; } };
        },
        onSnapshot: function (next, onErr) {
          var stop = false, self = this;
          var tick = async function () { if (stop) return; try { next(await self.get()); } catch (e) { if (onErr) onErr(e); } if (!stop) setTimeout(tick, 30000); };
          tick();
          return function () { stop = true; };
        },
      };
    }
    return { doc: docRef, collection: function (p) { return query(p); } };
  }

  /* ---------------- Claude through office-api (streams NDJSON; runs the page's tools between rounds) */
  function makeSample(fn) {
    var dec = new TextDecoder();
    async function sample(input, opts) {
      opts = opts || {};
      var messages = typeof input === 'string' ? [{ role: 'user', content: input }] : input.map(function (m) { return { role: m.role, content: m.content }; });
      // images (receipts): base64 image blocks in front of the last user message
      if (Array.isArray(opts.images) && opts.images.length) {
        var blocks = await Promise.all(opts.images.slice(0, 4).map(async function (b) {
          var buf = new Uint8Array(await b.arrayBuffer()), bin = '';
          for (var k = 0; k < buf.length; k += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(k, k + 0x8000));
          return { type: 'image', source: { type: 'base64', media_type: b.type || 'image/jpeg', data: btoa(bin) } };
        }));
        var last = messages[messages.length - 1];
        last.content = blocks.concat(typeof last.content === 'string' ? [{ type: 'text', text: last.content }] : last.content);
      }
      var tools = Array.isArray(opts.tools) ? opts.tools : [];
      var defs = tools.map(function (t) { return { name: t.name, description: t.description, input_schema: t.inputSchema || { type: 'object', properties: {} } }; });
      var all = '';
      for (var round = 0; round < 10; round++) {
        var r;
        try { r = await fn('sample', { messages: messages, tools: defs, tier: opts.modelTier || 'default' }, opts.signal); }
        catch (e) { throw { code: e && e.name === 'AbortError' ? 'cancelled' : 'unavailable', message: String((e && e.message) || e), text: all || undefined }; }
        if (!r.ok) { var er = await errOf(r); er.text = all || undefined; throw er; }
        var prefix = all ? all + '\n\n' : '', buf = '', roundText = '', fin = null, reader = r.body.getReader();
        for (;;) {
          var chunk = await reader.read(); if (chunk.done) break;
          buf += dec.decode(chunk.value, { stream: true });
          var i;
          while ((i = buf.indexOf('\n')) >= 0) {
            var line = buf.slice(0, i); buf = buf.slice(i + 1); if (!line.trim()) continue;
            var o = JSON.parse(line);
            if (typeof o.t === 'string') { roundText += o.t; if (opts.onText) opts.onText({ text: prefix + roundText, delta: o.t }); }
            else if (o.final) fin = o.final;
            else if (o.error) throw Object.assign({}, o.error, { text: (prefix + roundText) || undefined });
          }
        }
        if (!fin) throw { code: 'unavailable', message: 'انقطع الرد.', text: (prefix + roundText) || undefined };
        if (roundText) all = prefix + roundText;
        if (fin.stop_reason !== 'tool_use' || !tools.length) {
          if (!all.trim()) throw { code: 'empty_completion', message: 'empty' };
          return { text: all, truncated: fin.stop_reason === 'max_tokens' };
        }
        messages = messages.concat([{ role: 'assistant', content: fin.content }]);
        var uses = fin.content.filter(function (b) { return b.type === 'tool_use'; });
        var results = await Promise.all(uses.map(async function (u) {
          var t = tools.find(function (x) { return x.name === u.name; });
          try {
            if (!t) throw new Error('Unknown tool');
            var out = await t.execute(u.input || {});
            return { type: 'tool_result', tool_use_id: u.id, content: typeof out === 'string' ? out : JSON.stringify(out == null ? null : out) };
          } catch (e) { return { type: 'tool_result', tool_use_id: u.id, content: 'Error: ' + ((e && e.message) || String(e)), is_error: true }; }
        }));
        messages.push({ role: 'user', content: results });
      }
      throw { code: 'unavailable', message: 'too many tool rounds', text: all || undefined };
    }
    sample.json = async function (prompt, opts) {
      var res = await sample(typeof prompt === 'string' ? prompt + '\n\nأعد JSON فقط بلا أي نص قبله أو بعده.' : prompt, opts);
      var text = res.text, tryP = function (s) { try { return JSON.parse(s); } catch (e) { return undefined; } };
      var v = tryP(text.trim());
      if (v === undefined) { var m = text.match(/```(?:json)?\s*([\s\S]*?)```/); if (m) v = tryP(m[1]); }
      if (v === undefined) { var a = text.search(/[[{]/), b = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']')); if (a >= 0 && b > a) v = tryP(text.slice(a, b + 1)); }
      if (v === undefined) throw { code: 'invalid_json', message: 'invalid json', text: text };
      return v;
    };
    sample.limits = async function () { return { tools: { maxCount: 40 }, images: true }; };
    return sample;
  }

  /* ---------------- Gmail through Composio on the server (same call shapes as the Gmail connector) */
  function makeMcp(fn) {
    var threadOf = {};
    var call = async function (body) { var r = await fn('composio', body); if (!r.ok) throw await errOf(r, 'tool_error'); return r.json(); };
    var NAMES = { gmail: 'Gmail', googlecalendar: 'Google Calendar', slack: 'Slack' };
    var exec = async function (slug, args) {
      var toolkit = /^GOOGLECALENDAR_/.test(slug) ? 'googlecalendar' : /^SLACK_/.test(slug) ? 'slack' : 'gmail';
      var r, msg = '';
      try { r = await call({ action: 'execute', slug: slug, arguments: args }); if (r.successful) return r.data || {}; msg = String(r.error || 'failed'); }
      catch (e) { if (e && e.code !== 'tool_error') throw e; msg = String((e && e.message) || 'failed'); }
      if (/connect|auth|account|not found for user|no .*connection/i.test(msg)) {
        var url = ''; try { url = await window.LEO_CONNECT(toolkit); } catch (x) { /* no link */ }
        throw { code: 'server_not_connected', message: NAMES[toolkit] + L(' غير مربوط بعد.', ' is not connected yet.'), connectUrl: url };
      }
      throw { code: 'tool_error', message: msg };
    };
    var pick = function (o, keys) { for (var k = 0; k < keys.length; k++) { var v = keys[k].split('.').reduce(function (x, p) { return x == null ? x : x[p]; }, o); if (v) return v; } return ''; };
    var list = function (d) { return d.messages || (d.response_data && d.response_data.messages) || []; };
    return {
      listTools: async function () { return { servers: [{ server: 'Gmail', authStatus: 'unknown', tools: [] }, { server: 'Google Calendar', authStatus: 'unknown', tools: [] }] }; },
      callTool: async function (server, tool, input) {
        input = input || {};
        if (server === 'Slack' && tool === 'send_message') {
          var sm = await exec('SLACK_SEND_MESSAGE', { channel: String(input.channel || '').replace(/^#/, ''), markdown_text: String(input.text || '') });
          return { payload: { ok: true, ts: (sm.response_data && sm.response_data.ts) || sm.ts || '' } };
        }
        if (server === 'Google Calendar') {
          if (tool === 'list_events') {
            var ev = await exec('GOOGLECALENDAR_EVENTS_LIST_ALL_CALENDARS', { time_min: input.from, time_max: input.to, response_detail: 'minimal', single_events: true, max_results_per_calendar: input.max || 50 });
            var sv = ev.summary_view || (ev.response_data && ev.response_data.summary_view) || [];
            return { payload: { events: sv.map(function (e) { return { id: e.event_id, title: e.title, start: e.start, end: e.end, allDay: !!e.is_all_day, calendar: e.calendar, link: e.display_url }; }) } };
          }
          if (tool === 'create_event') {
            var a = { summary: input.title || 'موعد', start_datetime: input.start, timezone: input.timezone || 'Asia/Kuwait', send_updates: 'none', create_meeting_room: false };
            if (input.end) a.end_datetime = input.end; else a.event_duration_hour = 1;
            if (input.location) a.location = input.location;
            if (input.description) a.description = input.description;
            var ce = await exec('GOOGLECALENDAR_CREATE_EVENT', a);
            var rd = ce.response_data || ce;
            return { payload: { id: rd.id, link: rd.htmlLink || ce.display_url || '' } };
          }
          throw { code: 'not_in_manifest', message: tool };
        }
        if (server !== 'Gmail') throw { code: 'server_not_connected', message: server + ' غير متاح في النسخة المستقلة.' };
        if (tool === 'search_threads') {
          var d = await exec('GMAIL_FETCH_EMAILS', { query: input.query || 'in:inbox', max_results: input.pageSize || 15, verbose: false, include_payload: false });
          return { payload: { threads: list(d).map(function (m) {
            var tid = pick(m, ['threadId', 'thread_id']), mid = pick(m, ['messageId', 'id']);
            if (mid && tid) threadOf[mid] = tid;
            return { id: tid || mid, messages: [{ id: mid, threadId: tid, sender: pick(m, ['sender', 'from']), subject: pick(m, ['subject']), snippet: pick(m, ['preview.body', 'snippet']) }] };
          }) } };
        }
        if (tool === 'get_thread') {
          var t = await exec('GMAIL_FETCH_MESSAGE_BY_THREAD_ID', { thread_id: String(input.threadId || '') });
          return { payload: { messages: list(t).map(function (m) {
            var mid = pick(m, ['messageId', 'id']); if (mid) threadOf[mid] = String(input.threadId || '');
            return { id: mid, sender: pick(m, ['sender', 'from']), toRecipients: [pick(m, ['to'])].filter(Boolean), subject: pick(m, ['subject']), date: pick(m, ['messageTimestamp', 'date']), plaintextBody: pick(m, ['messageText', 'preview.body', 'snippet']) };
          }) } };
        }
        if (tool === 'create_draft') {
          var to = input.to || [];
          var args = { recipient_email: to[0] || '', extra_recipients: to.slice(1), subject: input.subject || '', body: input.body || '' };
          // a reply stays in its thread only when no subject is set
          if (input.replyToMessageId && threadOf[input.replyToMessageId]) { args.thread_id = threadOf[input.replyToMessageId]; delete args.subject; }
          var dr = await exec('GMAIL_CREATE_EMAIL_DRAFT', args);
          return { payload: { id: pick(dr, ['id', 'response_data.id']) } };
        }
        throw { code: 'not_in_manifest', message: tool };
      },
    };
  }

  /* ---------------- Voice: ElevenLabs MP3 from the server, played through Web Audio so the orb gets real levels */
  function makeTts(fn) {
    var ctx = null, an = null, buf = null, src = null, current = null, rate = 1, startAt = 0, timer = 0;
    var stH = new Set(), posH = new Set(), state = 'idle';
    var emit = function (s, reason) { state = s; stH.forEach(function (h) { h(reason ? { state: s, reason: reason } : { state: s }); }); };
    var ensure = function () {
      if (!ctx) { var AC = window.AudioContext || window.webkitAudioContext; ctx = new AC(); an = ctx.createAnalyser(); an.fftSize = 512; an.connect(ctx.destination); buf = new Float32Array(an.fftSize); }
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
    };
    // unlock audio on the first touch or key (Safari needs a gesture)
    var unlock = function () { try { ensure(); } catch (e) { /* no audio */ } };
    addEventListener('pointerdown', unlock, { once: true, capture: true });
    addEventListener('keydown', unlock, { once: true, capture: true });
    var end = function (reason) {
      clearInterval(timer);
      if (src) { try { src.onended = null; src.stop(); } catch (e) { /* stopped */ } src = null; }
      var c = current; current = null; emit('idle', reason);
      return c;
    };
    // the next sentences are fetched while the current one plays, so there is no gap between them
    var cache = new Map();
    var load = async function (text) {
      ensure();
      // a slow voice server must not hold the conversation: after 15 s the phone's own voice takes over
      var ac = new AbortController(), tAbort = setTimeout(function () { ac.abort(); }, 15000), r;
      try { r = await fn('tts', { text: text }, ac.signal); } catch (e) { throw { code: 'unavailable', message: 'voice timeout' }; } finally { clearTimeout(tAbort); }
      if (!r.ok) throw await errOf(r);
      return ctx.decodeAudioData(await r.arrayBuffer());
    };
    var api = {
      prefetch: function (text) { if (!text || cache.has(text)) return; var p = load(text); p.catch(function () { cache.delete(text); }); cache.set(text, p); if (cache.size > 6) cache.delete(cache.keys().next().value); },
      speak: async function (what, opts) {
        opts = opts || {};
        var text = typeof what === 'string' ? what : (what || []).map(function (l) { return l.text; }).join('\n');
        var prev = end('replaced'); if (prev) prev.rej({ code: 'stopped', reason: 'replaced' });
        ensure(); emit('starting');
        var p = cache.get(text) || load(text); cache.delete(text);
        var audio;
        try { audio = await p; } catch (e) { emit('idle', 'error'); throw e; }
        if (ctx.state !== 'running') { try { await Promise.race([ctx.resume(), new Promise(function (x) { setTimeout(x, 800); })]); } catch (e) { /* below */ } }
        if (ctx.state !== 'running') { emit('idle', 'error'); throw { code: 'unavailable', message: 'audio is paused' }; }
        return new Promise(function (res, rej) {
          var pr = +(opts.rate || rate) || 1;
          src = ctx.createBufferSource(); src.buffer = audio; src.playbackRate.value = pr; src.connect(an);
          current = { res: res, rej: rej };
          src.onended = function () { var c = end('completed'); if (c) c.res({ playedMs: audio.duration * 1000 }); };
          startAt = ctx.currentTime; src.start();
          // some phones never report the end (audio focus taken by the microphone): finish on time anyway
          var me = current; setTimeout(function () { if (current === me) { var c = end('completed'); if (c) c.res({ playedMs: audio.duration * 1000 }); } }, audio.duration / pr * 1000 + 2500);
          emit('speaking');
          timer = setInterval(function () { var ms = (ctx.currentTime - startAt) * 1000; posH.forEach(function (h) { h({ ms: ms, line: 0 }); }); }, 100);
        });
      },
      add: function (what, opts) { return api.speak(what, opts); },
      stop: async function () { var c = end('viewer_stopped'); if (c) c.rej({ code: 'stopped', reason: 'viewer_stopped' }); },
      pause: async function () { if (ctx && state === 'speaking') { await ctx.suspend(); emit('paused'); } },
      resume: async function () { if (ctx && state === 'paused') { await ctx.resume(); emit('speaking'); } },
      setRate: async function (r) { rate = +r || 1; if (src) src.playbackRate.value = rate; },
      active: function () { return state !== 'idle'; },
      voices: async function () { return ['buttery']; },
      languages: async function () { return ['ar']; },
      onState: function (h) { stH.add(h); return function () { stH.delete(h); }; },
      onLine: function () { return function () {}; },
      onPosition: function (h) { posH.add(h); return function () { posH.delete(h); }; },
      /** 0..1 loudness of what is playing now (only in the standalone site) */
      level: function () { if (!an || state !== 'speaking') return 0; an.getFloatTimeDomainData(buf); var s = 0; for (var i = 0; i < buf.length; i++) s += buf[i] * buf[i]; return Math.sqrt(s / buf.length); },
      standalone: true,
    };
    return api;
  }

  /* ---------------- Device voice: the phone's own text-to-speech (native plugin in the app, speechSynthesis in a browser).
     Used when ElevenLabs is not set up on the server, or when it fails. */
  function makeDeviceTts() {
    var NT = PLUG('TextToSpeech'), WS = window.speechSynthesis;
    if (!NT && !WS) return null;
    var stH = new Set(), posH = new Set(), state = 'idle', rate = 1, t0 = 0, timer = 0, cur = null;
    var emit = function (st, reason) { state = st; stH.forEach(function (h) { try { h({ state: st, reason: reason }); } catch (e) { /* listener */ } }); };
    var locale = function (lang) { return /^en/i.test(lang || '') ? 'en-US' : 'ar-SA'; };
    var done = function (reason, err) { clearInterval(timer); var c = cur; cur = null; emit('idle', reason); if (c) { if (err) c.rej(err); else c.res({ playedMs: Date.now() - t0 }); } };
    var pickVoice = function (loc) { var vs = WS.getVoices() || [], l = loc.slice(0, 2); return vs.find(function (v) { return /^ar-KW/i.test(v.lang) && l === 'ar'; }) || vs.find(function (v) { return v.lang === loc; }) || vs.find(function (v) { return v.lang.slice(0, 2) === l; }) || null; };
    var api = {
      speak: function (what, opts) {
        opts = opts || {};
        var text = typeof what === 'string' ? what : (what || []).map(function (l) { return l.text; }).join('\n');
        if (cur) { var p = cur; cur = null; clearInterval(timer); p.rej({ code: 'stopped', reason: 'replaced' }); if (NT) NT.stop().catch(function () {}); else WS.cancel(); }
        var loc = locale(opts.language), r = +(opts.rate || rate) || 1;
        return new Promise(function (res, rej) {
          cur = { res: res, rej: rej }; t0 = Date.now(); emit('speaking');
          timer = setInterval(function () { var ms = Date.now() - t0; posH.forEach(function (h) { h({ ms: ms, line: 0 }); }); }, 100);
          if (NT) {
            var say = function (lang) { return NT.speak({ text: text, lang: lang, rate: r, pitch: 1, volume: 1, category: 'playback', queueStrategy: 0 }); };
            say(loc).catch(function (e) { if (!cur || cur.res !== res) throw e; return say(loc.slice(0, 2)); })
              .then(function () { if (cur && cur.res === res) done('completed'); })
              .catch(function (e) { if (cur && cur.res === res) done('error', { code: 'unavailable', message: String(e && e.message || e) }); });
          } else {
            var u = new SpeechSynthesisUtterance(text); u.lang = loc; u.rate = r; var v = pickVoice(loc); if (v) u.voice = v;
            u.onend = function () { if (cur && cur.res === res) done('completed'); };
            u.onerror = function (e) { if (cur && cur.res === res) done(e.error === 'interrupted' || e.error === 'canceled' ? 'viewer_stopped' : 'error', { code: e.error === 'interrupted' || e.error === 'canceled' ? 'stopped' : 'unavailable', message: e.error }); };
            WS.cancel(); WS.speak(u);
          }
        });
      },
      add: function (what, opts) { return api.speak(what, opts); },
      stop: async function () { if (NT) await NT.stop().catch(function () {}); else WS.cancel(); if (cur) done('viewer_stopped', { code: 'stopped', reason: 'viewer_stopped' }); },
      pause: async function () { if (!NT && state === 'speaking') { WS.pause(); emit('paused'); } },
      resume: async function () { if (!NT && state === 'paused') { WS.resume(); emit('speaking'); } },
      setRate: async function (r) { rate = +r || 1; },
      active: function () { return state !== 'idle'; },
      voices: async function () { return ['buttery']; },
      languages: async function () { return ['ar', 'en']; },
      onState: function (h) { stH.add(h); return function () { stH.delete(h); }; },
      onLine: function () { return function () {}; },
      onPosition: function (h) { posH.add(h); return function () { posH.delete(h); }; },
      /** no audio stream to measure: a speech-like pulse so the orb still moves */
      level: function () { if (state !== 'speaking') return 0; var t = (Date.now() - t0) / 1000; return Math.max(0, .12 + .1 * Math.sin(t * 9) + .06 * Math.sin(t * 23 + 1)); },
      device: true,
      standalone: true,
    };
    return api;
  }

  /** ElevenLabs first; if it is missing or fails, the phone's own voice reads it instead */
  function withFallback(main, dev) {
    if (!main) return dev;
    if (!dev) return main;
    var useDev = false, cur = function () { return useDev ? dev : main; };
    var api = Object.assign({}, main, {
      speak: async function (what, opts) {
        if (useDev) return dev.speak(what, opts);
        try { return await main.speak(what, opts); }
        catch (e) { if (e && e.code === 'stopped') throw e; useDev = true; setTimeout(function () { useDev = false; }, 10 * 60000); return dev.speak(what, opts); }
      },
      add: function (what, opts) { return api.speak(what, opts); },
      prefetch: function (t) { if (!useDev && main.prefetch) main.prefetch(t); },
      stop: function () { return Promise.all([main.stop(), dev.stop()]).then(function () {}); },
      pause: function () { return cur().pause(); },
      resume: function () { return cur().resume(); },
      setRate: function (r) { return Promise.all([main.setRate(r), dev.setRate(r)]).then(function () {}); },
      active: function () { return main.active() || dev.active(); },
      languages: async function () { return ['ar', 'en']; },
      onState: function (h) { var a = main.onState(h), b = dev.onState(h); return function () { a(); b(); }; },
      onPosition: function (h) { var a = main.onPosition(h), b = dev.onPosition(h); return function () { a(); b(); }; },
      level: function () { return Math.max(main.level(), dev.level()); },
    });
    return api;
  }

  /* ---------------- Reminders at a set time: rows in public.reminders, pushed by the leo-reminders function */
  function makeReminders(sb, fn, uid) {
    var b64 = function (s) { var p = '='.repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')), o = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) o[i] = r.charCodeAt(i); return o; };
    var ok = function (q) { if (q.error) throw { code: 'unavailable', message: q.error.message }; return q.data; };
    var LN = PLUG('LocalNotifications');
    var nid = function (id) { var h = 0; for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return Math.abs(h) % 2000000000 + 1; };
    var schedule = async function (rows) {
      if (!LN) return;
      var now = Date.now(), list = rows.filter(function (r) { return new Date(r.due_at).getTime() > now; })
        .map(function (r) { return { id: nid(r.id), title: 'ليو', body: r.title, schedule: { at: new Date(r.due_at), allowWhileIdle: true }, smallIcon: 'ic_stat_leo' }; });
      try { var pend = (await LN.getPending()).notifications || []; pend = pend.filter(function (p) { return p.id <= 2000000000; }); /* prayer alerts use higher ids */ if (pend.length) await LN.cancel({ notifications: pend.map(function (p) { return { id: p.id }; }) }); } catch (e) { /* none */ }
      if (list.length) await LN.schedule({ notifications: list });
    };
    var api = {
      native: !!LN,
      supported: LN ? true : ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window),
      permission: function () { return LN ? (api._perm || 'prompt') : ('Notification' in window ? Notification.permission : 'denied'); },
      /** call from a click: asks for notifications and saves this device */
      enable: async function () {
        if (LN) { var p0 = await LN.requestPermissions(); api._perm = p0.display; if (p0.display !== 'granted') throw { code: 'not_granted' }; await schedule(await api.list()); return true; }
        if (!('Notification' in window)) throw { code: 'unsupported' };
        var p = await Notification.requestPermission(); if (p !== 'granted') throw { code: 'not_granted' };
        var reg = await navigator.serviceWorker.ready;
        var r = await fn('push_key'); if (!r.ok) throw await errOf(r); var key = (await r.json()).key;
        var sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) });
        var j = sub.toJSON();
        ok(await sb.from('push_subs').upsert({ endpoint: j.endpoint, owner: uid, p256dh: j.keys.p256dh, auth: j.keys.auth }));
        return true;
      },
      add: async function (title, dueISO) { var r = ok(await sb.from('reminders').insert({ owner: uid, title: String(title).slice(0, 200), due_at: dueISO }).select('id,title,due_at').single()); if (LN) await schedule(await api.list()); return r; },
      list: async function () { return ok(await sb.from('reminders').select('id,title,due_at').is('sent_at', null).order('due_at').limit(50)); },
      del: async function (id) { ok(await sb.from('reminders').delete().eq('id', id)); if (LN) await schedule(await api.list()); },
    };
    // in the app: read the permission once, and put every upcoming reminder (also ones made on WhatsApp) on the phone
    if (LN) LN.checkPermissions().then(function (p) { api._perm = p.display; if (p.display === 'granted') api.list().then(schedule).catch(function () {}); }).catch(function () {});
    return api;
  }

  /* ---------------- Family sharing: families / family_members / family_items with row-level security */
  function makeFamily(sb, uid) {
    var ok = function (q) { if (q.error) throw { code: 'unavailable', message: q.error.message }; return q.data; };
    return {
      uid: uid,
      mine: async function () {
        var m = ok(await sb.from('family_members').select('family_id').eq('user_id', uid).limit(1));
        if (!m.length) return null;
        return ok(await sb.from('families').select('id,name,owner,invite_code').eq('id', m[0].family_id).single());
      },
      create: async function (name, me) { return ok(await sb.rpc('create_family', { p_name: name, p_my_name: me })); },
      join: async function (code, me) { return ok(await sb.rpc('join_family', { p_code: code, p_my_name: me })); },
      newCode: async function (fid) { return ok(await sb.rpc('new_family_code', { p_family: fid })); },
      leave: async function (fid) { ok(await sb.from('family_members').delete().eq('family_id', fid).eq('user_id', uid)); },
      members: async function (fid) { return ok(await sb.from('family_members').select('user_id,name').eq('family_id', fid).order('joined_at')); },
      items: async function (fid) { return ok(await sb.from('family_items').select('id,kind,text,amount,done,by_user,by_name,created_at').eq('family_id', fid).order('created_at', { ascending: false }).limit(300)); },
      add: async function (fid, kind, text, amount, byName) { return ok(await sb.from('family_items').insert({ family_id: fid, kind: kind, text: String(text).slice(0, 120), amount: amount == null ? null : +amount, by_user: uid, by_name: String(byName || '').slice(0, 40) }).select('id').single()); },
      toggle: async function (id, done) { ok(await sb.from('family_items').update({ done: !!done, updated_at: new Date().toISOString() }).eq('id', id)); },
      del: async function (id) { ok(await sb.from('family_items').delete().eq('id', id)); },
    };
  }

  /* ---------------- Documents vault: private bucket leo-docs/<uid>/..., rows in public.documents */
  function makeDocs(sb, uid) {
    var ok = function (q) { if (q.error) throw { code: 'unavailable', message: q.error.message }; return q.data; };
    var B = sb.storage.from('leo-docs');
    return {
      list: async function () { return ok(await sb.from('documents').select('id,title,kind,expires_on,path,mime,size_bytes,created_at').order('expires_on', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false })); },
      upload: async function (file, meta) {
        var ext = (file.name.match(/\.[a-z0-9]{2,5}$/i) || [''])[0].toLowerCase(), path = uid + '/' + crypto.randomUUID() + ext;
        ok(await B.upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false }));
        try { return ok(await sb.from('documents').insert({ owner: uid, title: String(meta.title).slice(0, 120), kind: meta.kind, expires_on: meta.expires_on || null, path: path, mime: file.type || '', size_bytes: file.size || 0 }).select('id').single()); }
        catch (e) { await B.remove([path]); throw e; }
      },
      url: async function (path) { return ok(await B.createSignedUrl(path, 300)).signedUrl; },
      del: async function (id, path) { ok(await B.remove([path])); ok(await sb.from('documents').delete().eq('id', id)); },
    };
  }

  /* ---------------- Dictation: the browser's speech recognition in Kuwaiti Arabic */
  function makeDictation() {
    var NSR = PLUG('SpeechRecognition');
    if (NSR) {
      /* The Android plugin resolves start() at once and reports errors (no speech, no network, language) nowhere,
         and says "stopped" before the final words arrive. So: wait a moment after "stopped" for the last words,
         and watch isListening() so a silent error still ends the session instead of hanging on «أسمعك…». */
      var on = false, ended = false, h = { p: new Set(), f: new Set(), s: new Set() }, last = '', subs = [], tEnd = 0, watch = 0, t0 = 0;
      var fire = function (set, v) { set.forEach(function (x) { x(v); }); };
      var endSoon = function (ms) { clearTimeout(tEnd); tEnd = setTimeout(finish, ms); };
      return {
        start: async function () {
          // a session that never reported its end must not block the next one: close it and start fresh
          if (on) { try { await NSR.stop(); } catch (e) { /* not listening */ } finish(); await new Promise(function (r) { setTimeout(r, 250); }); }
          var av = await NSR.available(); if (!av.available) throw { code: 'unsupported' };
          var perm = await NSR.requestPermissions(); if (perm.speechRecognition !== 'granted') { fire(h.s, { state: 'idle', reason: 'not_granted' }); throw { code: 'not_granted' }; }
          last = ''; on = true; ended = false; t0 = Date.now(); fire(h.s, { state: 'listening' });
          subs.push(await NSR.addListener('partialResults', function (d) { var t = (d.matches && d.matches[0]) || ''; if (t) { last = t; fire(h.p, { text: t }); } if (ended) endSoon(250); }));
          subs.push(await NSR.addListener('listeningState', function (d) { if (d.status === 'stopped' && on) { ended = true; endSoon(800); } }));
          clearInterval(watch);
          watch = setInterval(function () {
            if (!on) return;
            if (Date.now() - t0 > 60000) { NSR.stop().catch(function () {}); finish(); return; }
            if (Date.now() - t0 < 1500 || ended) return;
            NSR.isListening().then(function (r) { if (on && !ended && !r.listening) { ended = true; endSoon(400); } }).catch(function () {});
          }, 700);
          NSR.start({ language: EN() ? 'en-US' : 'ar-KW', maxResults: 1, partialResults: true, popup: false }).catch(function () { finish(); });
        },
        stop: async function () { try { await NSR.stop(); } catch (e) { /* already stopped */ } if (on) { ended = true; endSoon(700); await new Promise(function (r) { var w = setInterval(function () { if (!on) { clearInterval(w); r(); } }, 50); }); } },
        onPartial: function (x) { h.p.add(x); return function () { h.p.delete(x); }; },
        onFinal: function (x) { h.f.add(x); return function () { h.f.delete(x); }; },
        onState: function (x) { h.s.add(x); return function () { h.s.delete(x); }; },
      };
      function finish() { if (!on) return; on = false; clearTimeout(tEnd); clearInterval(watch); var t = last; last = ''; subs.forEach(function (s) { s.remove(); }); subs = []; if (t) fire(h.f, { text: t }); fire(h.s, { state: 'idle', reason: 'stopped' }); }
    }
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    var rec = null, pH = new Set(), fH = new Set(), sH = new Set(), stopRes = null;
    var emit = function (set, v) { set.forEach(function (h) { h(v); }); };
    return {
      start: async function () {
        if (rec) return;
        rec = new SR(); rec.lang = EN() ? 'en-US' : 'ar-KW'; rec.continuous = true; rec.interimResults = true;
        rec.onstart = function () { emit(sH, { state: 'listening' }); };
        rec.onresult = function (e) {
          var interim = '';
          for (var i = e.resultIndex; i < e.results.length; i++) { var t = e.results[i][0].transcript; if (e.results[i].isFinal) emit(fH, { text: t.trim() }); else interim += t; }
          if (interim) emit(pH, { text: interim.trim() });
        };
        rec.onerror = function (e) { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { rec = null; emit(sH, { state: 'idle', reason: 'not_granted' }); } };
        rec.onend = function () { rec = null; emit(sH, { state: 'idle', reason: 'stopped' }); if (stopRes) { stopRes(); stopRes = null; } };
        rec.start();
      },
      stop: function () { return new Promise(function (res) { if (!rec) return res(); stopRes = res; rec.stop(); }); },
      onPartial: function (h) { pH.add(h); return function () { pH.delete(h); }; },
      onFinal: function (h) { fH.add(h); return function () { fH.delete(h); }; },
      onState: function (h) { sH.add(h); return function () { sH.delete(h); }; },
    };
  }

  /* ---------------- screens */
  function notice(text) {
    var d = document.createElement('p'); d.className = 'note'; d.setAttribute('role', 'alert');
    d.style.cssText = 'position:fixed;inset:auto 16px 16px;z-index:50;margin:0;padding:12px 16px;border-radius:14px;background:#2a1552;color:#f1eaff;border:1px solid #5d3a9c';
    d.textContent = text; document.body.append(d);
  }
  function loginScreen(sb) {
    return new Promise(function (resolve) {
      var w = document.createElement('div');
      w.style.cssText = 'position:fixed;inset:0;z-index:60;display:grid;place-items:center;padding:16px;background:radial-gradient(120% 70% at 50% 18%,#3a1675,#0e0522 75%)';
      w.innerHTML = '<form class="card" id="lg" style="width:min(100%,380px);display:grid;gap:10px" novalidate>' +
        '<h2 style="margin:0;color:#d9c4ff">' + L('ليو', 'Leo') + '</h2><p class="note" style="margin:0">' + L('سجّل الدخول بحساب مكتبك. بياناتك محفوظة في حسابك ولا يراها غيرك.', 'Sign in with your office account. Your data stays in your account and nobody else can see it.') + '</p>' +
        '<input id="lgE" type="email" dir="ltr" autocomplete="email" placeholder="' + L('البريد الإلكتروني', 'Email') + '" required>' +
        '<input id="lgP" type="password" dir="ltr" autocomplete="current-password" placeholder="' + L('كلمة المرور', 'Password') + '" minlength="8" required>' +
        '<button class="btn" id="lgB" type="submit">' + L('دخول', 'Sign in') + '</button><button class="btn alt" id="lgU" type="button">' + L('حساب جديد', 'Create account') + '</button>' +
        '<p class="note" id="lgM" role="status" style="margin:0"></p></form>';
      document.body.append(w);
      var q = function (id) { return w.querySelector('#' + id); };
      var msg = function (t) { q('lgM').textContent = t; };
      var AR = EN() ? { 'Invalid login credentials': 'Wrong email or password.', 'Email not confirmed': 'Activate your account from the link in your email first.', 'User already registered': 'This email is already registered. Sign in instead.' } : { 'Invalid login credentials': 'البريد أو كلمة المرور غير صحيحة.', 'Email not confirmed': 'فعّل حسابك من الرابط اللي وصلك على بريدك أولاً.', 'User already registered': 'هذا البريد مسجّل. سجّل الدخول بدلاً من ذلك.' };
      var go = async function (signup) {
        var email = q('lgE').value.trim(), password = q('lgP').value;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return msg(L('اكتب بريداً صحيحاً.', 'Enter a valid email.'));
        if (password.length < 8) return msg(L('كلمة المرور 8 أحرف على الأقل.', 'Password must be at least 8 characters.'));
        q('lgB').disabled = q('lgU').disabled = true; msg(L('لحظة…', 'One moment…'));
        try {
          var res = signup ? await sb.auth.signUp({ email: email, password: password, options: { emailRedirectTo: NATIVE ? SITE : location.origin + location.pathname } }) : await sb.auth.signInWithPassword({ email: email, password: password });
          if (res.error) throw res.error;
          if (!res.data.session) { msg(L('أرسلنا رابط تفعيل إلى بريدك. افتحه ثم ارجع وسجّل الدخول.', 'We sent an activation link to your email. Open it, then come back and sign in.')); return; }
          w.remove(); resolve(res.data.session);
        } catch (err) { msg(AR[err && err.message] || (L('تعذّر الدخول: ', 'Could not sign in: ') + ((err && err.message) || ''))); }
        finally { q('lgB').disabled = q('lgU').disabled = false; }
      };
      q('lg').onsubmit = function (e) { e.preventDefault(); go(false); };
      q('lgU').onclick = function () { go(true); };
      setTimeout(function () { q('lgE').focus(); }, 50);
    });
  }
})();
