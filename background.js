// صف دانلود: فایل‌ها را به chrome.downloads می‌سپارد، اطلاعات را داخل عکس (XMP) می‌نویسد
// و تعداد موفق/ناموفق را نگه می‌دارد.
const mine = new Set();
let stats = { ok: 0, fail: 0 };
const waiters = new Map();

/* ---------- مسیر و پوشه‌ها ---------- */
const DEFAULT_ROOT = 'IG HQ Downloader';
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

// یک بخش از مسیر را برای ویندوز/مک/لینوکس امن می‌کند
function cleanSeg(s) {
  let t = String(s || '')
    .replace(/[<>:"\\|?*\u0000-\u001F]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, '');
  if (RESERVED.test(t)) t = '_' + t;
  return t.slice(0, 120);
}

// مسیر نسبی داخل پوشه‌ی دانلود؛ همیشه داخل پوشه‌ی افزونه
function cleanPath(p) {
  const parts = String(p || '').split(/[\\/]+/).map(cleanSeg).filter((x) => x && x !== '..');
  if (parts.length < 2) parts.unshift(DEFAULT_ROOT);
  return parts.join('/');
}

// اسمی که برای هر دانلود می‌خواهیم؛ اگر کروم یا افزونه‌ی دیگری اسم را عوض کند، دوباره اعمال می‌شود
const wantedByUrl = new Map();
const wantedById = new Map();

function startDownload(url, filename) {
  filename = cleanPath(filename);
  const q = wantedByUrl.get(url) || [];
  q.push(filename);
  wantedByUrl.set(url, q);
  const drop = () => {
    const l = wantedByUrl.get(url);
    if (!l) return;
    const i = l.indexOf(filename);
    if (i >= 0) l.splice(i, 1);
    if (!l.length) wantedByUrl.delete(url);
  };
  return new Promise((res) => {
    chrome.downloads.download({ url, filename, conflictAction: 'uniquify', saveAs: false }, (id) => {
      const err = chrome.runtime.lastError;
      if (err || id === undefined) { drop(); res({ ok: false, error: err ? err.message : 'unknown' }); }
      else { mine.add(id); wantedById.set(id, filename); res({ ok: true, id }); }
    });
  });
}

chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  if (item.byExtensionId !== chrome.runtime.id) { suggest(); return; }
  let name = wantedById.get(item.id);
  if (name) {
    const l = wantedByUrl.get(item.url);
    if (l) { const i = l.indexOf(name); if (i >= 0) l.splice(i, 1); if (!l.length) wantedByUrl.delete(item.url); }
  } else {
    const l = wantedByUrl.get(item.url) || wantedByUrl.get(item.finalUrl);
    name = l && l.shift();
    if (l && !l.length) { wantedByUrl.delete(item.url); wantedByUrl.delete(item.finalUrl); }
  }
  wantedById.delete(item.id);
  if (name) suggest({ filename: name, conflictAction: 'uniquify' });
  else suggest();
});

/* ---------- XMP ---------- */
const xesc = (s) => String(s == null ? '' : s)
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function buildXmp(x) {
  const alt = (v) => `<rdf:Alt><rdf:li xml:lang="x-default">${xesc(v)}</rdf:li></rdf:Alt>`;
  const list = (tag, arr, kind) => (arr && arr.length
    ? `<${tag}><rdf:${kind}>${arr.map((v) => `<rdf:li>${xesc(v)}</rdf:li>`).join('')}</rdf:${kind}></${tag}>`
    : '');
  const one = (tag, v) => (v ? `<${tag}>${xesc(v)}</${tag}>` : '');
  const date = x.date ? x.date.replace(/\.\d+Z$/, 'Z') : '';
  return '<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>'
    + '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
    + '<rdf:Description rdf:about=""'
    + ' xmlns:dc="http://purl.org/dc/elements/1.1/"'
    + ' xmlns:xmp="http://ns.adobe.com/xap/1.0/"'
    + ' xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"'
    + ' xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/">'
    + (x.title ? `<dc:title>${alt(x.title)}</dc:title>` : '')
    + (x.description ? `<dc:description>${alt(x.description)}</dc:description>` : '')
    + list('dc:creator', x.creator, 'Seq')
    + list('dc:subject', x.keywords, 'Bag')
    + one('dc:source', x.source)
    + one('xmp:CreateDate', date)
    + one('photoshop:DateCreated', date)
    + one('photoshop:Credit', x.creator && x.creator[0])
    + list('Iptc4xmpExt:PersonInImage', x.people, 'Bag')
    + (x.location
      ? `<Iptc4xmpExt:LocationCreated><rdf:Bag><rdf:li rdf:parseType="Resource"><Iptc4xmpExt:Sublocation>${xesc(x.location)}</Iptc4xmpExt:Sublocation></rdf:li></rdf:Bag></Iptc4xmpExt:LocationCreated>`
      : '')
    + '</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>';
}

// یک سگمنت APP1 حاوی XMP را بعد از سگمنت‌های APP0/APP1 ابتدای JPEG اضافه می‌کند
function embedXmp(buf, xmp) {
  const b = new Uint8Array(buf);
  if (b.length < 4 || b[0] !== 0xFF || b[1] !== 0xD8) return null; // فقط JPEG
  const enc = new TextEncoder();
  const head = enc.encode('http://ns.adobe.com/xap/1.0/\0');
  const body = enc.encode(xmp);
  const len = 2 + head.length + body.length;
  if (len > 65535) return null;
  let pos = 2;
  while (pos + 4 <= b.length && b[pos] === 0xFF && (b[pos + 1] === 0xE0 || b[pos + 1] === 0xE1)) {
    pos += 2 + ((b[pos + 2] << 8) | b[pos + 3]);
  }
  if (pos > b.length) return null;
  const out = new Uint8Array(b.length + 2 + len);
  out.set(b.subarray(0, pos), 0);
  out[pos] = 0xFF; out[pos + 1] = 0xE1; out[pos + 2] = len >> 8; out[pos + 3] = len & 255;
  out.set(head, pos + 4);
  out.set(body, pos + 4 + head.length);
  out.set(b.subarray(pos), pos + 2 + len);
  return out;
}

function toBase64(bytes) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}

async function downloadMedia(m) {
  if (m.xmp) {
    try {
      const r = await fetch(m.url, { credentials: 'omit' });
      if (r.ok) {
        const out = embedXmp(await r.arrayBuffer(), buildXmp(m.xmp));
        if (out) {
          const name = m.filename.replace(/\.(webp|heic|png|jpeg)$/i, '.jpg');
          return startDownload('data:image/jpeg;base64,' + toBase64(out), name);
        }
      }
    } catch (e) { /* اگر نشد، فایل اصلی بدون XMP دانلود می‌شود */ }
  }
  return startDownload(m.url, m.filename);
}

/* ---------- پیام‌ها ---------- */
chrome.runtime.onMessage.addListener((m, _sender, send) => {
  if (m.type === 'download') { downloadMedia(m).then(send); return true; }
  if (m.type === 'text') {
    const text = (m.bom ? '﻿' : '') + m.text;
    const url = `data:${m.mime || 'text/plain'};charset=utf-8,` + encodeURIComponent(text);
    startDownload(url, m.filename).then(send);
    return true;
  }
  if (m.type === 'wait') { // منتظر پایان یک دانلود می‌ماند
    chrome.downloads.search({ id: m.id }, (r) => {
      const s = r && r[0] && r[0].state;
      if (s === 'complete' || s === 'interrupted') { send({ state: s }); return; }
      const t = setTimeout(() => { waiters.delete(m.id); send({ state: 'timeout' }); }, 600000);
      waiters.set(m.id, (st) => { clearTimeout(t); send({ state: st }); });
    });
    return true;
  }
  if (m.type === 'stats') { send(stats); return; }
  if (m.type === 'reset-stats') { stats = { ok: 0, fail: 0 }; send({}); return; }
});

chrome.downloads.onChanged.addListener((d) => {
  if (!d.state) return;
  const cur = d.state.current;
  if ((cur === 'complete' || cur === 'interrupted') && waiters.has(d.id)) {
    const w = waiters.get(d.id); waiters.delete(d.id); w(cur);
  }
  if (cur === 'complete' || cur === 'interrupted') wantedById.delete(d.id);
  if (!mine.has(d.id)) return;
  if (cur === 'complete') { stats.ok++; mine.delete(d.id); }
  else if (cur === 'interrupted') { stats.fail++; mine.delete(d.id); }
});
