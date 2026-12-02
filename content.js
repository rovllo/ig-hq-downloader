(() => {
  if (window.__igdlLoaded) return;
  window.__igdlLoaded = true;

  const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const APP_ID = '936619743392459';
  const LINK_RE = /^\/(?:[^\/]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/;
  const STORY_RE = /^\/stories\/([^\/]+)\/(\d+)/;
  const HL_RE = /^\/stories\/highlights\/(\d+)/;
  const BM_SEL = 'svg[aria-label="Remove"], svg[aria-label="Save"]';

  const DEFAULTS = {
    max: 0,              // 0 = همه
    scrollDelay: 1500,   // میلی‌ثانیه بین هر اسکرول
    patience: 5,         // چند دور بدون محتوای جدید = انتهای صفحه
    delayMin: 2000,      // تاخیر رندوم بین پست‌ها (میلی‌ثانیه)
    delayMax: 5000,
    unsave: false,       // بعد از دانلود موفق، از ذخیره‌شده‌ها حذف شود
    skipDone: true,
    perUser: true,
    images: true,
    videos: true,
    root: 'IG HQ Downloader', // پوشه‌ی اصلی داخل Downloads
    meta: true,          // فایل اطلاعات txt + json
    xmp: true,           // نوشتن اطلاعات داخل خود عکس
    btn: true            // دکمه‌ی دانلود روی پست‌ها و استوری
  };

  // تنظیمات ذخیره‌شده + مهاجرت از پوشه‌ی پیش‌فرض قدیمی
  const mergeOpts = (o) => {
    const r = Object.assign({}, DEFAULTS, o || {});
    if (!r.root || !String(r.root).trim() || r.root === 'Instagram') r.root = DEFAULTS.root;
    return r;
  };
  let OPTS = mergeOpts();
  chrome.storage.local.get('opts').then(({ opts }) => { OPTS = mergeOpts(opts); scanButtons(); });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local' || !ch.opts) return;
    OPTS = mergeOpts(ch.opts.newValue);
    if (!OPTS.btn) document.querySelectorAll('.igdl-btn').forEach((e) => e.remove());
    else scanButtons();
    updateFloat();
  });

  const state = {
    running: false, stop: false, phase: 'idle', msg: '',
    found: 0, done: 0, total: 0, queued: 0, skipped: 0, unsaved: 0, unsaveFailed: 0, failed: []
  };
  const cancelled = () => state.running && state.stop;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rand = (a, b) => a + Math.random() * (b - a);
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const rnd = (o) => {
    const lo = Math.max(0, o.delayMin), hi = Math.max(lo, o.delayMax);
    return rand(lo, hi);
  };
  const uniq = (a) => [...new Set(a)];
  const pad2 = (n) => String(n).padStart(2, '0');

  /* ---------- ابزارها ---------- */
  function codeToId(code) {
    if (code.length > 28) code = code.slice(0, -28);
    let id = 0n;
    for (const c of code) id = id * 64n + BigInt(ALPHA.indexOf(c));
    return id.toString();
  }
  function csrf() {
    const m = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }
  function codeFromHref(href) {
    try {
      const u = new URL(href, location.href);
      if (u.hostname !== location.hostname) return null;
      const m = u.pathname.match(LINK_RE);
      return m ? m[2] : null;
    } catch { return null; }
  }
  // پست/ریلز/استوری/هایلایتی که الان در آدرس صفحه است
  function currentTarget() {
    const p = location.pathname;
    let m = p.match(HL_RE);
    if (m) return { type: 'highlight', id: m[1] };
    m = p.match(STORY_RE);
    if (m) return { type: 'story', user: m[1], pk: m[2] };
    m = p.match(LINK_RE);
    if (m) return { type: 'post', code: m[2] };
    return null;
  }
  const onSavedPage = () => /\/saved\//.test(location.pathname);

  const area = (x) => (x.width || 0) * (x.height || 0);
  const best = (list) => list.slice().sort((a, b) => area(b) - area(a))[0];

  // بهترین کیفیت هر اسلاید، همراه با شماره‌ی اسلاید
  function extractMedia(item) {
    const nodes = item.carousel_media && item.carousel_media.length ? item.carousel_media : [item];
    const out = [];
    nodes.forEach((n, i) => {
      if (n.video_versions && n.video_versions.length) {
        out.push({ type: 'video', url: best(n.video_versions).url, slide: i + 1 });
      } else if (n.image_versions2 && n.image_versions2.candidates && n.image_versions2.candidates.length) {
        out.push({ type: 'image', url: best(n.image_versions2.candidates).url, slide: i + 1 });
      }
    });
    return out;
  }
  function extOf(url, type) {
    try {
      const m = new URL(url).pathname.match(/\.([a-zA-Z0-9]{2,4})$/);
      if (m) return m[1].toLowerCase();
    } catch {}
    return type === 'video' ? 'mp4' : 'jpg';
  }
  const safe = (s) => String(s || 'unknown').replace(/[^\w.\-]/g, '_').replace(/^\.+|\.+$/g, '') || 'unknown';
  // نام پوشه‌ی اصلی: فاصله و حروف فارسی مجاز، کاراکترهای غیرمجاز ویندوز حذف
  const cleanFolder = (s) => String(s || '').replace(/[<>:"\/\\|?*\u0000-\u001F]/g, '_').replace(/\s+/g, ' ').trim().replace(/^[.\s]+|[.\s]+$/g, '') || DEFAULTS.root;
  function dateStr(ts) {
    const d = ts ? new Date(ts * 1000) : new Date();
    return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
  }
  function fmtDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  /* ---------- اطلاعات پست ---------- */
  const userOf = (u) => (u && u.username ? { username: u.username, full_name: u.full_name || '' } : null);
  const fmtUser = (u) => '@' + u.username + (u.full_name ? ` (${u.full_name})` : '');

  function tagsOf(n) {
    const list = (n && n.usertags && n.usertags.in) || [];
    return list.map((t) => {
      const u = userOf(t.user);
      if (!u) return null;
      if (Array.isArray(t.position)) {
        u.x = Math.round(t.position[0] * 1000) / 1000;
        u.y = Math.round(t.position[1] * 1000) / 1000;
      }
      return u;
    }).filter(Boolean);
  }
  function kindOf(item, isStory) {
    if (isStory) return 'story';
    if (item.product_type === 'clips') return 'reel';
    if (item.carousel_media && item.carousel_media.length) return 'carousel';
    return item.media_type === 2 ? 'video' : 'image';
  }
  function musicOf(item) {
    const cm = item.clips_metadata || {};
    const mi = cm.music_info && cm.music_info.music_asset_info;
    if (mi) return `${mi.title} — ${mi.display_artist}`;
    const os = cm.original_sound_info;
    if (os) return (os.original_audio_title || 'Original audio') + (os.ig_artist ? ' — @' + os.ig_artist.username : '');
    const sm = item.story_music_stickers && item.story_music_stickers[0] && item.story_music_stickers[0].music_asset_info;
    if (sm) return `${sm.title} — ${sm.display_artist}`;
    return null;
  }

  function buildMeta(item, isStory) {
    const kind = kindOf(item, isStory);
    const owner = userOf(item.user) || { username: 'unknown', full_name: '' };
    const caption = (item.caption && item.caption.text) || '';
    const isCarousel = !!(item.carousel_media && item.carousel_media.length);
    const nodes = isCarousel ? item.carousel_media : [item];
    const slides = nodes.map((n, i) => ({
      index: i + 1,
      type: n.video_versions && n.video_versions.length ? 'video' : 'image',
      tagged: tagsOf(n),
      alt: n.accessibility_caption || ''
    }));
    const mentions = uniq((caption.match(/@[A-Za-z0-9._]+/g) || [])
      .map((s) => s.slice(1).replace(/\.+$/, '')).filter(Boolean));
    const hashtags = uniq((caption.match(/#[^\s#@]+/g) || [])
      .map((s) => s.replace(/[.,!?؟،:;)\]}»"'…]+$/, '')).filter((s) => s.length > 1));
    const id = String(item.pk || String(item.id || '').split('_')[0] || '');
    const url = kind === 'story'
      ? `https://www.instagram.com/stories/${owner.username}/${id}/`
      : `https://www.instagram.com/${kind === 'reel' ? 'reel' : 'p'}/${item.code}/`;

    const meta = {
      kind, code: item.code || null, id, url, owner,
      coauthors: (item.coauthor_producers || []).map(userOf).filter(Boolean),
      taken_at: item.taken_at ? new Date(item.taken_at * 1000).toISOString() : '',
      caption, mentions, hashtags,
      location: item.location ? item.location.name : null,
      music: musicOf(item),
      likes: item.like_count ?? null,
      comments: item.comment_count ?? null,
      views: item.play_count ?? item.view_count ?? null,
      slides,
      downloaded_at: new Date().toISOString()
    };
    if (isCarousel) {
      const top = tagsOf(item);
      if (top.length) meta.tagged_post = top;
    }
    if (isStory) {
      meta.story = {
        mentions: (item.reel_mentions || []).map((m) => userOf(m.user)).filter(Boolean),
        hashtags: (item.story_hashtags || []).map((h) => h.hashtag && h.hashtag.name).filter(Boolean),
        locations: (item.story_locations || []).map((l) => l.location && l.location.name).filter(Boolean),
        links: (item.story_link_stickers || []).map((s) => s.story_link && s.story_link.url).filter(Boolean),
        reshared_post: (item.story_feed_media || []).map((f) => f.media_code).filter(Boolean)
      };
    }
    return meta;
  }

  const KIND_FA = { image: 'پست تک‌عکس', video: 'پست ویدیویی', carousel: 'اسلاید', reel: 'ریلز', story: 'استوری' };

  function formatTxt(m) {
    const L = [];
    L.push(`منتشرکننده: ${fmtUser(m.owner)}`);
    if (m.coauthors.length) L.push(`همکاران (Collab): ${m.coauthors.map(fmtUser).join('، ')}`);
    L.push(`نوع: ${KIND_FA[m.kind] || m.kind}${m.slides.length > 1 ? ` (${m.slides.length} اسلاید)` : ''}`);
    L.push(`لینک: ${m.url}`);
    L.push(`تاریخ انتشار: ${fmtDate(m.taken_at)}`);
    if (m.location) L.push(`مکان: ${m.location}`);
    if (m.music) L.push(`موسیقی: ${m.music}`);
    const st = [];
    if (m.likes != null) st.push(`لایک: ${m.likes}`);
    if (m.comments != null) st.push(`کامنت: ${m.comments}`);
    if (m.views != null) st.push(`بازدید: ${m.views}`);
    if (st.length) L.push(st.join(' | '));

    L.push('', '── کپشن ──', m.caption || '(بدون کپشن)');
    if (m.mentions.length) L.push('', '── منشن‌های داخل کپشن ──', m.mentions.map((u) => '@' + u).join('  '));
    if (m.hashtags.length) L.push('', '── هشتگ‌ها ──', m.hashtags.join('  '));

    L.push('', '── افراد تگ‌شده روی تصویر ──');
    m.slides.forEach((s) => {
      const who = s.tagged.length ? s.tagged.map(fmtUser).join('، ') : '—';
      L.push(m.slides.length > 1 ? `اسلاید ${s.index} (${s.type === 'video' ? 'ویدیو' : 'عکس'}): ${who}` : who);
    });
    if (m.tagged_post) L.push(`کل پست: ${m.tagged_post.map(fmtUser).join('، ')}`);

    if (m.story) {
      const s = m.story;
      if (s.mentions.length) L.push('', '── منشن‌های استوری ──', s.mentions.map(fmtUser).join('، '));
      if (s.hashtags.length) L.push('', '── هشتگ‌های استوری ──', s.hashtags.map((h) => '#' + h).join('  '));
      if (s.locations.length) L.push('', '── مکان استوری ──', s.locations.join('، '));
      if (s.links.length) L.push('', '── لینک‌های استوری ──', ...s.links);
      if (s.reshared_post.length) L.push('', '── پست بازنشرشده ──', ...s.reshared_post.map((c) => `https://www.instagram.com/p/${c}/`));
    }
    L.push('', `دانلود شده در: ${fmtDate(m.downloaded_at)}`);
    return L.join('\r\n');
  }

  // اطلاعاتی که داخل خود فایل عکس نوشته می‌شود
  function xmpFor(m, slideIdx) {
    const s = m.slides[slideIdx - 1] || { tagged: [] };
    const tagged = s.tagged.concat(m.tagged_post || [], m.story ? m.story.mentions : []);
    return {
      title: '@' + m.owner.username + (m.slides.length > 1 ? ` — ${slideIdx}/${m.slides.length}` : ''),
      description: m.caption,
      creator: [m.owner].concat(m.coauthors).map(fmtUser),
      people: uniq(tagged.map((u) => (u.full_name ? `${u.full_name} (@${u.username})` : '@' + u.username))),
      keywords: uniq(m.hashtags.map((h) => h.replace(/^#/, ''))
        .concat(m.story ? m.story.hashtags : [], tagged.map((u) => '@' + u.username), ['@' + m.owner.username])),
      source: m.url,
      date: m.taken_at,
      location: m.location || (m.story && m.story.locations[0]) || ''
    };
  }

  /* ---------- API ---------- */
  function apiHeaders(extra) {
    return Object.assign({
      'X-IG-App-ID': APP_ID, 'X-ASBD-ID': '129477',
      'X-Requested-With': 'XMLHttpRequest', 'X-CSRFToken': csrf()
    }, extra || {});
  }

  async function apiGet(path) {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (cancelled()) return null;
      let r;
      try {
        r = await fetch(path, { credentials: 'include', headers: apiHeaders() });
      } catch (e) { await sleep(3000); continue; }
      if (r.status === 429 || r.status === 560) {
        for (let s = 60; s > 0 && !cancelled(); s--) {
          state.msg = `محدودیت موقت اینستاگرام؛ ادامه تا ${s} ثانیه‌ی دیگر…`;
          await sleep(1000);
        }
        continue;
      }
      if (r.status === 401 || r.status === 403) throw new Error('LOGIN');
      if (r.status === 404) return null;
      if (!r.ok) { await sleep(2000); continue; }
      try { return await r.json(); } catch { throw new Error('LOGIN'); }
    }
    throw new Error('RATE');
  }

  async function fetchItem(code) {
    const j = await apiGet(`/api/v1/media/${codeToId(code)}/info/`);
    return (j && j.items && j.items[0]) || null;
  }
  async function fetchReel(reelId) {
    const j = await apiGet(`/api/v1/feed/reels_media/?reel_ids=${encodeURIComponent(reelId)}`);
    if (!j) return [];
    const r = (j.reels && j.reels[reelId]) || (j.reels_media && j.reels_media[0]);
    return (r && r.items) || [];
  }
  async function fetchStory(username, pk) {
    try {
      const j = await apiGet(`/api/v1/users/web_profile_info/?username=${encodeURIComponent(username)}`);
      const uid = j && j.data && j.data.user && j.data.user.id;
      if (uid) {
        const items = await fetchReel(String(uid));
        const it = items.find((x) => String(x.pk) === pk || String(x.id).split('_')[0] === pk);
        if (it) return it;
      }
    } catch (e) { if (e.message === 'LOGIN') throw e; }
    const j = await apiGet(`/api/v1/media/${pk}/info/`);
    return (j && j.items && j.items[0]) || null;
  }

  // حذف مستقیم با API (فقط به عنوان روش پشتیبان)
  async function apiUnsave(code) {
    try {
      const res = await fetch(`/api/v1/web/save/${codeToId(code)}/unsave/`, {
        method: 'POST', credentials: 'include',
        headers: apiHeaders({ 'Content-Type': 'application/x-www-form-urlencoded' }),
        body: ''
      });
      const txt = (await res.text()).slice(0, 200);
      return res.ok && /"status"\s*:\s*"ok"/.test(txt);
    } catch { return false; }
  }

  const bg = (msg) => new Promise((res) => chrome.runtime.sendMessage(msg, (r) => res(r || { ok: false, error: 'no response' })));

  /* ---------- دانلود ---------- */
  // همه‌ی فایل‌های یک آیتم + فایل‌های اطلاعات را به صف دانلود می‌دهد
  async function downloadItem(item, opts, isStory, gap) {
    const meta = buildMeta(item, isStory);
    const media = extractMedia(item).filter((m) => (m.type === 'video' ? opts.videos : opts.images));
    const user = safe(meta.owner.username);
    const tag = isStory ? `story_${meta.id}` : (item.code || meta.id);
    const base = `${user}_${dateStr(item.taken_at)}_${tag}`;
    // همیشه داخل پوشه‌ی افزونه؛ با گزینه‌ی «پوشه‌ی جدا برای هر کاربر» یک زیرپوشه به نام کاربر
    const dir = [cleanFolder(opts.root), opts.perUser ? user : null].filter(Boolean).join('/');
    const at = (name) => `${dir}/${name}`;
    const multi = meta.slides.length > 1;
    const ids = [];
    let ok = media.length > 0;

    for (let i = 0; i < media.length; i++) {
      if (cancelled()) { ok = false; break; }
      const m = media[i];
      const name = `${base}${multi ? '_' + pad2(m.slide) : ''}.${extOf(m.url, m.type)}`;
      const r = await bg({
        type: 'download', url: m.url, filename: at(name),
        xmp: opts.xmp && m.type === 'image' ? xmpFor(meta, m.slide) : null
      });
      if (r.ok) { state.queued++; ids.push(r.id); } else ok = false;
      if (i < media.length - 1) await sleep(gap ? gap() : rand(300, 900));
    }
    if (ok && opts.meta) {
      const t1 = await bg({ type: 'text', filename: at(`${base}.txt`), text: formatTxt(meta), bom: true });
      const t2 = await bg({ type: 'text', filename: at(`${base}.json`), text: JSON.stringify(meta, null, 2), mime: 'application/json' });
      if (t1.ok) ids.push(t1.id);
      if (t2.ok) ids.push(t2.id);
    }
    return { ok, ids, meta };
  }

  async function waitAll(ids) {
    let ok = true;
    for (const id of ids) {
      const w = await bg({ type: 'wait', id });
      if (w.state !== 'complete') ok = false;
    }
    return ok;
  }

  // دانلود یک هدف: پست/ریلز، استوری یا کل هایلایت
  async function downloadTarget(t, opts, gap) {
    let items = [], isStory = false;
    if (t.type === 'post') {
      const it = await fetchItem(t.code);
      if (it) items = [it];
    } else if (t.type === 'story') {
      isStory = true;
      const it = await fetchStory(t.user, t.pk);
      if (it) items = [it];
    } else if (t.type === 'highlight') {
      isStory = true;
      items = await fetchReel('highlight:' + t.id);
    }
    if (!items.length) return { ok: false, reason: 'notfound' };
    let ok = true;
    for (const it of items) {
      if (cancelled()) return { ok: false };
      const r = await downloadItem(it, opts, isStory, gap);
      if (!r.ok || !(await waitAll(r.ids))) ok = false;
    }
    return { ok, count: items.length };
  }

  /* ---------- unsave با کلیک روی دکمه‌ی خود اینستاگرام ---------- */
  const bookmarkIn = (scope) => ((scope && scope.isConnected) ? scope : document).querySelector(BM_SEL);
  const bmState = (scope) => {
    const sv = bookmarkIn(scope);
    if (!sv) return null;
    const p = sv.querySelector('path');
    return { label: sv.getAttribute('aria-label'), d: p ? (p.getAttribute('d') || '').length : 0 };
  };
  const isUnsaved = (scope, st0) => {
    const st = bmState(scope);
    return !!st && (st.label === 'Save' || st.d !== st0.d);
  };

  async function waitFor(fn, ms = 8000, step = 150) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const v = fn();
      if (v) return v;
      await sleep(step);
    }
    return null;
  }

  function mouseSeq(el) {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    let target = document.elementFromPoint(x, y);
    if (!target || !(el === target || el.contains(target))) target = el;
    const base = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, button: 0 };
    for (const t of ['pointerover', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      const Ctor = t.startsWith('pointer') ? PointerEvent : MouseEvent;
      target.dispatchEvent(new Ctor(t, { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
    }
  }

  // نتیجه: true = حذف شد | 'already' = از قبل ذخیره نبود | false = ناموفق
  async function unsaveInScope(scope, code) {
    const svg = await waitFor(() => bookmarkIn(scope), 9000);
    if (!svg) return code ? apiUnsave(code) : false;
    const st0 = bmState(scope);
    if (!st0 || st0.label !== 'Remove') return 'already';

    const inner = svg.closest('[role="button"]') || svg.closest('button') || svg;
    const outer = (inner.parentElement && inner.parentElement.closest('[role="button"]')) || inner;
    const r = inner.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) { inner.scrollIntoView({ block: 'center' }); await sleep(400); }

    let ok = false;
    // روش A: کلیک واقعی + تایید پنجره‌ی «Remove»
    mouseSeq(inner);
    const findConfirm = () => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Remove');
    const cbtn = await waitFor(findConfirm, 3500);
    if (cbtn) {
      cbtn.click();
      await waitFor(() => isUnsaved(scope, st0) || !findConfirm(), 3000);
      if (!isUnsaved(scope, st0)) await sleep(800);
      ok = isUnsaved(scope, st0) || !findConfirm();
      if (!ok) { mouseSeq(cbtn); ok = !!(await waitFor(() => isUnsaved(scope, st0), 3000)); }
    } else {
      ok = !!(await waitFor(() => isUnsaved(scope, st0), 1500));
    }
    // روش B: کلید Enter
    if (!ok) {
      if (outer.focus) outer.focus();
      for (const t of ['keydown', 'keyup']) {
        outer.dispatchEvent(new KeyboardEvent(t, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
      }
      ok = !!(await waitFor(() => isUnsaved(scope, st0), 2500));
    }
    // روش C: API
    if (!ok && code) ok = await apiUnsave(code);
    return ok;
  }

  async function closePost() {
    const x = document.querySelector('[role="dialog"] svg[aria-label="Close"]') || document.querySelector('svg[aria-label="Close"]');
    const btn = x && (x.closest('[role="button"]') || x.closest('button'));
    if (btn) btn.click();
    else history.back();
    await waitFor(() => !bookmarkIn(document), 5000);
    if (!onSavedPage()) { history.back(); await sleep(1200); }
  }

  // تامبنیل‌های گرید: shortcode -> <a>
  function tiles() {
    const map = new Map();
    document.querySelectorAll('main a[href], a[href*="/p/"], a[href*="/reel/"]').forEach((a) => {
      if (a.closest('[role="dialog"]')) return;
      if (!a.querySelector('img, [style*="background-image"]')) return;
      const c = codeFromHref(a.getAttribute('href'));
      if (c && !map.has(c)) map.set(c, a);
    });
    return map;
  }
  function fadeTile(code) {
    const a = tiles().get(code);
    if (a) { a.style.transition = 'opacity .3s'; a.style.opacity = '.15'; a.style.pointerEvents = 'none'; }
  }

  // باز کردن پست از گرید، unsave و بستن آن
  async function unsaveTile(code) {
    const a = tiles().get(code);
    if (!a) return apiUnsave(code);
    a.scrollIntoView({ block: 'center' });
    await sleep(rand(400, 1400));
    a.click();
    const svg = await waitFor(() => bookmarkIn(document), 9000);
    if (!svg) {
      if (document.querySelector('[role="dialog"]')) await closePost();
      return apiUnsave(code);
    }
    const scope = document.querySelector('[role="dialog"]') || document;
    const res = await unsaveInScope(scope, code);
    await sleep(rand(700, 2200));
    await closePost();
    return res !== false;
  }

  /* ---------- پیمایش گرید (از اولین پست، با اسکرول تدریجی) ---------- */
  function allSource(opts) {
    const seen = new Set();
    let started = false;
    const next = async () => {
      if (!started) {
        started = true;
        window.scrollTo(0, 0);
        await sleep(1500);
      }
      let idle = 0;
      while (!state.stop && idle < opts.patience) {
        for (const code of tiles().keys()) {
          if (!seen.has(code)) { seen.add(code); state.found = seen.size; return code; }
        }
        const before = tiles().size;
        window.scrollTo(0, document.documentElement.scrollHeight);
        await sleep(opts.scrollDelay);
        if (idle >= 1) { // تلنگر برای فعال شدن لودر
          window.scrollBy(0, -500); await sleep(400);
          window.scrollTo(0, document.documentElement.scrollHeight); await sleep(opts.scrollDelay / 2);
        }
        idle = tiles().size > before ? 0 : idle + 1;
        state.msg = `در حال بارگذاری پست‌های بعدی… (${seen.size} پست دیده شد)`;
      }
      return null;
    };
    return next;
  }

  function fatal(e, code) {
    if (e.message === 'LOGIN') { state.msg = 'وارد حساب اینستاگرام نیستی یا نشست منقضی شده.'; state.phase = 'error'; return true; }
    if (e.message === 'RATE') { state.msg = 'اینستاگرام درخواست‌ها را محدود کرده. چند دقیقه بعد دوباره اجرا کن؛ پست‌های دانلودشده رد می‌شوند.'; state.phase = 'error'; return true; }
    if (code) state.failed.push(code);
    return false;
  }

  // mode: 'download' = دانلود همه (و در صورت فعال بودن، unsave) | 'unsave' = فقط unsave
  async function runBatch(mode, opts) {
    const store = await chrome.storage.local.get('done');
    const done = store.done || {};
    const wantUnsave = onSavedPage() && (mode === 'unsave' || opts.unsave);
    await bg({ type: 'reset-stats' });
    state.phase = 'download';
    const next = allSource(opts);
    const gap = () => rnd(opts) / 2;
    let untilBreak = randInt(8, 22), streak = 0;

    while (!state.stop) {
      if (opts.max && state.done >= opts.max) break;
      const code = await next();
      if (!code || state.stop) break;
      state.total = state.found;
      let readyForUnsave = mode === 'unsave';
      try {
        if (mode === 'download') {
          if (opts.skipDone && done[code]) {
            state.skipped++;
            readyForUnsave = true;
          } else {
            state.msg = `در حال دریافت ${code}`;
            const item = await fetchItem(code);
            if (!item) state.failed.push(code);
            else {
              const r = await downloadItem(item, opts, false, gap);
              if (r.ok) {
                state.msg = `در انتظار پایان دانلود ${code}`;
                readyForUnsave = await waitAll(r.ids);
              }
              if (readyForUnsave) {
                done[code] = Date.now();
                await chrome.storage.local.set({ done });
              } else state.failed.push(code);
            }
          }
        }
        if (wantUnsave && readyForUnsave && !state.stop) {
          state.msg = `حذف از ذخیره‌شده‌ها: ${code}`;
          await sleep(rnd(opts));
          if (await unsaveTile(code)) { state.unsaved++; streak = 0; fadeTile(code); }
          else {
            state.unsaveFailed++;
            if (++streak >= 3) {
              state.phase = 'error';
              state.msg = '۳ بار پشت‌سرهم unsave ناموفق بود. صفحه را رفرش کن و دوباره امتحان کن (پست‌های دانلودشده رد می‌شوند).';
              break;
            }
          }
          // استراحت دوره‌ای برای ایمنی حساب
          if (--untilBreak <= 0 && !state.stop) {
            untilBreak = randInt(8, 22);
            const rest = rand(30000, 80000);
            for (let s = Math.round(rest / 1000); s > 0 && !state.stop; s--) {
              state.msg = `استراحت کوتاه برای ایمنی حساب… ${s} ثانیه`;
              await sleep(1000);
            }
          }
        }
      } catch (e) {
        if (fatal(e, code)) break;
      }
      state.done++;
      await sleep(rnd(opts));
    }
  }

  async function run(mode, userOpts) {
    if (state.running) return { ok: false, error: 'busy' };
    const opts = mergeOpts(userOpts);
    Object.assign(state, { running: true, stop: false, phase: 'start', msg: '', found: 0, done: 0, total: 0, queued: 0, skipped: 0, unsaved: 0, unsaveFailed: 0, failed: [] });
    showPanel();
    try {
      if (mode === 'single') {
        const t = currentTarget();
        if (!t) { state.phase = 'error'; state.msg = 'این صفحه پست، ریلز یا استوری نیست.'; return { ok: false }; }
        await bg({ type: 'reset-stats' });
        state.phase = 'download'; state.total = 1; state.found = 1;
        state.msg = 'در حال دریافت اطلاعات و فایل‌ها…';
        const r = await downloadTarget(t, opts);
        state.done = 1;
        if (!r.ok) state.failed.push(t.code || t.pk || t.id);
        else {
          if (t.code) {
            const { done = {} } = await chrome.storage.local.get('done');
            done[t.code] = Date.now();
            await chrome.storage.local.set({ done });
          }
          if (opts.unsave && t.type === 'post') {
            const scope = document.querySelector('[role="dialog"]') || document.querySelector('main') || document;
            if (bookmarkIn(scope)) {
              state.msg = 'حذف از ذخیره‌شده‌ها…';
              const u = await unsaveInScope(scope, t.code);
              if (u === true) state.unsaved++; else if (u === false) state.unsaveFailed++;
            }
          }
        }
      } else {
        await runBatch(mode, opts);
      }
      if (state.phase !== 'error') {
        state.phase = state.stop ? 'stopped' : 'finished';
        state.msg = state.stop ? 'متوقف شد.' : 'تمام شد.';
      }
    } catch (e) {
      if (!fatal(e)) { state.phase = 'error'; state.msg = 'خطا: ' + e.message; }
    } finally {
      state.running = false;
    }
    return { ok: true };
  }

  /* ---------- دکمه‌ی دانلود روی هر پست ---------- */
  const ICONS = {
    idle: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
    busy: '<circle cx="12" cy="12" r="9" stroke-opacity=".25"/><path d="M21 12a9 9 0 0 0-9-9"><animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur=".8s" repeatCount="indefinite"/></path>',
    ok: '<path d="m5 12 5 5 9-10"/>',
    err: '<path d="M6 6l12 12M18 6 6 18"/>'
  };
  function setIcon(el, s) {
    el.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[s]}</svg>`;
    el.style.color = s === 'ok' ? '#2fbf71' : s === 'err' ? '#ed4956' : '';
  }

  function codeInArticle(art) {
    const links = [...art.querySelectorAll('a[href]')];
    const withTime = links.find((a) => a.querySelector('time') && codeFromHref(a.getAttribute('href')));
    if (withTime) return codeFromHref(withTime.getAttribute('href'));
    for (const a of links) { const c = codeFromHref(a.getAttribute('href')); if (c) return c; }
    return null;
  }
  function targetFor(el) {
    const dlg = el.closest('[role="dialog"]');
    const art = el.closest('article');
    const m = location.pathname.match(LINK_RE);
    if (dlg && m) return { type: 'post', code: m[2], scope: dlg };
    if (art) { const c = codeInArticle(art); if (c) return { type: 'post', code: c, scope: art }; }
    if (m) return { type: 'post', code: m[2], scope: dlg || document.querySelector('main') || document };
    return null;
  }

  function errMsg(e) {
    if (e && e.message === 'LOGIN') return 'وارد حساب اینستاگرام نیستی یا نشست منقضی شده.';
    if (e && e.message === 'RATE') return 'اینستاگرام موقتاً درخواست‌ها را محدود کرده؛ کمی بعد دوباره امتحان کن.';
    return 'دانلود ناموفق بود.';
  }

  // دانلود سریع از روی دکمه‌ی پست یا دکمه‌ی شناور استوری
  async function quickDownload(t, setState) {
    const opts = Object.assign({}, OPTS);
    setState('busy');
    try {
      const r = await downloadTarget(t, opts);
      if (!r.ok) throw new Error('FAIL');
      let note = '';
      if (t.code) {
        const { done = {} } = await chrome.storage.local.get('done');
        done[t.code] = Date.now();
        await chrome.storage.local.set({ done });
      }
      if (opts.unsave && t.type === 'post' && t.scope) {
        const u = await unsaveInScope(t.scope, t.code);
        if (u === true) note = ' و از ذخیره‌شده‌ها حذف شد';
        else if (u === false) note = ' (ولی unsave ناموفق بود)';
      }
      setState('ok');
      toast((r.count > 1 ? `${r.count} آیتم دانلود شد` : 'دانلود شد') + note);
    } catch (e) {
      setState('err');
      toast(errMsg(e));
    }
  }

  function makeBtn() {
    const d = document.createElement('div');
    d.className = 'igdl-btn';
    d.setAttribute('role', 'button');
    d.tabIndex = 0;
    d.title = 'دانلود با همه‌ی اطلاعات';
    d.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;padding:8px;cursor:pointer;';
    setIcon(d, 'idle');
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'dblclick'].forEach((t) => d.addEventListener(t, (e) => e.stopPropagation()));
    d.addEventListener('click', async (e) => {
      e.preventDefault(); e.stopPropagation();
      if (d.dataset.busy) return;
      const t = targetFor(d);
      if (!t) { setIcon(d, 'err'); toast('شناسه‌ی این پست پیدا نشد.'); return; }
      d.dataset.busy = '1';
      await quickDownload(t, (s) => setIcon(d, s));
      delete d.dataset.busy;
      setTimeout(() => setIcon(d, 'idle'), 4000);
    });
    return d;
  }

  function scanButtons() {
    if (!OPTS.btn) return;
    document.querySelectorAll(BM_SEL).forEach((svg) => {
      const b = svg.closest('[role="button"], button');
      if (!b || b.closest('.igdl-btn')) return;
      const wrap = b.parentElement;
      if (!wrap || wrap.querySelector(':scope > .igdl-btn')) return;
      if (wrap.parentElement && wrap.parentElement.querySelector(':scope > .igdl-btn')) return;
      const cs = getComputedStyle(wrap);
      if (cs.display === 'block' || cs.display === 'inline') { wrap.style.display = 'flex'; wrap.style.alignItems = 'center'; }
      wrap.insertBefore(makeBtn(), b);
    });
  }

  /* ---------- دکمه‌ی شناور استوری + پیام کوتاه ---------- */
  const fl = document.createElement('div');
  fl.style.cssText = 'all:initial;position:fixed;z-index:2147483647;top:14px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;';
  const flRoot = fl.attachShadow({ mode: 'open' });
  flRoot.innerHTML = `
    <style>
      .pill{display:none;align-items:center;gap:6px;font:13px Tahoma,Segoe UI,sans-serif;direction:rtl;background:rgba(20,22,26,.92);color:#fff;border:1px solid #555;border-radius:999px;padding:7px 16px;cursor:pointer;user-select:none}
      .pill:hover{background:#dc2743;border-color:#dc2743}
      .toast{display:none;margin-top:8px;font:13px/1.7 Tahoma,Segoe UI,sans-serif;direction:rtl;background:#14161a;color:#eee;border:1px solid #333;border-radius:10px;padding:8px 14px;max-width:340px;text-align:center;box-shadow:0 6px 20px rgba(0,0,0,.4)}
    </style>
    <div class="pill"></div><div class="toast"></div>`;
  const pill = flRoot.querySelector('.pill');
  const toastEl = flRoot.querySelector('.toast');
  ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'keydown'].forEach((t) => fl.addEventListener(t, (e) => e.stopPropagation()));
  document.documentElement.appendChild(fl);

  let toastT;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.style.display = 'block';
    clearTimeout(toastT);
    toastT = setTimeout(() => { toastEl.style.display = 'none'; }, 4500);
  }

  const pillLabel = (t) => (t.type === 'highlight' ? '⬇ دانلود کل این هایلایت' : '⬇ دانلود این استوری');
  function updateFloat() {
    if (!fl.isConnected) document.documentElement.appendChild(fl);
    const t = currentTarget();
    const show = OPTS.btn && t && (t.type === 'story' || t.type === 'highlight');
    pill.style.display = show ? 'inline-flex' : 'none';
    if (show && !pill.dataset.busy) pill.textContent = pillLabel(t);
  }
  pill.addEventListener('click', async () => {
    if (pill.dataset.busy) return;
    const t = currentTarget();
    if (!t) return;
    pill.dataset.busy = '1';
    const labels = { busy: 'در حال دانلود…', ok: '✓ دانلود شد', err: '✕ خطا' };
    await quickDownload(t, (s) => { pill.textContent = labels[s] || pillLabel(t); });
    setTimeout(() => { delete pill.dataset.busy; updateFloat(); }, 2500);
  });

  let scanT = null;
  new MutationObserver(() => {
    if (scanT) return;
    scanT = setTimeout(() => { scanT = null; scanButtons(); }, 400);
  }).observe(document.documentElement, { childList: true, subtree: true });
  let lastPath = '';
  setInterval(() => {
    if (location.pathname !== lastPath) { lastPath = location.pathname; updateFloat(); }
  }, 700);

  /* ---------- پنل پیشرفت ---------- */
  let panel, ui, timer;
  function showPanel() {
    if (!panel) {
      panel = document.createElement('div');
      panel.style.cssText = 'position:fixed;bottom:16px;left:16px;z-index:2147483647;';
      const sh = panel.attachShadow({ mode: 'open' });
      sh.innerHTML = `
        <style>
          .box{font:13px/1.7 Tahoma,Segoe UI,sans-serif;direction:rtl;background:#14161a;color:#eee;border:1px solid #333;border-radius:12px;padding:12px 14px;width:290px;box-shadow:0 8px 28px rgba(0,0,0,.5)}
          .t{display:flex;justify-content:space-between;align-items:center;font-weight:700;margin-bottom:6px}
          .x{cursor:pointer;color:#999;background:none;border:0;font-size:16px}
          .bar{height:6px;background:#2b2e34;border-radius:3px;overflow:hidden;margin:8px 0}
          .bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#f09433,#dc2743,#bc1888);transition:width .3s}
          .m{color:#bbb;min-height:20px;word-break:break-all}
          .s{color:#8fd694;font-size:12px}
          button.stop{margin-top:8px;width:100%;padding:6px;border:0;border-radius:8px;background:#dc2743;color:#fff;cursor:pointer;font:inherit}
        </style>
        <div class="box">
          <div class="t"><span>دانلودر کیفیت بالا</span><button class="x" title="بستن">✕</button></div>
          <div class="m"></div>
          <div class="bar"><i></i></div>
          <div class="s"></div>
          <button class="stop">توقف</button>
        </div>`;
      ui = {
        m: sh.querySelector('.m'), i: sh.querySelector('.bar i'), s: sh.querySelector('.s'),
        stop: sh.querySelector('.stop'), x: sh.querySelector('.x')
      };
      ui.stop.onclick = () => { state.stop = true; };
      ui.x.onclick = () => { panel.remove(); panel = null; clearInterval(timer); };
    }
    if (!panel.isConnected) document.documentElement.appendChild(panel);
    clearInterval(timer);
    timer = setInterval(render, 600);
    render();
  }
  async function render() {
    if (!panel) return;
    const st = await bg({ type: 'stats' });
    if (!panel) return;
    ui.m.textContent = state.msg || '…';
    const pct = state.phase === 'finished' ? 100
      : state.total ? (state.done / state.total) * 100 : 0;
    ui.i.style.width = Math.min(100, pct) + '%';
    const parts = [
      `پست: ${state.done}/${state.total || state.found}`,
      `فایل ذخیره‌شده: ${st.ok || 0}`
    ];
    if (state.skipped) parts.push(`ردشده: ${state.skipped}`);
    if (state.unsaved || state.unsaveFailed) parts.push(`unsave: ${state.unsaved}${state.unsaveFailed ? ` (ناموفق ${state.unsaveFailed})` : ''}`);
    if (state.failed.length) parts.push(`خطا: ${state.failed.length}`);
    if (st.fail) parts.push(`دانلود ناموفق: ${st.fail}`);
    ui.s.textContent = parts.join(' | ');
    ui.stop.style.display = state.running ? 'block' : 'none';
    if (!state.running && state.phase !== 'idle' && (st.ok || 0) + (st.fail || 0) >= state.queued) clearInterval(timer);
  }

  /* ---------- ارتباط با popup ---------- */
  chrome.runtime.onMessage.addListener((m, _s, send) => {
    if (m.type === 'start') { run(m.mode, m.opts); send({ ok: true }); return; }
    if (m.type === 'stop') { state.stop = true; send({ ok: true }); return; }
    if (m.type === 'status') {
      const t = currentTarget();
      send({ state, single: t ? t.type : null, saved: onSavedPage(), path: location.pathname });
      return;
    }
  });

  window.__igdl = { codeToId, extractMedia, buildMeta, formatTxt, xmpFor, LINK_RE }; // برای تست
})();
