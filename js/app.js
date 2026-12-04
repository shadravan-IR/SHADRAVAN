// آخرت - مسیریاب و صفحات عمومی

import { supabase, requireDb, dbErrorMessage, isConfigured, formatJalali } from './supabase.js';
import { upcomingAnniversaries, todayTehran } from './jalali.js';
import { initTheme, toggleTheme } from './ui.js';
import { renderRules } from './extras.js';
import {
  $, $$, esc, ICON, setView, loader, emptyState, memorialCard, memorialGrid, annRow, adSlot, honorOf,
  loadGeo, fillProvinceSelect, fillCitySelect, copyText
} from './ui.js';
import { renderMemorial } from './memorial.js';
import { renderRegister } from './register.js';
import { renderAdmin } from './admin.js';
import { renderAccount } from './account.js';

const PUBLIC_COLS = 'id,slug,first_name,last_name,gender,birth_date,death_date,province_id,city_id,image_url,memorial_text,salavat_count,fatiha_count,province_name,city_name,created_at';

// ---------- منوی کشویی ----------
function openMenu(open) {
  $('#drawer').classList.toggle('open', open);
  $('#backdrop').classList.toggle('open', open);
  $('#drawer').setAttribute('aria-hidden', String(!open));
  $('#menuBtn').setAttribute('aria-expanded', String(open));
}
$('#menuBtn').addEventListener('click', () => openMenu(true));
$('#closeMenu').addEventListener('click', () => openMenu(false));
$('#backdrop').addEventListener('click', () => openMenu(false));
document.addEventListener('keydown', e => { if (e.key === 'Escape') openMenu(false); });

// ---------- ورود مخفی مدیر: ۵ کلیک متوالی روی لوگو ----------
// هر کلیک باید حداکثر ۱٫۲ ثانیه پس از کلیک قبلی باشد و هر ۵ کلیک در ۴ ثانیه انجام شود.
const TAP_GAP_MS = 1200;
const TAP_WINDOW_MS = 4000;
let logoTaps = [];
$('#brandLogo').addEventListener('click', e => {
  const now = Date.now();
  if (logoTaps.length && now - logoTaps[logoTaps.length - 1] > TAP_GAP_MS) logoTaps = [];
  logoTaps.push(now);
  logoTaps = logoTaps.filter(t => now - t <= TAP_WINDOW_MS);
  if (logoTaps.length >= 5) {
    e.preventDefault();
    logoTaps = [];
    location.hash = '#/admin';
  }
});

// ---------- نشانه‌گذاری مسیر فعال (منو، نوار پایین، ناوبری دسکتاپ) ----------
function markActiveRoute(route) {
  $$('[data-route]').forEach(a => {
    const on = a.dataset.route === route;
    a.classList.toggle('active', on);
    if (a.classList.contains('icon-btn')) a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

// ---------- مسیرها ----------
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs = ''] = raw.split('?');
  return { path: path.replace(/\/$/, ''), params: new URLSearchParams(qs) };
}

async function route() {
  // بازگشت از لینک بازیابی رمز: Supabase توکن را در hash می‌گذارد؛ مسیریاب آن را نادیده می‌گیرد
  if (location.hash.includes('access_token=')) return;

  if (!isConfigured) {
    setView(`<div class="glass form-wrap"><h2>اتصال به پایگاه داده برقرار نیست</h2>
      <p class="hint">فایل js/config.js را با آدرس و کلید anon پروژه Supabase خود تنظیم کنید.
      تا زمانی که این کار انجام نشود، هیچ اطلاعاتی ثبت یا نمایش داده نمی‌شود.</p></div>`);
    return;
  }

  const { path, params } = parseHash();
  const [head, ...rest] = path.split('/');
  const arg = rest.join('/');
  const r = head || 'home';
  markActiveRoute(r);
  openMenu(false);
  try {
    if (r === 'home') return await renderHome();
    if (r === 'memorial' && arg) return await renderMemorial(decodeURIComponent(arg));
    if (r === 'register') return await renderRegister();
    if (r === 'search') return await renderSearch(params);
    if (r === 'anniversaries') return await renderAnniversaries();
    if (r === 'worship') return renderWorship();
    if (r === 'support') return await renderSupport();
    if (r === 'rules') return renderRules();
    if (r === 'about') return await renderAbout();
    if (r === 'guide') return renderGuide();
    if (r === 'contact') return renderContact();
    if (r === 'account') return await renderAccount(arg);
    if (r === 'admin') return await renderAdmin();
    return setView(emptyState('صفحه پیدا نشد.'));
  } catch (err) {
    console.error(err);
    setView(`<div class="glass empty">${esc(dbErrorMessage(err))}</div>`);
  }
}
window.addEventListener('hashchange', route);
initTheme();
$('#themeBtn')?.addEventListener('click', toggleTheme);
route();

// لینک بازیابی رمز عبور: کاربر را به فرم تعیین رمز جدید می‌بریم
if (supabase) {
  supabase.auth.onAuthStateChange(event => {
    if (event === 'PASSWORD_RECOVERY') location.hash = '#/account/reset';
  });
}

// ---------- صفحه اصلی ----------
const QUICK = [
  ['#/register', 'ثبت یادبود', ICON.pen],
  ['#/anniversaries', 'سالگرد درگذشتگان', ICON.calendar],
  ['#/search', 'جستجوی متوفیان', ICON.search],
  ['#/support', 'حمایت مالی', ICON.heart],
];

// کاشی‌های موبایل به ترتیب تصویر مرجع
const MOBILE_TILES = [
  ['#/register', 'ثبت یادبود متوفی', ICON.pen],
  ['#/support', 'حمایت مالی', ICON.heart],
  ['#/search', 'جستجوی متوفیان', ICON.search],
  ['#/anniversaries', 'سالگرد درگذشتگان', ICON.calendar],
];

// نوار «روحشان شاد…» و نوار گل: طبق درخواست قبلی شما فعلاً نمایش داده نمی‌شود.
// برای فعال‌سازی مقدار را true کنید.
const SHOW_TRIBUTE_BANNER = false;

const DEFAULT_CATS = [
  { key: 'general', label: 'یادبود عمومی' },
  { key: 'artists', label: 'یادبود هنرمندان' },
  { key: 'athletes', label: 'یادبود ورزشکاران' },
  { key: 'martyrs', label: 'یادبود شهدا' },
  { key: 'other', label: 'سایر یادبودها' },
];
const CAT_ICONS = { general: ICON.candle, artists: ICON.palette, athletes: ICON.trophy, martyrs: ICON.flag, other: ICON.spark, all: ICON.grid };

// شش کاشی دسته‌بندی: کاشی «یادبودهای موجود» دومین کاشی است و همه یادبودها را نشان می‌دهد
function categoryTiles(rows) {
  const list = rows.length ? rows : DEFAULT_CATS;
  const tiles = [list[0], { key: 'all', label: 'یادبودهای موجود' }, ...list.slice(1)].filter(Boolean).slice(0, 6);
  return tiles.map(t => {
    const href = t.key === 'all' ? '#/search' : `#/search?cat=${encodeURIComponent(t.key)}`;
    return `<a class="cat-tile" href="${href}"><span class="cat-ico" aria-hidden="true">${CAT_ICONS[t.key] || ICON.spark}</span><span>${esc(t.label)}</span></a>`;
  }).join('');
}

async function renderHome() {
  setView(loader());
  const db = requireDb();
  const [latestRes, popularRes, annRes, upRes, geo, catRes] = await Promise.all([
    db.from('deceased_public').select(PUBLIC_COLS).order('created_at', { ascending: false }).limit(6),
    db.from('deceased_public').select(PUBLIC_COLS).order('salavat_count', { ascending: false }).limit(6),
    db.rpc('get_anniversaries'),
    db.from('deceased_public').select('id,slug,first_name,last_name,gender,birth_date,death_date,image_url').limit(500),
    loadGeo(),
    db.from('app_categories').select('key,label').eq('active', true).order('sort'),
  ]);
  if (latestRes.error) throw latestRes.error;
  if (popularRes.error) throw popularRes.error;
  if (annRes.error) console.warn('سالگردها:', annRes.error);
  if (upRes.error) console.warn('سالگردهای پیش رو:', upRes.error);

  const anns = annRes.error ? [] : (annRes.data || []);
  const upcoming = upRes.error ? [] : upcomingAnniversaries(upRes.data || [], todayTehran(), 60).slice(0, 3);
  const latestAll = latestRes.data || [];
  const cats = categoryTiles(catRes.error ? [] : (catRes.data || []));
  const popular = popularRes.data || [];

  setView(`
    <div class="d-only">${desktopHome(anns, latestAll, popular, cats)}</div>
    <div class="m-only">${mobileHome(latestAll.slice(0, 3), popular, upcoming, cats)}</div>`);

  // ---- دسکتاپ (بدون تغییر) ----
  fillProvinceSelect($('#hp'), geo.provinces);
  fillCitySelect($('#hc'), geo.cities, null);
  $('#hp').addEventListener('change', e => fillCitySelect($('#hc'), geo.cities, e.target.value));
  $('#homeSearch').addEventListener('submit', e => {
    e.preventDefault();
    const q = new URLSearchParams();
    if ($('#hq').value.trim()) q.set('q', $('#hq').value.trim());
    if ($('#hp').value) q.set('p', $('#hp').value);
    if ($('#hc').value) q.set('c', $('#hc').value);
    location.hash = '#/search' + (q.toString() ? '?' + q : '');
  });

  // ---- موبایل ----
  $('#mSearch').addEventListener('submit', e => {
    e.preventDefault();
    const q = $('#mq').value.trim();
    location.hash = '#/search' + (q ? '?q=' + encodeURIComponent(q) : '');
  });
  initCarousel();
}

function desktopHome(anns, latest, popular, cats) {
  return `
    <section class="hero" aria-labelledby="heroTitle">
      <div class="hero-inner">
        <div class="hero-text">
          <h1 id="heroTitle">آخرت</h1>
          <p class="slogan">یادی ماندگار، دعایی از دل</p>
          <p class="hint">سامانه‌ای برای یاد عزیزان رفته؛ ثبت صلوات، فاتحه، قرآن و دعا، و سهیم شدن دیگران در آن.</p>
          <form class="hero-search" id="homeSearch" role="search">
            <input class="input" id="hq" type="search" placeholder="جستجوی نام یا نام خانوادگی…" aria-label="جستجوی نام" />
            <select class="select" id="hp" aria-label="استان"></select>
            <select class="select" id="hc" aria-label="شهر" disabled></select>
            <button class="btn btn-gold" type="submit">جستجو</button>
          </form>
        </div>
      </div>
    </section>

    <nav class="quick-grid" aria-label="دسترسی سریع">
      ${QUICK.map(([href, label, icon]) => `
        <a class="quick-tile" href="${href}"><span class="ico">${icon}</span>${label}</a>`).join('')}
    </nav>

    <section class="cat-wrap" aria-label="دسته‌بندی‌ها"><div class="cat-grid">${cats}</div></section>

    <div class="home-cols">
      <section class="glass panel" aria-labelledby="annTitle">
        <h2 class="section-title" id="annTitle">سالگرد درگذشت عزیزان <small>امروز</small></h2>
        ${anns.length
          ? `<div class="ann-list">${anns.map(annRow).join('')}</div>`
          : '<p class="hint">امروز سالگرد ثبت‌شده‌ای نیست.</p>'}
        <a class="link-more" href="#/anniversaries">همه سالگردها ←</a>
      </section>
      <section class="panel" aria-labelledby="latestTitle">
        <h2 class="section-title" id="latestTitle">جدیدترین یادبودها</h2>
        ${memorialGrid(latest)}
      </section>
    </div>

    ${adSlot()}

    <section class="section" aria-labelledby="popTitle">
      <h2 class="section-title" id="popTitle">یادبودهای پربازدید <small>بیشترین صلوات</small></h2>
      ${memorialGrid(popular)}
    </section>

    <section class="section">
      <div class="glass support">
        <h2 class="section-title" style="justify-content:center;margin-bottom:.4rem">یادبود تازه ثبت کنید</h2>
        <p class="hint">نام و تاریخ‌های عزیزتان را ثبت کنید تا لینک اختصاصی یادبودشان ساخته شود.</p>
        <div class="form-actions" style="justify-content:center">
          <a class="btn btn-gold" href="#/register">ثبت یادبود جدید</a>
          <a class="btn" href="#/support">حمایت از آخرت</a>
        </div>
      </div>
    </section>`;
}

function mobileHome(latest, popular, upcoming, cats) {
  return `
    <section class="m-hero" aria-labelledby="mHeroTitle">
      <h1 id="mHeroTitle">آخرت</h1>
      <p class="slogan">یادی ماندگار، دعایی از دل</p>
      <span class="m-underline" aria-hidden="true"></span>
    </section>

    <form class="m-search" id="mSearch" role="search">
      <input id="mq" type="search" placeholder="جستجوی نام متوفی..." aria-label="جستجوی نام متوفی" />
      <button type="submit" aria-label="جستجو">${ICON.search}</button>
    </form>

    <nav class="m-quick" aria-label="دسترسی سریع">
      ${MOBILE_TILES.map(([href, label, icon]) => `<a class="m-tile" href="${href}">${icon}<span>${label}</span></a>`).join('')}
    </nav>

    <section class="cat-wrap" aria-label="دسته‌بندی‌ها"><div class="cat-grid">${cats}</div></section>

    <section class="m-card" aria-labelledby="mAnnTitle">
      <div class="m-card-head">
        <h2 class="m-card-title" id="mAnnTitle">${ICON.calendar}<span>سالگردهای پیش رو</span></h2>
        <a class="m-card-link" href="#/anniversaries">مشاهده همه ${ICON.chevron}</a>
      </div>
      ${upcoming.length
        ? upcoming.map(upRow).join('')
        : '<p class="hint" style="padding:.4rem .2rem">در ۶۰ روز آینده سالگردی ثبت نشده است.</p>'}
    </section>

    <section class="m-card" aria-labelledby="mLatestTitle">
      <div class="m-card-head">
        <h2 class="m-card-title" id="mLatestTitle">${ICON.star}<span>جدیدترین یادبودها</span></h2>
      </div>
      <div class="m-track" id="mTrack">${latest.map(m => memorialCard(m)).join('')}</div>
      <div class="m-dots" id="mDots">${latest.map((_, i) =>
        `<button type="button" data-i="${i}" aria-label="یادبود ${i + 1}" class="${i === 0 ? 'on' : ''}"></button>`).join('')}</div>
    </section>

    ${SHOW_TRIBUTE_BANNER ? '<div class="m-tribute" aria-hidden="true"></div>' : ''}

    ${adSlot()}

    <section class="section">
      <h2 class="section-title">یادبودهای پربازدید <small>بیشترین صلوات</small></h2>
      ${memorialGrid(popular)}
    </section>

    <section class="section">
      <div class="glass support">
        <h2 class="section-title" style="justify-content:center;margin-bottom:.4rem">یادبود تازه ثبت کنید</h2>
        <div class="form-actions" style="justify-content:center">
          <a class="btn btn-gold" href="#/register">ثبت یادبود جدید</a>
        </div>
      </div>
    </section>`;
}

// ردیف سالگرد پیش رو (موبایل)
function upRow({ m, iso, days }) {
  const photo = m.image_url
    ? `<img src="${esc(m.image_url)}" alt="" loading="lazy" decoding="async" />`
    : `<span class="ph" aria-hidden="true">${ICON.person}</span>`;
  const when = days === 0 ? 'امروز' : formatJalali(iso);
  return `
    <a class="ann-row" href="#/memorial/${encodeURIComponent(m.slug)}">
      ${photo}
      <span class="ann-info">
        <strong><span class="m-honor">${honorOf(m)} </span>${esc(m.first_name)} ${esc(m.last_name)}</strong>
        <small>${when}</small>
      </span>
      <span class="ann-go" aria-hidden="true">${ICON.chevron}</span>
    </a>`;
}

// دات‌های کاروسل «جدیدترین یادبودها» (موبایل)
function initCarousel() {
  const track = $('#mTrack');
  if (!track) return;
  const dots = $$('#mDots button');
  const update = () => {
    const w = track.clientWidth || 1;
    const i = Math.round(Math.abs(track.scrollLeft) / w);
    dots.forEach((d, k) => d.classList.toggle('on', k === i));
  };
  track.addEventListener('scroll', update, { passive: true });
  dots.forEach(d => d.addEventListener('click', () => {
    const card = track.children[Number(d.dataset.i)];
    if (card) card.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
  }));
}

// ---------- جستجو و فیلتر ----------
async function renderSearch(params) {
  setView(loader());
  const geo = await loadGeo();
  const q = params.get('q') || '';
  const p = params.get('p') || '';
  const c = params.get('c') || '';
  const cat = params.get('cat') || '';
  const sort = params.get('sort') || 'new';
  const catRes = await requireDb().from('app_categories').select('key,label').order('sort');

  setView(`
    <section class="section">
      <h1 class="section-title">جستجوی متوفیان</h1>
      <div class="glass search-box">
        <div class="field"><label for="sq">نام یا نام خانوادگی</label>
          <input id="sq" class="input" type="search" value="${esc(q)}" /></div>
        <div class="field"><label for="sp">استان</label><select id="sp" class="select"></select></div>
        <div class="field"><label for="sc">شهر</label><select id="sc" class="select"></select></div>
        <div class="field"><label for="scat">دسته‌بندی</label><select id="scat" class="select"></select></div>
        <div class="field"><label for="ss">مرتب‌سازی</label>
          <select id="ss" class="select">
            <option value="new" ${sort === 'new' ? 'selected' : ''}>جدیدترین</option>
            <option value="popular" ${sort === 'popular' ? 'selected' : ''}>بیشترین مشارکت</option>
            <option value="death" ${sort === 'death' ? 'selected' : ''}>تاریخ وفات (جدیدتر)</option>
          </select></div>
        <button class="btn btn-gold" id="sgo">اعمال جستجو</button>
      </div>
      <div id="results" style="margin-top:1.2rem">${loader()}</div>
    </section>`);

  fillProvinceSelect($('#sp'), geo.provinces);
  $('#sp').value = p;
  fillCitySelect($('#sc'), geo.cities, p, 'همه شهرها');
  $('#sc').value = c;
  $('#scat').innerHTML = '<option value="">همه دسته‌ها</option>' + (catRes.data || []).map(x => `<option value="${esc(x.key)}">${esc(x.label)}</option>`).join('');
  $('#scat').value = cat;
  $('#sp').addEventListener('change', e => fillCitySelect($('#sc'), geo.cities, e.target.value));
  $('#sgo').addEventListener('click', () => {
    const qs = new URLSearchParams();
    if ($('#sq').value.trim()) qs.set('q', $('#sq').value.trim());
    if ($('#sp').value) qs.set('p', $('#sp').value);
    if ($('#sc').value) qs.set('c', $('#sc').value);
    if ($('#scat').value) qs.set('cat', $('#scat').value);
    qs.set('sort', $('#ss').value);
    location.hash = '#/search?' + qs;
  });

  let query = requireDb().from('deceased_public').select(PUBLIC_COLS).limit(60);
  if (q) {
    const term = q.replace(/[%,()]/g, ' ').trim();
    if (term) query = query.or(`first_name.ilike.%${term}%,last_name.ilike.%${term}%`);
  }
  if (p) query = query.eq('province_id', p);
  if (c) query = query.eq('city_id', c);
  if (cat) query = query.eq('category', cat);
  if (sort === 'popular') query = query.order('salavat_count', { ascending: false });
  else if (sort === 'death') query = query.order('death_date', { ascending: false });
  else query = query.order('created_at', { ascending: false });

  const { data, error } = await query;
  if (error) throw error;
  const list = sort === 'popular'
    ? [...data].sort((a, b) => (b.salavat_count + b.fatiha_count) - (a.salavat_count + a.fatiha_count))
    : data;
  $('#results').innerHTML = `<p class="hint" style="margin-bottom:.8rem">${list.length} نتیجه</p>` + memorialGrid(list);
}

// ---------- سالگرد درگذشت ----------
async function renderAnniversaries() {
  setView(loader());
  const { data, error } = await requireDb().rpc('get_anniversaries');
  if (error) throw error;
  setView(`
    <section class="section">
      <h1 class="section-title">سالگرد درگذشت عزیزان</h1>
      <p class="hint" style="margin-bottom:1rem">این فهرست به‌صورت خودکار بر اساس تاریخ شمسی امروز به‌روز می‌شود.</p>
      ${memorialGrid(data, { annotated: true })}
    </section>`);
}

// ---------- اعمال عبادی (توضیح) ----------
function renderWorship() {
  setView(`
    <section class="section">
      <h1 class="section-title">اعمال عبادی</h1>
      <div class="glass prose">صلوات و فاتحه برای همه یادبودها فعال است. ثبت‌کننده یادبود می‌تواند این موارد را نیز فعال کند:
قرائت قرآن (با تعیین تعداد صفحات)، آیت‌الکرسی، سوره قدر، سوره یاسین، سوره الرحمن، زیارت عاشورا و نمازهای روزانه.

هر عمل فعال‌شده در صفحه اختصاصی آن یادبود نمایش داده می‌شود و شمارنده مخصوص به خود را دارد.</div>
      <div style="text-align:center;margin-top:1.4rem"><a class="btn btn-gold" href="#/register">ثبت یادبود با این اعمال</a></div>
    </section>`);
}

// ---------- حمایت مالی ----------
async function renderSupport() {
  setView(loader());
  const { data, error } = await requireDb().from('app_settings').select('*').eq('id', 1).single();
  if (error) throw error;
  const s = data || {};
  setView(`
    <section class="section">
      <h1 class="section-title">حمایت از توسعه آخرت</h1>
      <div class="glass support">
        <p>${esc(s.donation_text || 'حمایت‌های مالی شما صرف توسعه، نگهداری و بهبود این سامانه می‌شود. سپاسگزاریم.')}</p>
        ${s.card_number ? `
          <div class="card-number" id="cardNo">${esc(s.card_number)}</div>
          <button class="btn" id="copyCard">کپی شماره کارت</button>` : ''}
        ${s.payment_link ? `<p style="margin-top:1rem"><a class="btn btn-gold" href="${esc(s.payment_link)}" target="_blank" rel="noopener">پرداخت از طریق درگاه</a></p>` : ''}
        ${!s.card_number && !s.payment_link ? '<p class="hint">اطلاعات پرداخت هنوز توسط مدیر تنظیم نشده است.</p>' : ''}
      </div>
    </section>`);
  const btn = $('#copyCard');
  if (btn) btn.addEventListener('click', () => copyText(s.card_number));
}

// ---------- درباره ما (متن از پنل مدیریت + امضای طراح) ----------
async function renderAbout() {
  setView(loader());
  const { data, error } = await requireDb().from('app_settings').select('about_text').eq('id', 1).single();
  if (error) throw error;
  setView(`
    <section class="section">
      <h1 class="section-title">درباره ما</h1>
      <div class="glass prose">${esc(data?.about_text || 'متن این بخش هنوز تنظیم نشده است.')}</div>
      <div style="text-align:center;margin-top:1.4rem">
        <div class="designer-credit">Developer &amp; Designer: Sobhan Sameie</div>
      </div>
    </section>`);
}

function renderGuide() {
  setView(`
    <section class="section"><h1 class="section-title">راهنمای استفاده</h1>
    <div class="glass prose">۱. برای یافتن یادبود، از جستجو با نام یا فیلتر استان و شهر استفاده کنید.
۲. در صفحه هر یادبود، با دکمه‌های «ثبت یک صلوات» و «قرائت فاتحه» مشارکت کنید.
۳. برای ثبت یادبود جدید، فرم «ثبت یادبود متوفی» را کامل کنید؛ یادبود بلافاصله منتشر و لینک اختصاصی آن نمایش داده می‌شود.
۴. لینک هر یادبود را با دکمه «اشتراک‌گذاری» در تلگرام یا واتساپ بفرستید.
۵. با ساختن حساب کاربری می‌توانید بعداً با همان ایمیل وارد شوید و رمز عبورتان را در صورت نیاز بازیابی کنید.</div></section>`);
}

function renderContact() {
  setView(`
    <section class="section"><h1 class="section-title">تماس با ما</h1>
    <div class="glass prose">برای پیشنهاد، گزارش مشکل یا همکاری، از طریق راه‌های ارتباطی منتشرشده توسط مدیر سامانه پیام دهید.</div></section>`);
}

// ---------- نصب به‌عنوان اپ (PWA) ----------
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('service worker:', err));
  });
}
