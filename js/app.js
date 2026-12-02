// شادروان - مسیریاب و صفحات عمومی

import { supabase, requireDb, dbErrorMessage, formatJalali, clientHash, isConfigured } from './supabase.js';
import { $, esc, setView, loader, emptyState, memorialGrid, toast, loadGeo, fillProvinceSelect, fillCitySelect, copyText } from './ui.js';
import { renderMemorial } from './memorial.js';
import { renderRegister } from './register.js';
import { renderAdmin } from './admin.js';

const PUBLIC_COLS = 'id,slug,first_name,last_name,gender,birth_date,death_date,province_id,city_id,image_url,memorial_text,salavat_count,fatiha_count,province_name,city_name,created_at';

// ---------- منو ----------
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

function markActiveRoute(route) {
  document.querySelectorAll('#drawerNav a').forEach(a => {
    a.classList.toggle('active', a.dataset.route === route);
  });
}

// ---------- مسیرها ----------
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs = ''] = raw.split('?');
  return { path: path.replace(/\/$/, ''), params: new URLSearchParams(qs) };
}

async function route() {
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
    if (r === 'about') return await renderStatic('درباره ما', 'about_text');
    if (r === 'guide') return renderGuide();
    if (r === 'contact') return renderContact();
    if (r === 'admin') return await renderAdmin();
    return setView(emptyState('صفحه پیدا نشد.'));
  } catch (err) {
    console.error(err);
    setView(`<div class="glass empty">${esc(dbErrorMessage(err))}</div>`);
  }
}
window.addEventListener('hashchange', route);
route(); // ماژول‌ها پس از پارس شدن DOM اجرا می‌شوند

// ---------- صفحه اصلی ----------
async function renderHome() {
  setView(loader());
  const db = requireDb();
  const [{ data: latest, error: e1 }, { data: popular, error: e2 }, ann, geo] = await Promise.all([
    db.from('deceased_public').select(PUBLIC_COLS).order('created_at', { ascending: false }).limit(6),
    db.from('deceased_public').select(PUBLIC_COLS).order('salavat_count', { ascending: false }).limit(6),
    db.rpc('get_anniversaries'),
    loadGeo(),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  const annList = ann.error ? [] : (ann.data || []);

  setView(`
    <section class="hero">
      <h1>شادروان</h1>
      <p>سامانه‌ای برای یادِ عزیزانِ رفته؛ جایی برای ثبت صلوات، فاتحه، قرآن و دعا، و سهیم‌شدن دیگران در آن.</p>
      <div class="glass search-box" role="search">
        <div class="field"><label for="hq">نام یا نام خانوادگی</label>
          <input id="hq" class="input" placeholder="مثلاً: علی رضایی" /></div>
        <div class="field"><label for="hp">استان</label>
          <select id="hp" class="select"></select></div>
        <div class="field"><label for="hc">شهر</label>
          <select id="hc" class="select" disabled></select></div>
        <button class="btn btn-gold" id="hgo">جستجو</button>
      </div>
    </section>

    ${annList.length ? `
    <section class="section">
      <h2 class="section-title">سالگرد درگذشت عزیزان <small>امروز</small></h2>
      ${memorialGrid(annList, { annotated: true })}
    </section>` : ''}

    <section class="section">
      <h2 class="section-title">جدیدترین یادبودها</h2>
      ${memorialGrid(latest)}
    </section>

    <section class="section">
      <h2 class="section-title">یادبودهای پربازدید <small>بیشترین صلوات</small></h2>
      ${memorialGrid(popular)}
    </section>

    <section class="section glass support" style="padding:2rem">
      <h2 class="section-title" style="justify-content:center">یک یادبود تازه ثبت کنید</h2>
      <p class="hint">نام و تاریخ‌های عزیزتان را ثبت کنید تا لینک اختصاصی یادبودشان ساخته شود.</p>
      <a class="btn btn-gold" href="#/register">ثبت یادبود جدید</a>
    </section>

    <section class="section glass support">
      <h2 class="section-title" style="justify-content:center">حمایت از توسعه شادروان</h2>
      <p class="hint">برای توسعه و نگهداری سامانه، <a href="#/support">اینجا</a> را ببینید.</p>
    </section>`);

  fillProvinceSelect($('#hp'), geo.provinces);
  $('#hp').addEventListener('change', e => fillCitySelect($('#hc'), geo.cities, e.target.value));
  fillCitySelect($('#hc'), geo.cities, null);
  $('#hgo').addEventListener('click', () => {
    const q = new URLSearchParams();
    if ($('#hq').value.trim()) q.set('q', $('#hq').value.trim());
    if ($('#hp').value) q.set('p', $('#hp').value);
    if ($('#hc').value) q.set('c', $('#hc').value);
    location.hash = '#/search' + (q.toString() ? '?' + q : '');
  });
}

// ---------- جستجو و فیلتر ----------
async function renderSearch(params) {
  setView(loader());
  const geo = await loadGeo();
  const q = params.get('q') || '';
  const p = params.get('p') || '';
  const c = params.get('c') || '';
  const sort = params.get('sort') || 'new';

  setView(`
    <section class="section">
      <h1 class="section-title">جستجوی متوفیان</h1>
      <div class="glass search-box" style="margin:0 0 1.2rem">
        <div class="field"><label for="sq">نام یا نام خانوادگی</label>
          <input id="sq" class="input" value="${esc(q)}" /></div>
        <div class="field"><label for="sp">استان</label><select id="sp" class="select"></select></div>
        <div class="field"><label for="sc">شهر</label><select id="sc" class="select"></select></div>
        <div class="field"><label for="ss">مرتب‌سازی</label>
          <select id="ss" class="select">
            <option value="new" ${sort === 'new' ? 'selected' : ''}>جدیدترین</option>
            <option value="popular" ${sort === 'popular' ? 'selected' : ''}>بیشترین مشارکت</option>
            <option value="death" ${sort === 'death' ? 'selected' : ''}>تاریخ وفات (جدیدتر)</option>
          </select></div>
        <button class="btn btn-gold" id="sgo">اعمال جستجو</button>
      </div>
      <div id="results">${loader()}</div>
    </section>`);

  fillProvinceSelect($('#sp'), geo.provinces);
  $('#sp').value = p;
  fillCitySelect($('#sc'), geo.cities, p, 'همه شهرها');
  $('#sc').value = c;
  $('#sp').addEventListener('change', e => fillCitySelect($('#sc'), geo.cities, e.target.value));
  $('#sgo').addEventListener('click', () => {
    const qs = new URLSearchParams();
    if ($('#sq').value.trim()) qs.set('q', $('#sq').value.trim());
    if ($('#sp').value) qs.set('p', $('#sp').value);
    if ($('#sc').value) qs.set('c', $('#sc').value);
    qs.set('sort', $('#ss').value);
    location.hash = '#/search?' + qs;
  });

  let query = requireDb().from('deceased_public').select(PUBLIC_COLS).limit(60);
  if (q) {
    const term = q.replace(/[%,()]/g, ' ').trim();
    query = query.or(`first_name.ilike.%${term}%,last_name.ilike.%${term}%`);
  }
  if (p) query = query.eq('province_id', p);
  if (c) query = query.eq('city_id', c);
  if (sort === 'popular') query = query.order('salavat_count', { ascending: false });
  else if (sort === 'death') query = query.order('death_date', { ascending: false });
  else query = query.order('created_at', { ascending: false });

  const { data, error } = await query;
  if (error) throw error;
  const list = sort === 'popular'
    ? [...data].sort((a, b) => (b.salavat_count + b.fatiha_count) - (a.salavat_count + a.fatiha_count))
    : data;
  $('#results').innerHTML = `<p class="hint">${list.length} نتیجه</p>` + memorialGrid(list);
}

// ---------- سالگرد درگذشت ----------
async function renderAnniversaries() {
  setView(loader());
  const { data, error } = await requireDb().rpc('get_anniversaries');
  if (error) throw error;
  setView(`
    <section class="section">
      <h1 class="section-title">سالگرد درگذشت عزیزان</h1>
      <p class="hint">این فهرست به‌صورت خودکار بر اساس تاریخ شمسی روز جاری به‌روز می‌شود.</p>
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
      <h1 class="section-title">حمایت از توسعه شادروان</h1>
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

// ---------- صفحات متنی ----------
async function renderStatic(title, field) {
  setView(loader());
  const { data, error } = await requireDb().from('app_settings').select(field).eq('id', 1).single();
  if (error) throw error;
  setView(`<section class="section"><h1 class="section-title">${esc(title)}</h1>
    <div class="glass prose">${esc(data?.[field] || 'متن این بخش هنوز تنظیم نشده است.')}</div></section>`);
}

function renderGuide() {
  setView(`
    <section class="section"><h1 class="section-title">راهنمای استفاده</h1>
    <div class="glass prose">۱. برای یافتن یادبود، از جستجو با نام یا فیلتر استان و شهر استفاده کنید.
۲. در صفحه هر یادبود، با دکمه‌های «ثبت یک صلوات» و «قرائت فاتحه» مشارکت کنید.
۳. برای ثبت یادبود جدید، فرم «ثبت یادبود متوفی» را کامل کنید؛ پس از تأیید مدیر، صفحه منتشر می‌شود.
۴. لینک هر یادبود را می‌توانید با دکمه «اشتراک‌گذاری» در تلگرام یا واتساپ بفرستید.</div></section>`);
}

function renderContact() {
  setView(`
    <section class="section"><h1 class="section-title">تماس با ما</h1>
    <div class="glass prose">برای پیشنهاد، گزارش مشکل یا همکاری، از طریق راه‌های ارتباطی منتشرشده توسط مدیر سامانه پیام دهید.</div></section>`);
}
