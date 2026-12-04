// آخرت - ابزارهای مشترک رابط کاربری

import { formatJalali, faNum, requireDb } from './supabase.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// ---------- آیکون‌های یکدست (خطی) ----------
const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICON = {
  home: svg('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>'),
  calendar: svg('<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>'),
  pen: svg('<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>'),
  heart: svg('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>'),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
  menu: svg('<path d="M4 7h16M4 12h16M4 17h10"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  chevron: svg('<path d="m15 6-6 6 6 6"/>'),
  candle: svg('<path d="M12 3c1.5 2 2 3.5 1 5-1 1.5-3 1-3 3"/><rect x="9" y="11" width="6" height="10" rx="1"/>'),
  book: svg('<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 5v16"/>'),
  info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
  help: svg('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5h.01"/>'),
  mail: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'),
  logout: svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>'),
  spark: svg('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>'),
  shield: svg('<path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6z"/>'),
  star: svg('<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8z"/>'),
  person: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="8.5" r="4.2"/><path d="M3.8 21.5c.8-4.6 4-7.2 8.2-7.2s7.4 2.6 8.2 7.2z"/></svg>',  palette: svg('<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.7-.9 1.4-1.9-.4-1.1.3-2.1 1.5-2.1H17a4 4 0 0 0 4-4c0-4.4-4-9-9-9z"/><circle cx="7.5" cy="10.5" r="1.2"/><circle cx="12" cy="7.5" r="1.2"/><circle cx="16.5" cy="10.5" r="1.2"/>'),
  trophy: svg('<path d="M8 4h8v5a4 4 0 0 1-8 0V4z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4"/><path d="M12 13v4M8 20h8M10 17h4"/>'),
  flag: svg('<path d="M5 21V4"/><path d="M5 4h12l-2 4 2 4H5"/>'),
  grid: svg('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
};

// ---------- پیام کوتاه ----------
export function toast(message, type = 'ok') {
  const el = $('#toast');
  el.textContent = message;
  el.classList.toggle('error', type === 'error');
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 3400);
}

export function setView(html) {
  $('#app').innerHTML = html;
  window.scrollTo(0, 0);
}

export function loader() {
  return '<div class="loader" role="status" aria-label="در حال بارگذاری"></div>';
}

export function emptyState(text) {
  return `<div class="glass empty">${esc(text)}</div>`;
}

export function memorialUrl(slug) {
  return `${location.origin}${location.pathname}#/memorial/${encodeURIComponent(slug)}`;
}

function fullName(m) {
  return `${esc(m.first_name)} ${esc(m.last_name)}`;
}

// عنوان احترامی (فقط در موبایل نمایش داده می‌شود؛ در دسکتاپ با CSS پنهان است)
export function honorOf(m) {
  return m.gender === 'female' ? 'مرحومه' : 'مرحوم';
}
function honorSpan(m) {
  return `<span class="m-honor">${honorOf(m)} </span>`;
}

function placeOf(m) {
  return `${esc(m.province_name || '')}${m.city_name ? '، ' + esc(m.city_name) : ''}`;
}

// کارت یادبود: کل کارت لینک است (بدون دکمه جداگانه). نام پدر هرگز اینجا نیست.
export function memorialCard(m, { annotated = false } = {}) {
  const name = esc(fullName(m));
  const photo = m.image_url
    ? `<img class="mc-photo" src="${esc(m.image_url)}" alt="${name}" loading="lazy" decoding="async" />`
    : `<div class="mc-photo mc-photo-empty" aria-hidden="true">${ICON.person}</div>`;
  return `
    <a class="glass memorial-card mcard" href="#/memorial/${encodeURIComponent(m.slug)}" aria-label="مشاهده یادبود ${name}">
      ${annotated ? '<span class="badge-ann">سالگرد</span>' : ''}
      <div class="mc-top">
        ${photo}
        <div class="mc-info">
          <h3 class="card-name">${honorSpan(m)}${name}</h3>
          <div class="card-dates">
            <span>تولد: ${formatJalali(m.birth_date)}</span>
            <span>وفات: ${formatJalali(m.death_date)}</span>
          </div>
          <div class="card-place">${placeOf(m)}</div>
        </div>
      </div>
      <div class="mc-counts">
        <span class="pill">صلوات: ${faNum(m.salavat_count)}</span>
        <span class="pill">فاتحه: ${faNum(m.fatiha_count)}</span>
      </div>
    </a>`;
}

export function memorialGrid(list, opts) {
  if (!list || !list.length) return emptyState('موردی یافت نشد.');
  return `<div class="grid">${list.map(m => memorialCard(m, opts)).join('')}</div>`;
}

// ردیف فشرده سالگرد (در صفحه اصلی)
export function annRow(m) {
  const photo = m.image_url
    ? `<img src="${esc(m.image_url)}" alt="" loading="lazy" decoding="async" />`
    : `<span class="ph" aria-hidden="true">${ICON.person}</span>`;
  return `
    <a class="ann-row" href="#/memorial/${encodeURIComponent(m.slug)}">
      ${photo}
      <span class="ann-info">
        <strong>${honorSpan(m)}${fullName(m)}</strong>
        <small>وفات: ${formatJalali(m.death_date)}</small>
      </span>
      <span class="ann-go" aria-hidden="true">${ICON.chevron}</span>
    </a>`;
}

// فضای تبلیغ: فقط وقتی در config.js فعال شده باشد نمایش داده می‌شود
export function adSlot() {
  const ad = window.SHADVAN_CONFIG?.ADS;
  if (!ad || !ad.enabled || !ad.image) return '';
  const img = `<img src="${esc(ad.image)}" alt="${esc(ad.alt || 'تبلیغات')}" loading="lazy" decoding="async" />`;
  const inner = ad.link
    ? `<a href="${esc(ad.link)}" target="_blank" rel="noopener sponsored">${img}</a>`
    : img;
  return `<aside class="ad-slot" aria-label="تبلیغات"><span class="ad-label">تبلیغات</span>${inner}</aside>`;
}

// کپی لینک با پشتیبانی از مرورگرهای قدیمی
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('کپی شد.');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('کپی شد.'); }
    catch { toast('کپی انجام نشد.', 'error'); }
    ta.remove();
  }
}

// ---------- استان و شهر (از Supabase) ----------
let geoCache = null;
export function clearGeoCache() { geoCache = null; }

export async function loadGeo() {
  if (geoCache) return geoCache;
  const db = requireDb();
  const [{ data: provinces, error: e1 }, { data: cities, error: e2 }] = await Promise.all([
    db.from('provinces').select('id,name').order('name'),
    db.from('cities').select('id,name,province_id').order('name'),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  const result = { provinces: provinces || [], cities: cities || [], empty: !(provinces && provinces.length) };
  // فقط نتیجه‌ی غیرخالی کش می‌شود تا بعد از seed کردن دیتابیس، با رفرش ساده دیده شود
  if (!result.empty) geoCache = result;
  return result;
}

export function fillProvinceSelect(sel, provinces, placeholder = 'همه استان‌ها') {
  sel.innerHTML = `<option value="">${esc(placeholder)}</option>` +
    provinces.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
}

export function fillCitySelect(sel, cities, provinceId, placeholder = 'همه شهرها') {
  const list = provinceId ? cities.filter(c => String(c.province_id) === String(provinceId)) : [];
  sel.innerHTML = `<option value="">${esc(placeholder)}</option>` +
    list.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  sel.disabled = !provinceId;
}

// ---------- حالت روشن / تاریک (انتخاب کاربر در مرورگر ذخیره می‌شود) ----------
const THEME_KEY = 'akhrat-theme';
export function currentTheme() {
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}
export function applyTheme(theme) {
  if (theme === 'light') document.documentElement.setAttribute('data-theme', 'light');
  else document.documentElement.removeAttribute('data-theme');
  const btn = document.getElementById('themeBtn');
  if (btn) {
    const next = theme === 'light' ? 'حالت تاریک' : 'حالت روشن';
    btn.setAttribute('aria-label', 'تغییر به ' + next);
    btn.setAttribute('title', 'تغییر به ' + next);
  }
}
export function toggleTheme() {
  const next = currentTheme() === 'light' ? 'dark' : 'light';
  applyTheme(next);
  try { localStorage.setItem(THEME_KEY, next); } catch { /* مرورگر ذخیره را مجاز نمی‌داند */ }
}
export function initTheme() {
  applyTheme(currentTheme());
}
