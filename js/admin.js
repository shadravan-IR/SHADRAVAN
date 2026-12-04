// آخرت - پنل مدیریت
// احراز هویت با Supabase Auth. دسترسی نهایی را پایگاه داده (is_admin و RLS) کنترل می‌کند؛
// بررسی‌های فرانت‌اند فقط برای تجربه کاربری است.

import { requireDb, dbErrorMessage, formatJalali, faNum } from './supabase.js';
import { $, esc, setView, loader, toast, loadGeo, clearGeoCache } from './ui.js';

export async function renderAdmin() {
  setView(loader());
  const db = requireDb();
  const { data: { session } } = await db.auth.getSession();

  if (!session) return renderLogin();

  const { data: profile, error } = await db.from('profiles').select('role').eq('id', session.user.id).maybeSingle();
  if (error) throw error;
  if (!profile || profile.role !== 'admin') {
    setView(`<div class="glass form-wrap"><h2 class="section-title">دسترسی محدود</h2>
      <p>این حساب مدیر نیست.</p>
      <button class="btn" id="logoutBtn">خروج</button></div>`);
    $('#logoutBtn').addEventListener('click', async () => { await db.auth.signOut(); renderAdmin(); });
    return;
  }
  return renderDashboard(session);
}

// محدودیت تلاش برای ورود مدیر (در مرورگر). امنیت اصلی با محدودیت نرخ خود Supabase Auth است.
const THR_KEY = 'shadvan_admin_throttle';
function readThrottle() {
  try { return JSON.parse(localStorage.getItem(THR_KEY)) || { fails: 0, until: 0 }; }
  catch { return { fails: 0, until: 0 }; }
}
function writeThrottle(v) {
  try { localStorage.setItem(THR_KEY, JSON.stringify(v)); } catch { /* حافظه در دسترس نیست */ }
}
// از تلاش سوم به بعد، هر خطا تأخیر بیشتری دارد (حداکثر ۱۵ دقیقه)
function lockSeconds(fails) {
  return fails < 3 ? 0 : Math.min(5 * 2 ** (fails - 3), 900);
}

function renderLogin() {
  setView(`
    <section class="section">
      <div class="auth-wrap">
        <form class="glass auth-card" id="loginForm" novalidate>
          <div class="auth-brand">
            <h1>ورود مدیر</h1>
          </div>
          <p class="hint" style="text-align:center">این صفحه فقط برای مدیر سامانه است.</p>
          <div class="auth-form" style="margin-top:1rem">
            <div class="field"><label for="em">ایمیل مدیر</label>
              <input class="input" id="em" type="email" dir="ltr" required autocomplete="username" /></div>
            <div class="field"><label for="pw">رمز عبور</label>
              <input class="input" id="pw" type="password" dir="ltr" required autocomplete="current-password" /></div>
            <p class="hint" id="thrMsg" role="status" style="min-height:1.4em"></p>
            <button class="btn btn-gold btn-block" type="submit" id="loginBtn">ورود</button>
          </div>
        </form>
      </div>
    </section>`);

  const showWait = () => {
    const left = Math.ceil((readThrottle().until - Date.now()) / 1000);
    if (left > 0) $('#thrMsg').textContent = `برای امنیت، ${left} ثانیه دیگر دوباره تلاش کنید.`;
    return left;
  };
  showWait();

  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const left = showWait();
    if (left > 0) return;
    const btn = $('#loginBtn');
    btn.disabled = true;
    const { error } = await requireDb().auth.signInWithPassword({
      email: $('#em').value.trim(),
      password: $('#pw').value,
    });
    btn.disabled = false;
    if (error) {
      const fails = readThrottle().fails + 1;
      const wait = lockSeconds(fails);
      writeThrottle({ fails, until: Date.now() + wait * 1000 });
      toast('ایمیل یا رمز عبور نادرست است.', 'error');
      showWait();
      return;
    }
    writeThrottle({ fails: 0, until: 0 });
    renderAdmin();
  });
}

const TABS = [
  ['pending', 'در انتظار تأیید'],
  ['all', 'همه یادبودها'],
  ['stats', 'آمار'],
  ['settings', 'حمایت مالی و متن‌ها'],
  ['geo', 'استان و شهر'],
  ['reports', 'گزارش‌های تخلف'],
  ['deletions', 'درخواست‌های حذف'],
  ['categories', 'دسته‌بندی‌ها'],
  ['logs', 'گزارش اقدامات'],
];

let adminCounts = {};
const badgeFor = k => {
  const n = { pending: adminCounts.pending, reports: adminCounts.reports, deletions: adminCounts.deletions }[k];
  return n ? ` <span class="new-badge" aria-label="${faNum(n)} مورد جدید">${faNum(n)}</span>` : '';
};

// فیلتر زنده‌ی جدول با متن جستجو (بدون رفت‌وبرگشت به سرور)
function liveFilter(body, inputId) {
  const inp = body.querySelector(`#${inputId}`);
  inp?.addEventListener('input', () => {
    const q = inp.value.trim();
    body.querySelectorAll('.tbl tbody tr').forEach(tr => { tr.hidden = !!q && !tr.textContent.includes(q); });
  });
}

async function renderDashboard(session) {
  const tab = sessionStorage.getItem('shadvan_admin_tab') || 'pending';
  try {
    const { data } = await requireDb().rpc('admin_counts');
    adminCounts = data || {};
  } catch (_) { adminCounts = {}; }
  setView(`
    <section class="admin-wrap">
      <div class="glass form-wrap" style="max-width:none">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:.6rem">
          <h1 class="section-title" style="margin:0">پنل مدیریت آخرت</h1>
          <button class="btn btn-small" id="logoutBtn">خروج</button>
        </div>
        <div class="tabs" style="margin-top:1rem">
          ${TABS.map(([k, label]) => `<button class="tab ${k === tab ? 'active' : ''}" data-tab="${k}">${label}${badgeFor(k)}</button>`).join('')}
        </div>
        <div id="adminBody">${loader()}</div>
      </div>
    </section>`);

  $('#logoutBtn').addEventListener('click', async () => { await requireDb().auth.signOut(); renderAdmin(); });
  document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => {
    sessionStorage.setItem('shadvan_admin_tab', b.dataset.tab);
    renderDashboard(session);
  }));

  const body = $('#adminBody');
  try {
    if (tab === 'pending') await tabMemorials(body, 'pending');
    if (tab === 'all') await tabMemorials(body, 'all');
    if (tab === 'stats') await tabStats(body);
    if (tab === 'settings') await tabSettings(body);
    if (tab === 'geo') await tabGeo(body);
    if (tab === 'reports') await tabReports(body);
    if (tab === 'deletions') await tabDeletions(body);
    if (tab === 'categories') await tabCategories(body);
    if (tab === 'logs') await tabLogs(body);
  } catch (err) {
    console.error(err);
    body.innerHTML = `<p class="hint">${esc(dbErrorMessage(err))}</p>`;
  }
}

// ---------- یادبودها (نام پدر و تلفن ثبت‌کننده فقط برای مدیر) ----------
async function tabMemorials(body, filter) {
  const db = requireDb();
  const [listRes, geo, surRes, catRes] = await Promise.all([
    db.rpc('admin_list_deceased'),
    loadGeo(),
    db.from('memorial_surahs').select('deceased_id,surah_no').order('surah_no'),
    db.from('app_categories').select('key,label').order('sort'),
  ]);
  if (listRes.error) throw listRes.error;
  const data = listRes.data || [];
  const cats = catRes.data || [];
  const provName = Object.fromEntries(geo.provinces.map(p => [p.id, p.name]));
  const cityName = Object.fromEntries(geo.cities.map(c => [c.id, c.name]));
  const catName = Object.fromEntries(cats.map(c => [c.key, c.label]));
  const surahsBy = {};
  for (const r of (surRes.data || [])) (surahsBy[r.deceased_id] ||= []).push(r.surah_no);

  let q = '';
  let cat = '';
  const listed = () => data.filter(m =>
    (filter === 'all' || m.status === 'pending') &&
    (!cat || m.category === cat) &&
    (!q || `${m.first_name} ${m.last_name}`.includes(q)));

  const rowHtml = m => {
    const burial = [m.burial_section, m.burial_row, m.burial_grave].filter(Boolean).join(' / ');
    const catOpts = cats.map(c => `<option value="${esc(c.key)}" ${c.key === m.category ? 'selected' : ''}>${esc(c.label)}</option>`).join('');
    const surahs = (surahsBy[m.id] || []).map(n =>
      `<span class="pill">${n} <button class="surah-x" type="button" data-rm-surah="${m.id}|${n}" aria-label="حذف سوره ${n}">×</button></span>`).join(' ');
    return `
      <tr>
        <td>${esc(m.first_name)} ${esc(m.last_name)}${m.status === 'pending' ? ' <span class="new-badge">جدید</span>' : ''}<br/><a class="hint" href="#/memorial/${encodeURIComponent(m.slug)}">لینک یادبود</a></td>
        <td>${esc(m.father_name)}</td>
        <td dir="ltr">${esc(m.submitter_phone || '—')}</td>
        <td>${formatJalali(m.birth_date)}</td>
        <td>${formatJalali(m.death_date)}</td>
        <td>${esc(provName[m.province_id] || '')} / ${esc(cityName[m.city_id] || '')}</td>
        <td><select class="select" data-cat="${m.id}" aria-label="دسته‌بندی">${catOpts}</select></td>
        <td>${esc(burial) || '—'}</td>
        <td style="white-space:normal">${surahs || '—'}</td>
        <td>${faNum(m.salavat_count)}</td>
        <td>${faNum(m.fatiha_count)}</td>
        <td>${statusLabel(m.status)}</td>
        <td style="white-space:normal">
          ${m.status !== 'approved' ? `<button class="btn btn-small" data-set="${m.id}" data-status="approved">تأیید</button>` : ''}
          ${m.status !== 'rejected' ? `<button class="btn btn-small" data-set="${m.id}" data-status="rejected">رد</button>` : ''}
          <button class="btn btn-small" data-edit-toggle="${m.id}">ویرایش</button>
          <button class="btn btn-small" data-bur-toggle="${m.id}">محل دفن</button>
          <button class="btn btn-small" data-del="${m.id}">حذف</button>
        </td>
      </tr>
      <tr data-sub="${m.id}" hidden>
        <td colspan="13">
          <div class="burial-inputs admin-bur">
            <input class="input" data-bs="${m.id}" value="${esc(m.burial_section || '')}" placeholder="قطعه" maxlength="20" aria-label="قطعه" />
            <input class="input" data-br="${m.id}" value="${esc(m.burial_row || '')}" placeholder="ردیف" maxlength="20" aria-label="ردیف" />
            <input class="input" data-bg="${m.id}" value="${esc(m.burial_grave || '')}" placeholder="شماره قبر" maxlength="20" aria-label="شماره قبر" />
            <button class="btn btn-small" type="button" data-bur-save="${m.id}">ذخیره محل دفن</button>
          </div>
        </td>
      </tr>
      <tr data-esub="${m.id}" hidden>
        <td colspan="13">
          <div class="form-grid admin-edit">
            <div class="field"><label for="e_fn_${m.id}">نام</label><input class="input" id="e_fn_${m.id}" data-e="fn-${m.id}" value="${esc(m.first_name || '')}" maxlength="100" /></div>
            <div class="field"><label for="e_ln_${m.id}">نام خانوادگی</label><input class="input" id="e_ln_${m.id}" data-e="ln-${m.id}" value="${esc(m.last_name || '')}" maxlength="100" /></div>
            <div class="field"><label for="e_gn_${m.id}">جنسیت</label>
              <select class="select" id="e_gn_${m.id}" data-e="gn-${m.id}">
                <option value="male" ${m.gender === 'male' ? 'selected' : ''}>آقا</option>
                <option value="female" ${m.gender === 'female' ? 'selected' : ''}>خانم</option>
              </select></div>
            <div class="field"><label for="e_st_${m.id}">وضعیت</label>
              <select class="select" id="e_st_${m.id}" data-e="st-${m.id}">
                <option value="pending" ${m.status === 'pending' ? 'selected' : ''}>در انتظار</option>
                <option value="approved" ${m.status === 'approved' ? 'selected' : ''}>تأییدشده</option>
                <option value="rejected" ${m.status === 'rejected' ? 'selected' : ''}>ردشده</option>
              </select></div>
            <div class="field"><label for="e_cat_${m.id}">دسته‌بندی</label>
              <select class="select" id="e_cat_${m.id}" data-e="cat-${m.id}">${catOpts}</select></div>
            ${'memorial_text' in m ? `<div class="field full"><label for="e_txt_${m.id}">متن یادبود</label>
              <textarea class="input" id="e_txt_${m.id}" data-e="txt-${m.id}" maxlength="2000">${esc(m.memorial_text || '')}</textarea></div>` : ''}
            <div class="form-actions"><button class="btn btn-small" type="button" data-edit-save="${m.id}">ذخیره ویرایش</button></div>
          </div>
        </td>
      </tr>`;
  };

  body.innerHTML = `
    <div class="amount-row" style="margin:.9rem 0">
      <input class="input" id="admQ" type="search" placeholder="جستجوی نام…" aria-label="جستجوی نام" style="max-width:260px" />
      <select class="select" id="admCat" aria-label="فیلتر دسته‌بندی" style="max-width:240px">
        <option value="">همه دسته‌ها</option>
        ${cats.map(c => `<option value="${esc(c.key)}">${esc(c.label)}</option>`).join('')}
      </select>
    </div>
    <p class="hint" id="admCount"></p>
    <div class="table-wrap"><table class="tbl">
      <thead><tr>
        <th>نام</th><th>نام پدر</th><th>تلفن ثبت‌کننده</th><th>تولد</th><th>وفات</th><th>استان / شهر</th>
        <th>دسته‌بندی</th><th>محل دفن</th><th>سوره‌ها</th><th>صلوات</th><th>فاتحه</th><th>وضعیت</th><th>عملیات</th>
      </tr></thead>
      <tbody id="admRows"></tbody>
    </table></div>`;

  const drawRows = () => {
    const rows = listed();
    $('#admCount').textContent = `${faNum(rows.length)} مورد`;
    $('#admRows').innerHTML = rows.length ? rows.map(rowHtml).join('')
      : '<tr><td colspan="13" class="hint">موردی برای نمایش نیست.</td></tr>';
    bindRows();
  };
  const reload = () => tabMemorials(body, filter);

  const bindEdit = () => {
    body.querySelectorAll('[data-edit-toggle]').forEach(b => b.addEventListener('click', () => {
      const row = body.querySelector(`[data-esub="${b.dataset.editToggle}"]`);
      if (row) row.hidden = !row.hidden;
    }));
    body.querySelectorAll('[data-edit-save]').forEach(b => b.addEventListener('click', async () => {
      const id = b.dataset.editSave;
      const v = key => body.querySelector(`[data-e="${key}-${id}"]`)?.value ?? '';
      const m = data.find(x => x.id === id) || {};
      const payload = {
        first_name: v('fn').trim(), last_name: v('ln').trim(),
        gender: v('gn'), status: v('st'), category: v('cat'),
      };
      if ('memorial_text' in m) payload.memorial_text = v('txt').trim();
      if (!payload.first_name || !payload.last_name) return toast('نام و نام خانوادگی الزامی است.', 'error');
      b.disabled = true;
      const { error: e } = await requireDb().rpc('admin_update_deceased', { p_id: id, p: payload });
      b.disabled = false;
      if (e) return toast(dbErrorMessage(e), 'error');
      toast('یادبود ویرایش شد.');
      reload();
    }));
  };

  const bindRows = () => {
    bindEdit();
    body.querySelectorAll('[data-set]').forEach(b => b.addEventListener('click', async () => {
      const { error: e } = await requireDb().rpc('admin_set_status', { p_id: b.dataset.set, p_status: b.dataset.status });
      if (e) return toast(dbErrorMessage(e), 'error');
      toast('وضعیت به‌روز شد.');
      reload();
    }));
    body.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
      if (!confirm('این یادبود و همه مشارکت‌ها و درخواست‌های وابسته‌اش حذف شود؟ این کار برگشت‌پذیر نیست.')) return;
      const { error: e } = await requireDb().rpc('admin_delete_deceased', { p_id: b.dataset.del });
      if (e) return toast(dbErrorMessage(e), 'error');
      toast('حذف شد.');
      reload();
    }));
    body.querySelectorAll('[data-cat]').forEach(sel => sel.addEventListener('change', async () => {
      const { error: e } = await requireDb().rpc('admin_set_category', { p_id: sel.dataset.cat, p_category: sel.value });
      if (e) return toast(dbErrorMessage(e), 'error');
      toast('دسته‌بندی ذخیره شد.');
    }));
    body.querySelectorAll('[data-bur-toggle]').forEach(b => b.addEventListener('click', () => {
      const row = body.querySelector(`tr[data-sub="${b.dataset.burToggle}"]`);
      if (row) row.hidden = !row.hidden;
    }));
    body.querySelectorAll('[data-bur-save]').forEach(b => b.addEventListener('click', async () => {
      const id = b.dataset.burSave;
      const { error: e } = await requireDb().rpc('admin_update_burial', {
        p_id: id,
        p_section: body.querySelector(`[data-bs="${id}"]`).value.trim() || null,
        p_row: body.querySelector(`[data-br="${id}"]`).value.trim() || null,
        p_grave: body.querySelector(`[data-bg="${id}"]`).value.trim() || null,
      });
      if (e) return toast(dbErrorMessage(e), 'error');
      toast('محل دفن ذخیره شد.');
      reload();
    }));
    body.querySelectorAll('[data-rm-surah]').forEach(b => b.addEventListener('click', async () => {
      const [id, n] = b.dataset.rmSurah.split('|');
      if (!confirm(`سوره ${n} از این یادبود حذف شود؟`)) return;
      const { error: e } = await requireDb().rpc('admin_remove_surah', { p_deceased: id, p_surah: Number(n) });
      if (e) return toast(dbErrorMessage(e), 'error');
      toast('سوره حذف شد.');
      reload();
    }));
  };

  body.querySelector('#admQ').addEventListener('input', e => { q = e.target.value.trim(); drawRows(); });
  body.querySelector('#admCat').addEventListener('change', e => { cat = e.target.value; drawRows(); });
  drawRows();
}

// ---------- گزارش‌های تخلف ----------
async function tabReports(body) {
  const { data, error } = await requireDb().rpc('admin_list_reports');
  if (error) throw error;
  const rows = data || [];
  const st = { pending: 'در انتظار', resolved: 'بررسی شد', dismissed: 'رد شد' };
  body.innerHTML = `
    <p class="hint">${faNum(rows.length)} گزارش</p>
    <input class="input" id="repQ" type="search" placeholder="جستجو در گزارش‌ها…" aria-label="جستجو در گزارش‌ها" style="max-width:300px;margin-bottom:.8rem" />
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>یادبود</th><th>علت</th><th>توضیح</th><th>وضعیت</th><th>تاریخ</th><th>عملیات</th></tr></thead>
      <tbody>${rows.length ? rows.map(r => `
        <tr>
          <td><a href="#/memorial/${encodeURIComponent(r.slug)}">${esc(r.first_name)} ${esc(r.last_name)}</a></td>
          <td>${esc(r.reason)}</td>
          <td style="white-space:normal">${esc(r.details || '—')}</td>
          <td>${st[r.status] || esc(r.status)}</td>
          <td>${formatJalali(r.created_at)}</td>
          <td>${r.status === 'pending'
            ? `<button class="btn btn-small" data-rep="${r.id}" data-st="resolved">بررسی شد</button>
               <button class="btn btn-small" data-rep="${r.id}" data-st="dismissed">رد گزارش</button>
               <button class="btn btn-small" data-hide="${r.id}">پنهان‌سازی یادبود</button>` : '—'}</td>
        </tr>`).join('') : '<tr><td colspan="6" class="hint">گزارشی ثبت نشده است.</td></tr>'}</tbody>
    </table></div>`;
  body.querySelectorAll('[data-rep]').forEach(b => b.addEventListener('click', async () => {
    const { error: e } = await requireDb().rpc('admin_resolve_report', { p_id: Number(b.dataset.rep), p_status: b.dataset.st });
    if (e) return toast(dbErrorMessage(e), 'error');
    toast('ثبت شد.');
    tabReports(body);
  }));
  body.querySelectorAll('[data-hide]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('یادبود از سایت پنهان شود؟ (از تب «همه یادبودها» قابل بازگردانی است)')) return;
    const { error: e } = await requireDb().rpc('admin_hide_reported', { p_id: Number(b.dataset.hide) });
    if (e) return toast(dbErrorMessage(e), 'error');
    toast('یادبود پنهان شد.');
    tabReports(body);
  }));
  liveFilter(body, 'repQ');
}

// ---------- درخواست‌های حذف ----------
async function tabDeletions(body) {
  const { data, error } = await requireDb().rpc('admin_list_deletion_requests');
  if (error) throw error;
  const rows = data || [];
  const st = { pending: 'در انتظار', approved: 'حذف شد', rejected: 'رد شد' };
  body.innerHTML = `
    <p class="hint">${faNum(rows.length)} درخواست. حذف فقط با تأیید شما انجام می‌شود.</p>
    <input class="input" id="delQ" type="search" placeholder="جستجو در درخواست‌ها…" aria-label="جستجو در درخواست‌ها" style="max-width:300px;margin-bottom:.8rem" />
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>یادبود</th><th>تلفن درخواست‌دهنده</th><th>توضیح</th><th>وضعیت</th><th>تاریخ</th><th>عملیات</th></tr></thead>
      <tbody>${rows.length ? rows.map(r => `
        <tr>
          <td><a href="#/memorial/${encodeURIComponent(r.slug)}">${esc(r.first_name)} ${esc(r.last_name)}</a></td>
          <td dir="ltr">${esc(r.requester_phone)}</td>
          <td style="white-space:normal">${esc(r.reason || '—')}</td>
          <td>${st[r.status] || esc(r.status)}</td>
          <td>${formatJalali(r.created_at)}</td>
          <td>${r.status === 'pending'
            ? `<button class="btn btn-small" data-del-req="${r.id}" data-approve="1">تأیید و حذف یادبود</button>
               <button class="btn btn-small" data-del-req="${r.id}" data-approve="0">رد درخواست</button>` : '—'}</td>
        </tr>`).join('') : '<tr><td colspan="6" class="hint">درخواستی ثبت نشده است.</td></tr>'}</tbody>
    </table></div>`;
  body.querySelectorAll('[data-del-req]').forEach(b => b.addEventListener('click', async () => {
    const approve = b.dataset.approve === '1';
    if (approve && !confirm('یادبود و همه داده‌های وابسته حذف شود؟ این کار برگشت‌پذیر نیست.')) return;
    const { error: e } = await requireDb().rpc('admin_resolve_deletion', { p_id: Number(b.dataset.delReq), p_approve: approve });
    if (e) return toast(dbErrorMessage(e), 'error');
    toast(approve ? 'یادبود حذف شد.' : 'درخواست رد شد.');
    tabDeletions(body);
  }));
  liveFilter(body, 'delQ');
}

// ---------- دسته‌بندی‌ها (برچسب، ترتیب، نمایش) ----------
async function tabCategories(body) {
  const { data, error } = await requireDb().from('app_categories').select('key,label,sort,active').order('sort');
  if (error) throw error;
  body.innerHTML = `
    <p class="hint">کاشی «یادبودهای موجود» همیشه نمایش داده می‌شود و در این فهرست نیست. دسته‌های غیرفعال از صفحه اصلی پنهان می‌شوند.</p>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>کلید</th><th>عنوان</th><th>ترتیب</th><th>فعال</th><th>ذخیره</th></tr></thead>
      <tbody>${(data || []).map(c => `
        <tr>
          <td dir="ltr">${esc(c.key)}</td>
          <td><input class="input" data-lbl="${esc(c.key)}" value="${esc(c.label)}" maxlength="60" /></td>
          <td><input class="input" type="number" min="0" max="99" data-sort="${esc(c.key)}" value="${c.sort}" style="width:90px" /></td>
          <td><input type="checkbox" data-act="${esc(c.key)}" ${c.active ? 'checked' : ''} /></td>
          <td><button class="btn btn-small" data-cat-save="${esc(c.key)}">ذخیره</button></td>
        </tr>`).join('')}</tbody>
    </table></div>`;
  body.querySelectorAll('[data-cat-save]').forEach(b => b.addEventListener('click', async () => {
    const key = b.dataset.catSave;
    const { error: e } = await requireDb().rpc('admin_update_category', {
      p_key: key,
      p_label: body.querySelector(`[data-lbl="${key}"]`).value.trim(),
      p_sort: Number(body.querySelector(`[data-sort="${key}"]`).value),
      p_active: body.querySelector(`[data-act="${key}"]`).checked,
    });
    if (e) return toast(dbErrorMessage(e), 'error');
    toast('ذخیره شد.');
  }));
}

// ---------- گزارش اقدامات مدیریت ----------
async function tabLogs(body) {
  const { data, error } = await requireDb().rpc('admin_list_logs', { p_limit: 200 });
  if (error) throw error;
  const rows = data || [];
  const act = {
    memorial_deleted: 'حذف یادبود', deletion_approved: 'تأیید حذف', deletion_rejected: 'رد درخواست حذف',
    report_resolved: 'بررسی گزارش', report_dismissed: 'رد گزارش', burial_updated: 'ویرایش محل دفن',
    category_changed: 'تغییر دسته‌بندی', surah_removed: 'حذف سوره', category_updated: 'ویرایش دسته‌بندی',
  };
  body.innerHTML = `
    <p class="hint">${faNum(rows.length)} رویداد (آخرین ۲۰۰ مورد)</p>
    <input class="input" id="logQ" type="search" placeholder="جستجو در گزارش اقدامات…" aria-label="جستجو در گزارش اقدامات" style="max-width:300px;margin-bottom:.8rem" />
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>زمان</th><th>اقدام</th><th>هدف</th><th>جزئیات</th></tr></thead>
      <tbody>${rows.length ? rows.map(r => `
        <tr>
          <td>${formatJalali(r.created_at)}</td>
          <td>${esc(act[r.action] || r.action)}</td>
          <td dir="ltr">${esc(r.target || '—')}</td>
          <td dir="ltr" style="white-space:normal">${esc(r.details ? JSON.stringify(r.details) : '—')}</td>
        </tr>`).join('') : '<tr><td colspan="4" class="hint">رویدادی ثبت نشده است.</td></tr>'}</tbody>
    </table></div>`;
  liveFilter(body, 'logQ');
}

function statusLabel(s) {
  return { pending: 'در انتظار', approved: 'تأییدشده', rejected: 'ردشده' }[s] || s;
}

// ---------- آمار ----------
async function tabStats(body) {
  const { data, error } = await requireDb().rpc('admin_stats');
  if (error) throw error;
  const items = [
    ['یادبودهای منتشرشده', data.memorials], ['در انتظار تأیید', data.pending],
    ['مجموع صلوات', data.salavat], ['مجموع فاتحه', data.fatiha], ['مجموع صفحات قرآن', data.quran_pages],
  ];
  body.innerHTML = `<div class="stat-grid">${items.map(([l, v]) =>
    `<div class="glass stat"><div class="num">${faNum(v)}</div><div class="hint">${l}</div></div>`).join('')}</div>`;
}

// ---------- تنظیمات حمایت مالی و متن‌ها ----------
async function tabSettings(body) {
  const { data, error } = await requireDb().from('app_settings').select('*').eq('id', 1).single();
  if (error) throw error;
  body.innerHTML = `
    <form id="setForm" class="form-grid" style="margin-top:1rem">
      <div class="field full"><label for="s_don">متن حمایت مالی</label>
        <textarea class="input" id="s_don">${esc(data.donation_text || '')}</textarea></div>
      <div class="field"><label for="s_card">شماره کارت</label>
        <input class="input" id="s_card" dir="ltr" value="${esc(data.card_number || '')}" /></div>
      <div class="field"><label for="s_link">لینک درگاه پرداخت</label>
        <input class="input" id="s_link" dir="ltr" value="${esc(data.payment_link || '')}" /></div>
      <div class="field full"><label for="s_about">متن درباره ما</label>
        <textarea class="input" id="s_about">${esc(data.about_text || '')}</textarea></div>
      <div class="form-actions full"><button class="btn btn-gold" type="submit">ذخیره</button></div>
    </form>`;
  $('#setForm').addEventListener('submit', async e => {
    e.preventDefault();
    const { error: err } = await requireDb().rpc('admin_update_settings', { p: {
      donation_text: $('#s_don').value, card_number: $('#s_card').value,
      payment_link: $('#s_link').value, about_text: $('#s_about').value,
    } });
    if (err) return toast(dbErrorMessage(err), 'error');
    toast('ذخیره شد.');
  });
}

// ---------- استان و شهر: افزودن، ویرایش، حذف ----------
const byName = (a, b) => a.name.localeCompare(b.name, 'fa');

async function tabGeo(body) {
  clearGeoCache();
  const geo = await loadGeo();
  const db = requireDb();

  if (geo.empty) {
    body.innerHTML = `<div class="glass" style="padding:1rem;margin-top:1rem;border-color:#c96868">
      هیچ استانی در پایگاه داده نیست. فایل <span dir="ltr">supabase/seed_geo.sql</span> را در Supabase اجرا کنید،
      یا از فرم زیر استان اضافه کنید.</div>`;
  }

  const savedProv = sessionStorage.getItem('shadvan_geo_prov');
  const selProv = geo.provinces.some(p => String(p.id) === savedProv)
    ? savedProv
    : (geo.provinces[0] ? String(geo.provinces[0].id) : '');
  const cities = geo.cities.filter(c => String(c.province_id) === selProv).sort(byName);

  body.insertAdjacentHTML('beforeend', `
    <h3 class="section-title" style="font-size:1.05rem;margin-top:1.4rem">استان‌ها <small>${faNum(geo.provinces.length)} مورد</small></h3>
    <div class="amount-row" style="margin:0 0 .8rem">
      <input class="input" id="gProvNew" placeholder="نام استان جدید" />
      <button class="btn" id="gProvAdd">افزودن استان</button>
    </div>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>نام استان</th><th>عملیات</th></tr></thead>
      <tbody>
        ${geo.provinces.map(p => `
          <tr>
            <td><input class="input" value="${esc(p.name)}" data-prov-input="${p.id}" /></td>
            <td style="white-space:normal">
              <button class="btn btn-small" data-prov-save="${p.id}">ذخیره</button>
              <button class="btn btn-small" data-prov-del="${p.id}" data-name="${esc(p.name)}">حذف</button>
            </td>
          </tr>`).join('') || '<tr><td colspan="2" class="hint">استانی ثبت نشده است.</td></tr>'}
      </tbody>
    </table></div>

    <h3 class="section-title" style="font-size:1.05rem;margin-top:1.8rem">شهرها</h3>
    <div class="field" style="max-width:340px">
      <label for="gCityProv">استان</label>
      <select class="select" id="gCityProv">
        ${geo.provinces.map(p => `<option value="${p.id}" ${String(p.id) === selProv ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
      </select>
    </div>
    <div class="amount-row" style="margin:.8rem 0">
      <input class="input" id="gCityNew" placeholder="نام شهر جدید در این استان" ${selProv ? '' : 'disabled'} />
      <button class="btn" id="gCityAdd" ${selProv ? '' : 'disabled'}>افزودن شهر</button>
    </div>
    <p class="hint">${faNum(cities.length)} شهر در این استان</p>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>نام شهر</th><th>عملیات</th></tr></thead>
      <tbody>
        ${cities.map(c => `
          <tr>
            <td><input class="input" value="${esc(c.name)}" data-city-input="${c.id}" /></td>
            <td style="white-space:normal">
              <button class="btn btn-small" data-city-save="${c.id}">ذخیره</button>
              <button class="btn btn-small" data-city-del="${c.id}" data-name="${esc(c.name)}">حذف</button>
            </td>
          </tr>`).join('') || '<tr><td colspan="2" class="hint">شهری برای این استان ثبت نشده است.</td></tr>'}
      </tbody>
    </table></div>`);

  const reload = () => tabGeo(body);
  const guard = async fn => {
    try { await fn(); }
    catch (e) { console.error(e); toast(dbErrorMessage(e), 'error'); }
  };

  // ---- استان ----
  $('#gProvAdd').addEventListener('click', () => guard(async () => {
    const name = $('#gProvNew').value.trim();
    if (!name) return toast('نام استان را وارد کنید.', 'error');
    const { error } = await db.from('provinces').insert({ name });
    if (error) throw error;
    toast('استان افزوده شد.');
    reload();
  }));
  body.querySelectorAll('[data-prov-save]').forEach(b => b.addEventListener('click', () => guard(async () => {
    const id = b.dataset.provSave;
    const name = body.querySelector(`[data-prov-input="${id}"]`).value.trim();
    if (!name) return toast('نام استان خالی است.', 'error');
    const { error } = await db.from('provinces').update({ name }).eq('id', id);
    if (error) throw error;
    toast('استان ذخیره شد.');
    reload();
  })));
  body.querySelectorAll('[data-prov-del]').forEach(b => b.addEventListener('click', () => guard(async () => {
    if (!confirm(`استان «${b.dataset.name}» و همه شهرهای آن حذف شود؟`)) return;
    const { error } = await db.from('provinces').delete().eq('id', b.dataset.provDel);
    if (error) throw error;
    sessionStorage.removeItem('shadvan_geo_prov');
    toast('استان حذف شد.');
    reload();
  })));

  // ---- شهر ----
  $('#gCityProv').addEventListener('change', e => {
    sessionStorage.setItem('shadvan_geo_prov', e.target.value);
    reload();
  });
  $('#gCityAdd')?.addEventListener('click', () => guard(async () => {
    const name = $('#gCityNew').value.trim();
    if (!name) return toast('نام شهر را وارد کنید.', 'error');
    const { error } = await db.from('cities').insert({ name, province_id: Number(selProv) });
    if (error) throw error;
    toast('شهر افزوده شد.');
    reload();
  }));
  body.querySelectorAll('[data-city-save]').forEach(b => b.addEventListener('click', () => guard(async () => {
    const id = b.dataset.citySave;
    const name = body.querySelector(`[data-city-input="${id}"]`).value.trim();
    if (!name) return toast('نام شهر خالی است.', 'error');
    const { error } = await db.from('cities').update({ name }).eq('id', id);
    if (error) throw error;
    toast('شهر ذخیره شد.');
    reload();
  })));
  body.querySelectorAll('[data-city-del]').forEach(b => b.addEventListener('click', () => guard(async () => {
    if (!confirm(`شهر «${b.dataset.name}» حذف شود؟`)) return;
    const { error } = await db.from('cities').delete().eq('id', b.dataset.cityDel);
    if (error) throw error;
    toast('شهر حذف شد.');
    reload();
  })));
}
