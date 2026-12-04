// آخرت - بخش‌های تکمیلی: محل دفن، سوره‌ها، گزارش و درخواست حذف، صفحه قوانین.
// همه‌ی داده‌ها از طریق Supabase (جدول‌ها و RPCهای نسخه ۳) ذخیره می‌شوند.

import { requireDb, dbErrorMessage, faNum } from './supabase.js';
import { $, esc, toast, ICON, setView } from './ui.js';

// فهرست ۱۱۴ سوره به ترتیب مصحف (نام به صورت آوانگاری فارسی)
export const SURAHS = [
  'الفاتحه','البقره','آل‌عمران','النساء','المائده','الانعام','الاعراف','الانفال','التوبه','یونس',
  'هود','یوسف','الرعد','ابراهیم','الحجر','النحل','الاسراء','الکهف','مریم','طه',
  'الانبیاء','الحج','المؤمنون','النور','الفرقان','الشعراء','النمل','القصص','العنکبوت','الروم',
  'لقمان','السجده','الاحزاب','سبأ','فاطر','یس','الصافات','ص','الزمر','غافر',
  'فصلت','الشوری','الزخرف','الدخان','الجاثیه','الاحقاف','محمد','الفتح','الحجرات','ق',
  'الذاریات','الطور','النجم','القمر','الرحمن','الواقعه','الحدید','المجادله','الحشر','الممتحنه',
  'الصف','الجمعه','المنافقون','التغابن','الطلاق','التحریم','الملک','القلم','الحاقه','المعارج',
  'نوح','الجن','المزمل','المدثر','القیامه','الانسان','المرسلات','النبأ','النازعات','عبس',
  'التکویر','الانفطار','المطففین','الانشقاق','البروج','الطارق','الاعلی','الغاشیه','الفجر','البلد',
  'الشمس','اللیل','الضحی','الشرح','التین','العلق','القدر','البینه','الزلزله','العادیات',
  'القارعه','التکاثر','العصر','الهمزه','الفیل','قریش','الماعون','الکوثر','الکافرون','النصر',
  'المسد','الاخلاص','الفلق','الناس',
];

export const REPORT_REASONS = [
  'توهین یا محتوای نامناسب',
  'اطلاعات نادرست',
  'نقض حریم خصوصی',
  'محتوای خلاف قانون',
  'سایر موارد',
];

// تبدیل ارقام فارسی و عربی به لاتین و حذف فاصله و خط تیره (برای شماره موبایل)
export function normalizePhone(s) {
  return String(s ?? '')
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[\s\-]/g, '');
}

// ---------- محل دفن (اختیاری؛ فقط فیلدهای پرشده نمایش داده می‌شوند) ----------
export function renderBurial(m) {
  const parts = [
    ['قطعه', m.burial_section],
    ['ردیف', m.burial_row],
    ['شماره قبر', m.burial_grave],
  ].filter(([, v]) => v && String(v).trim());
  if (!parts.length) return '';
  return `
    <div class="glass act-panel burial-box">
      <h2 class="section-title" style="font-size:1rem">محل دفن</h2>
      <dl class="burial-list">
        ${parts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}
      </dl>
    </div>`;
}

// ---------- سوره‌های انتخابی هر یادبود ----------
export function surahPanelShell() {
  return `<div class="glass act-panel" id="surahPanel"><p class="hint">در حال بارگذاری سوره‌ها…</p></div>`;
}

export async function paintSurahs(m) {
  const box = $('#surahPanel');
  if (!box) return;
  const db = requireDb();
  const { data, error } = await db.from('memorial_surahs').select('surah_no').eq('deceased_id', m.id).order('surah_no');
  if (error) { box.innerHTML = `<p class="hint">${esc(dbErrorMessage(error))}</p>`; return; }

  const chosen = new Set((data || []).map(r => r.surah_no));
  const chosenHtml = chosen.size
    ? [...chosen].sort((a, b) => a - b).map(n => `<span class="pill">${faNum(n)}. ${esc(SURAHS[n - 1])}</span>`).join(' ')
    : '<p class="hint">هنوز سوره‌ای برای این یادبود ثبت نشده است.</p>';

  box.innerHTML = `
    <h2 class="section-title" style="font-size:1rem">سوره‌های این یادبود</h2>
    <div class="surah-chosen">${chosenHtml}</div>
    <details class="surah-picker" open>
      <summary>افزودن سوره (${faNum(114)} سوره)</summary>
      <ul class="surah-list">
        ${SURAHS.map((name, i) => {
          const n = i + 1;
          const on = chosen.has(n);
          return `<li><span>${faNum(n)}. ${esc(name)}</span>
            <button class="btn btn-small" type="button" data-surah="${n}" ${on ? 'disabled' : ''}>${on ? 'ثبت شده' : 'افزودن'}</button></li>`;
        }).join('')}
      </ul>
    </details>`;

  box.querySelectorAll('[data-surah]').forEach(btn => btn.addEventListener('click', async () => {
    btn.disabled = true;
    const { error: e } = await db.rpc('add_memorial_surah', { p_slug: m.slug, p_surah: Number(btn.dataset.surah) });
    if (e) { toast(dbErrorMessage(e), 'error'); btn.disabled = false; return; }
    toast('سوره ثبت شد.');
    paintSurahs(m);
  }));
}

// ---------- گزارش تخلف و درخواست حذف ----------
export function moderationPanel() {
  return `
    <div class="glass act-panel">
      <h2 class="section-title" style="font-size:1rem">گزارش و درخواست‌ها</h2>
      <details class="mod-box">
        <summary>گزارش تخلف یا نقض حریم خصوصی</summary>
        <form id="reportForm" class="form-grid mod-form" novalidate>
          <div class="field"><label for="rp_reason">علت گزارش *</label>
            <select id="rp_reason" class="select">
              <option value="">انتخاب کنید</option>
              ${REPORT_REASONS.map(r => `<option value="${esc(r)}">${esc(r)}</option>`).join('')}
            </select></div>
          <div class="field full"><label for="rp_details">توضیح (اختیاری)</label>
            <textarea id="rp_details" class="input" maxlength="1000"></textarea></div>
          <div class="form-actions"><button class="btn" type="submit">ارسال گزارش</button></div>
        </form>
      </details>
      <details class="mod-box">
        <summary>درخواست حذف توسط ثبت‌کننده</summary>
        <form id="deleteForm" class="form-grid mod-form" novalidate>
          <div class="field"><label for="dl_phone">شماره موبایل ثبت‌کننده *</label>
            <input id="dl_phone" class="input" dir="ltr" inputmode="numeric" maxlength="14" placeholder="09121234567" /></div>
          <div class="field"><label for="dl_reason">توضیح (اختیاری)</label>
            <input id="dl_reason" class="input" maxlength="1000" /></div>
          <div class="form-actions"><button class="btn" type="submit">ارسال درخواست</button></div>
          <p class="hint">درخواست فقط برای بررسی مدیریت ثبت می‌شود. یادبود بدون تأیید مدیر حذف نخواهد شد.</p>
        </form>
      </details>
    </div>`;
}

export function bindModeration(m) {
  const db = requireDb();
  $('#reportForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const reason = $('#rp_reason').value;
    if (!reason) { toast('علت گزارش را انتخاب کنید.', 'error'); return; }
    const { error } = await db.rpc('report_memorial', {
      p_slug: m.slug, p_reason: reason, p_details: $('#rp_details').value.trim() || null,
    });
    if (error) { toast(dbErrorMessage(error), 'error'); return; }
    toast('گزارش شما ثبت شد. متشکریم.');
    e.target.reset();
  });
  $('#deleteForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const phone = normalizePhone($('#dl_phone').value);
    if (!/^09\d{9}$/.test(phone)) { toast('شماره موبایل معتبر وارد کنید (مثال: 09121234567).', 'error'); return; }
    const { error } = await db.rpc('request_deletion', {
      p_slug: m.slug, p_phone: phone, p_reason: $('#dl_reason').value.trim() || null,
    });
    if (error) { toast(dbErrorMessage(error), 'error'); return; }
    toast('درخواست شما ثبت شد و پس از بررسی مدیریت اعلام می‌شود.');
    e.target.reset();
  });
}

// ---------- صفحه قوانین و حریم خصوصی ----------
export function renderRules() {
  setView(`
    <section class="section rules">
      <h1 class="section-title">قوانین و حریم خصوصی</h1>
      <div class="glass form-wrap rules-body">
        <h2>قوانین ثبت یادبود</h2>
        <ul>
          <li>یادبود فقط برای درگذشتگان ثبت شود و اطلاعات باید درست و قابل‌استناد باشد.</li>
          <li>از ثبت اطلاعات تکراری، ساختگی یا گمراه‌کننده خودداری کنید.</li>
        </ul>
        <h2>احترام به متوفیان و خانواده‌ها</h2>
        <p>محتوای یادبود باید با احترام و در شأن درگذشتگان و خانواده‌های آنان باشد.</p>
        <h2>حریم خصوصی دیگران</h2>
        <ul>
          <li>انتشار اطلاعات خصوصی دیگران بدون مجوز قانونی ممنوع است.</li>
          <li>محتوای توهین‌آمیز، خلاف قانون، افترا یا اطلاعات نادرست پذیرفته نمی‌شود.</li>
        </ul>
        <h2>گزارش تخلف</h2>
        <p>هر یادبودی که حریم خصوصی یا قوانین را نقض می‌کند، از صفحه همان یادبود قابل گزارش است. گزارش‌ها توسط مدیریت بررسی می‌شوند.</p>
        <h2>اطلاعات کاربران و شماره تلفن</h2>
        <ul>
          <li>شماره موبایل ثبت‌کننده فقط برای بررسی درخواست‌ها و توسط مدیران مجاز نگهداری می‌شود و در صفحه عمومی نمایش داده نمی‌شود.</li>
          <li>نام پدر و سایر اطلاعات تکمیلی فقط برای مدیر سامانه قابل مشاهده است.</li>
          <li>شماره تلفن بدون رضایت و مجوز قانونی در اختیار دیگران قرار نمی‌گیرد.</li>
        </ul>
        <h2>اصلاح یا حذف اطلاعات</h2>
        <p>برای اصلاح یا حذف یادبود، از بخش «درخواست حذف» در صفحه همان یادبود استفاده کنید. درخواست پس از بررسی مدیریت انجام می‌شود.</p>
        <h2>مسئولیت محتوا</h2>
        <p class="responsibility">«سامانه آخرت یک بستر برای ثبت و مشاهده یادبودهاست. مسئولیت صحت و قانونی‌بودن اطلاعات و محتوای ارسالی بر عهده ثبت‌کننده آن است. سامانه در قبال محتوای غیرقانونی یا اطلاعات نادرستی که کاربران ارسال می‌کنند مسئولیت محتوایی نمی‌پذیرد؛ این موضوع محدودیتی بر مسئولیت‌هایی که طبق قانون قابل سلب نیستند ایجاد نمی‌کند.»</p>
        <div class="form-actions"><a class="btn btn-gold" href="#/register">ثبت یادبود</a><a class="btn" href="#/">بازگشت</a></div>
      </div>
    </section>`);
}
