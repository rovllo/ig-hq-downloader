const $ = (id) => document.getElementById(id);
const DEF = {
  max: 0, scrollDelay: 1500, root: 'IG HQ Downloader', perUser: true, skipDone: true, images: true, videos: true,
  delayMin: 2000, delayMax: 5000, unsave: false, meta: true, xmp: true, btn: true
};
const CHECKS = ['perUser', 'skipDone', 'images', 'videos', 'unsave', 'meta', 'xmp', 'btn'];
let tabId = null;

function readOpts() {
  const o = {
    max: Math.max(0, parseInt($('max').value) || 0),
    scrollDelay: Math.max(500, parseInt($('scrollDelay').value) || 1500),
    root: $('root').value.trim() || DEF.root,
    delayMin: Math.round(Math.max(0, parseFloat($('dMin').value) || 0) * 1000),
    delayMax: Math.round(Math.max(0, parseFloat($('dMax').value) || 0) * 1000)
  };
  CHECKS.forEach((k) => (o[k] = $(k).checked));
  return o;
}
async function loadOpts() {
  const { opts } = await chrome.storage.local.get('opts');
  const o = Object.assign({}, DEF, opts || {});
  if (!o.root || o.root === 'Instagram') { o.root = DEF.root; await chrome.storage.local.set({ opts: o }); }
  $('max').value = o.max; $('scrollDelay').value = o.scrollDelay; $('root').value = o.root;
  CHECKS.forEach((k) => ($(k).checked = o[k]));
  $('dMin').value = o.delayMin / 1000; $('dMax').value = o.delayMax / 1000;
}
const save = () => chrome.storage.local.set({ opts: readOpts() });
document.querySelectorAll('input').forEach((el) => el.addEventListener('change', save));

function send(msg) {
  return new Promise((res) => chrome.tabs.sendMessage(tabId, msg, (r) => res(chrome.runtime.lastError ? null : r)));
}

const WHERE = {
  post: 'در صفحه‌ی یک پست/ریلز هستی.',
  story: 'در حال دیدن یک استوری هستی.',
  highlight: 'در حال دیدن یک هایلایت هستی (کل هایلایت دانلود می‌شود).'
};

async function refresh() {
  const r = await send({ type: 'status' });
  if (!r) {
    $('st').textContent = 'اینستاگرام را در تب فعال باز کن و صفحه را یک‌بار رفرش کن.';
    $('one').disabled = $('all').disabled = $('uns').disabled = true;
    return;
  }
  const s = r.state;
  $('one').disabled = !r.single || s.running;
  $('all').disabled = s.running || r.single === 'story' || r.single === 'highlight';
  $('uns').disabled = !r.saved || s.running;
  $('stop').disabled = !s.running;
  let line = WHERE[r.single] || (r.saved ? 'در صفحه‌ی ذخیره‌شده‌ها (Saved) هستی.' : 'در صفحه‌ی گرید (پروفایل، کالکشن، …) هستی.');
  if (s.running || s.phase !== 'idle') line += '\n' + (s.msg || '');
  $('st').textContent = line;
}

$('one').onclick = async () => { await send({ type: 'start', mode: 'single', opts: readOpts() }); setTimeout(refresh, 300); };
$('all').onclick = async () => {
  if (readOpts().unsave && !confirm('گزینه‌ی unsave فعال است: هر پستی که کامل دانلود شود از ذخیره‌شده‌هایت حذف می‌شود. ادامه بدهم؟')) return;
  await send({ type: 'start', mode: 'download', opts: readOpts() });
  setTimeout(refresh, 300);
};
$('uns').onclick = async () => {
  if (!confirm('همه‌ی پست‌های این صفحه، از اولین پست، بدون دانلود از ذخیره‌شده‌ها حذف شوند؟ (قابل بازگشت نیست)')) return;
  await send({ type: 'start', mode: 'unsave', opts: readOpts() });
  setTimeout(refresh, 300);
};
$('stop').onclick = async () => { await send({ type: 'stop' }); setTimeout(refresh, 300); };
$('clr').onclick = async () => { await chrome.storage.local.remove(['done', 'unsaved']); $('clr').textContent = 'پاک شد ✓'; };

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab && tab.id;
  await loadOpts();
  if (!tab || !/^https:\/\/www\.instagram\.com\//.test(tab.url || '')) {
    $('st').textContent = 'این افزونه فقط روی www.instagram.com کار می‌کند.';
    $('one').disabled = $('all').disabled = $('uns').disabled = $('stop').disabled = true;
    return;
  }
  refresh();
  setInterval(refresh, 800);
})();
