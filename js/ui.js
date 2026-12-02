// شادروان - ابزارهای مشترک رابط کاربری

import { formatJalali, faNum, requireDb } from './supabase.js';

export const $ = (sel, root = document) => root.querySelector(sel);

export function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

export function toast(message, type = 'ok') {
  const el = $('#toast');
  el.textContent = message;
  el.classList.toggle('error', type === 'error');
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 3200);
}

export function setView(html) {
  const app = $('#app');
  app.innerHTML = html;
  window.scrollTo(0, 0);
}

export function loader() {
  return '<div class="loader" aria-label="در حال بارگذاری"></div>';
}

export function emptyState(text) {
  return `<div class="empty glass">${esc(text)}</div>`;
}

export function memorialUrl(slug) {
  return `${location.origin}${location.pathname}#/memorial/${encodeURIComponent(slug)}`;
}

// کارت یادبود - فقط فیلدهای عمومی (نام پدر هرگز اینجا نیست)
export function memorialCard(m, { annotated = false } = {}) {
  const img = m.image_url
    ? `<img class="portrait" src="${esc(m.image_url)}" alt="${esc(m.first_name)} ${esc(m.last_name)}" loading="lazy" />`
    : `<div class="portrait" aria-hidden="true">✦</div>`;
  return `
    <article class="glass memorial-card">
      ${annotated ? '<span class="badge-ann">سالگرد</span>' : ''}
      ${img}
      <h3>${esc(m.first_name)} ${esc(m.last_name)}</h3>
      <div class="meta">
        تولد: ${formatJalali(m.birth_date)}<br/>
        وفات: ${formatJalali(m.death_date)}<br/>
        ${esc(m.province_name || '')}${m.city_name ? '، ' + esc(m.city_name) : ''}
      </div>
      <div class="counters">
        <span class="pill">صلوات: ${faNum(m.salavat_count)}</span>
        <span class="pill">فاتحه: ${faNum(m.fatiha_count)}</span>
      </div>
      <div class="card-actions">
        <a class="btn btn-small" href="#/memorial/${encodeURIComponent(m.slug)}">مشاهده صفحه یادبود</a>
      </div>
    </article>`;
}

export function memorialGrid(list, opts) {
  if (!list || !list.length) return emptyState('موردی یافت نشد.');
  return `<div class="grid">${list.map(m => memorialCard(m, opts)).join('')}</div>`;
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

// فهرست استان و شهر (برای فیلترها و فرم‌ها)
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
