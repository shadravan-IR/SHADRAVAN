// آخرت - فرم ثبت یادبود متوفی
// تاریخ‌ها شمسی انتخاب می‌شوند و در مرورگر به میلادی تبدیل می‌شوند.
// ثبت نهایی از طریق RPC سمت سرور اعتبارسنجی و در وضعیت «در انتظار تأیید» ذخیره می‌شود.

import { requireDb, jalaliToGregorian, dbErrorMessage } from './supabase.js';
import { $, esc, setView, loader, toast, loadGeo, fillProvinceSelect, fillCitySelect, memorialUrl, copyText, ICON } from './ui.js';
import { normalizePhone } from './extras.js';
import { ACTIVITY_LABELS, PRAYER_LABELS } from './contributions.js';

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const IMAGE_BUCKET = 'memorial-images';

const MONTHS = ['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];

// سال و ماه و روز شمسی امروز (به وقت تهران)
function todayJalali() {
  const parts = new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn', {
    year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'Asia/Tehran'
  }).formatToParts(new Date());
  const get = t => Number(parts.find(p => p.type === t).value);
  return { jy: get('year'), jm: get('month'), jd: get('day') };
}

function daysInJalaliMonth(jy, jm) {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  // اسفند: اگر فاصله دو نوروز بیش از ۳۶۵ روز باشد، سال کبیسه است و اسفند ۳۰ روز دارد
  const thisNowruz = new Date(jalaliToGregorian(jy, 1, 1) + 'T00:00:00Z');
  const nextNowruz = new Date(jalaliToGregorian(jy + 1, 1, 1) + 'T00:00:00Z');
  return (nextNowruz - thisNowruz) / 86400000 > 365 ? 30 : 29;
}

// سه فیلد: سال / ماه / روز شمسی
function jalaliPicker(prefix, label, defaults) {
  const t = todayJalali();
  const years = [];
  for (let y = t.jy; y >= t.jy - 120; y--) years.push(y);
  return `
    <div class="field">
      <label>${label}</label>
      <div class="jalali-row" data-picker="${prefix}">
        <select class="select" name="${prefix}_d" aria-label="روز"></select>
        <select class="select" name="${prefix}_m" aria-label="ماه">
          ${MONTHS.map((m, i) => `<option value="${i + 1}" ${i + 1 === defaults.jm ? 'selected' : ''}>${m}</option>`).join('')}
        </select>
        <select class="select" name="${prefix}_y" aria-label="سال">
          ${years.map(y => `<option value="${y}" ${y === defaults.jy ? 'selected' : ''}>${y}</option>`).join('')}
        </select>
      </div>
    </div>`;
}

function refreshDays(picker) {
  const y = Number(picker.querySelector('[name$="_y"]').value);
  const m = Number(picker.querySelector('[name$="_m"]').value);
  const dSel = picker.querySelector('[name$="_d"]');
  const keep = Number(dSel.value) || 1;
  const n = daysInJalaliMonth(y, m);
  dSel.innerHTML = Array.from({ length: n }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('');
  dSel.value = String(Math.min(keep, n));
}

function readJalali(picker) {
  return {
    jy: Number(picker.querySelector('[name$="_y"]').value),
    jm: Number(picker.querySelector('[name$="_m"]').value),
    jd: Number(picker.querySelector('[name$="_d"]').value),
  };
}

export async function renderRegister() {
  setView(loader());
  const geo = await loadGeo();
  const t = todayJalali();
  const catRes = await requireDb().from('app_categories').select('key,label').eq('active', true).order('sort');
  const cats = catRes.data?.length ? catRes.data : [{ key: 'general', label: 'یادبود عمومی' }];

  setView(`
    <section class="section">
      <h1 class="section-title">ثبت یادبود متوفی</h1>
      <form class="glass form-wrap" id="regForm" novalidate>
        <div id="geoWarn" role="alert"></div>
        <div class="form-grid">
          <div class="field"><label for="f_first">نام *</label>
            <input class="input" id="f_first" name="first_name" maxlength="100" required /></div>
          <div class="field"><label for="f_last">نام خانوادگی *</label>
            <input class="input" id="f_last" name="last_name" maxlength="100" required /></div>
          <div class="field"><label for="f_gender">جنسیت *</label>
            <select class="select" id="f_gender" name="gender" required>
              <option value="male">مرد</option><option value="female">زن</option></select></div>
          <div class="field"><label for="f_father">نام پدر *</label>
            <input class="input" id="f_father" name="father_name" maxlength="100" required />
            <span class="hint">فقط برای مدیر سامانه قابل مشاهده است و در صفحه عمومی نمایش داده نمی‌شود.</span></div>
          ${jalaliPicker('birth', 'تاریخ تولد (شمسی) *', { jy: t.jy - 60, jm: 1 })}
          ${jalaliPicker('death', 'تاریخ وفات (شمسی) *', t)}
          <div class="field"><label for="f_prov">استان *</label>
            <select class="select" id="f_prov" name="province_id" required></select></div>
          <div class="field"><label for="f_city">شهر *</label>
            <select class="select" id="f_city" name="city_id" required disabled></select></div>
          <div class="field"><label for="f_slug">نام لینک (انگلیسی، اختیاری)</label>
            <input class="input" id="f_slug" name="slug" maxlength="60" placeholder="ali-rezaei" dir="ltr" />
            <span class="hint">فقط حروف انگلیسی کوچک، عدد و خط تیره. اگر خالی بماند، لینکی تصادفی ساخته می‌شود.</span></div>
          <div class="field full">
            <label>تصویر متوفی (اختیاری، حداکثر ۲ مگابایت)</label>
            <div class="photo-pick">
              <div class="photo-preview" id="photoPrev" aria-live="polite">${ICON.person}</div>
              <div class="photo-pick-ctl">
                <label class="btn" for="f_img">انتخاب عکس</label>
                <input type="file" id="f_img" class="visually-hidden" accept="image/jpeg,image/png,image/webp" />
                <span class="hint" id="photoName">هیچ عکسی انتخاب نشده است</span>
              </div>
            </div>
          </div>
          <div class="field full"><label for="f_text">متن یادبود (اختیاری)</label>
            <textarea class="input" id="f_text" name="memorial_text" maxlength="2000"></textarea></div>
          <div class="field"><label for="f_sub">نام ثبت‌کننده (اختیاری)</label>
            <input class="input" id="f_sub" name="submitter_name" maxlength="100" /></div>
          <div class="field"><label for="f_phone">شماره موبایل ثبت‌کننده *</label>
            <input class="input" id="f_phone" name="submitter_phone" dir="ltr" inputmode="numeric" maxlength="14" placeholder="09121234567" />
            <span class="hint">فقط برای بررسی درخواست‌های حذف و توسط مدیر استفاده می‌شود و در صفحه عمومی نمایش داده نمی‌شود.</span></div>
          <div class="field"><label for="f_cat">دسته‌بندی</label>
            <select class="select" id="f_cat" name="category">
              ${cats.map(c => `<option value="${esc(c.key)}" ${c.key === 'general' ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}
            </select></div>
          <div class="field full burial-form">
            <label>اطلاعات محل دفن (اختیاری)</label>
            <div class="burial-inputs">
              <input class="input" id="f_bsec" name="burial_section" maxlength="20" placeholder="قطعه" aria-label="قطعه" />
              <input class="input" id="f_brow" name="burial_row" maxlength="20" placeholder="ردیف" aria-label="ردیف" />
              <input class="input" id="f_bgrv" name="burial_grave" maxlength="20" placeholder="شماره قبر" aria-label="شماره قبر" />
            </div>
            <span class="hint">هر سه فیلد اختیاری هستند. خالی ماندن آن‌ها مانع ثبت یادبود نمی‌شود.</span></div>

          <div class="field full">
            <label>انتخاب اعمال عبادی</label>
            <p class="hint">صلوات و فاتحه همیشه فعال هستند. موارد دلخواه را انتخاب کنید:</p>
            <div class="activities-pick">
              <label class="check locked"><input type="checkbox" checked disabled /> صلوات (همیشه فعال)</label>
              <label class="check locked"><input type="checkbox" checked disabled /> فاتحه (همیشه فعال)</label>
              <label class="check"><input type="checkbox" data-act="quran" /> ${ACTIVITY_LABELS.quran}
                <input class="input" type="number" min="1" max="10000" data-pages placeholder="تعداد صفحات" style="margin-inline-start:auto;width:110px;padding:.4rem .6rem" /></label>
              <label class="check"><input type="checkbox" data-act="ayatul_kursi" /> ${ACTIVITY_LABELS.ayatul_kursi}</label>
              <label class="check"><input type="checkbox" data-act="surah_qadr" /> ${ACTIVITY_LABELS.surah_qadr}</label>
              <label class="check"><input type="checkbox" data-act="surah_yasin" /> ${ACTIVITY_LABELS.surah_yasin}</label>
              <label class="check"><input type="checkbox" data-act="surah_rahman" /> ${ACTIVITY_LABELS.surah_rahman}</label>
              <label class="check"><input type="checkbox" data-act="ziarat_ashura" /> ${ACTIVITY_LABELS.ziarat_ashura}</label>
              <label class="check"><input type="checkbox" data-act="daily_prayers" /> ${ACTIVITY_LABELS.daily_prayers} (${Object.values(PRAYER_LABELS).join('، ')})</label>
            </div>
          </div>
        </div>
        <label class="check consent">
          <input type="checkbox" id="f_consent" />
          <span>قوانین و حریم خصوصی را <a href="#/rules" target="_blank" rel="noopener">مطالعه کردم</a> و می‌پذیرم</span>
        </label>
        <div class="form-actions">
          <button type="submit" class="btn btn-gold" id="regSubmit" disabled>ثبت یادبود</button>
          <a class="btn" href="#/">انصراف</a>
        </div>
        <p class="hint" style="margin-top:1rem">پس از ثبت، یادبود بلافاصله منتشر می‌شود و لینک اختصاصی آن نمایش داده خواهد شد.</p>
      </form>
    </section>`);

  fillProvinceSelect($('#f_prov'), geo.provinces, 'انتخاب استان');
  fillCitySelect($('#f_city'), geo.cities, null, 'ابتدا استان را انتخاب کنید');
  if (geo.empty) {
    $('#geoWarn').innerHTML = `<div class="glass" style="padding:.9rem 1.1rem;border-color:#c96868;margin-bottom:1rem">
      اطلاعات استان و شهر بارگذاری نشده است. فایل <span dir="ltr">supabase/seed_geo.sql</span> را در Supabase اجرا کنید.
      <button type="button" class="btn btn-small" id="geoRetry" style="margin-inline-start:.6rem">تلاش دوباره</button></div>`;
    $('#geoRetry').addEventListener('click', () => renderRegister());
    $('#regSubmit').disabled = true;
  }
  $('#f_prov').addEventListener('change', e => {
    // با تغییر استان، شهر قبلی پاک می‌شود و فقط شهرهای همان استان نمایش داده می‌شوند
    fillCitySelect($('#f_city'), geo.cities, e.target.value, 'انتخاب شهر');
    $('#f_city').value = '';
  });

  document.querySelectorAll('[data-picker]').forEach(p => {
    refreshDays(p);
    p.querySelectorAll('select[name$="_m"], select[name$="_y"]').forEach(s => s.addEventListener('change', () => refreshDays(p)));
  });

  $('#regForm').addEventListener('submit', e => onSubmit(e, geo));

  // ثبت فقط پس از پذیرش قوانین (در سرور هم بررسی می‌شود)
  const consent = $('#f_consent');
  const syncSubmit = () => { $('#regSubmit').disabled = !consent.checked || geo.empty; };
  consent.addEventListener('change', syncSubmit);
  syncSubmit();

  // پیش‌نمایش عکس انتخاب‌شده
  $('#f_img').addEventListener('change', e => {
    const file = e.target.files[0];
    const prev = $('#photoPrev');
    if (!file) {
      prev.innerHTML = ICON.person; $('#photoName').textContent = 'هیچ عکسی انتخاب نشده است';
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) { toast('حجم تصویر بیش از ۲ مگابایت است.', 'error'); e.target.value = ''; return; }
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { toast('فقط تصاویر JPG، PNG یا WebP مجاز است.', 'error'); e.target.value = ''; return; }
    prev.innerHTML = `<img src="${URL.createObjectURL(file)}" alt="پیش‌نمایش تصویر متوفی" />`;
    $('#photoName').textContent = file.name;
  });
}

async function uploadImage(file) {
  if (!file) return null;
  if (file.size > MAX_IMAGE_BYTES) throw new Error('image_too_large');
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('image_type');
  const db = requireDb();
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${crypto.randomUUID()}.${ext}`;
  const { error } = await db.storage.from(IMAGE_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return db.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl;
}

async function onSubmit(e, geo) {
  e.preventDefault();
  const form = e.target;
  const btn = $('#regSubmit');
  const val = name => form.elements[name].value.trim();

  const first = val('first_name'), last = val('last_name'), father = val('father_name');
  const provinceId = Number(val('province_id')), cityId = Number(val('city_id'));
  if (!first || !last || !father || !provinceId || !cityId) {
    toast('لطفاً فیلدهای الزامی را کامل کنید.', 'error');
    return;
  }

  const birth = readJalali(document.querySelector('[data-picker="birth"]'));
  const death = readJalali(document.querySelector('[data-picker="death"]'));
  const birthG = jalaliToGregorian(birth.jy, birth.jm, birth.jd);
  const deathG = jalaliToGregorian(death.jy, death.jm, death.jd);
  if (deathG < birthG) {
    toast('تاریخ وفات نمی‌تواند قبل از تاریخ تولد باشد.', 'error');
    return;
  }

  const phone = normalizePhone(val('submitter_phone'));
  if (!/^09\d{9}$/.test(phone)) {
    toast('شماره موبایل معتبر وارد کنید (مثال: 09121234567).', 'error');
    return;
  }
  if (!$('#f_consent').checked) {
    toast('برای ثبت یادبود، قوانین و حریم خصوصی را بپذیرید.', 'error');
    return;
  }

  const activities = [];
  for (const cb of form.querySelectorAll('[data-act]')) {
    if (!cb.checked) continue;
    if (cb.dataset.act === 'quran') {
      const pages = Number(form.querySelector('[data-pages]').value);
      if (!Number.isInteger(pages) || pages < 1) {
        toast('تعداد صفحات قرآن را وارد کنید.', 'error');
        return;
      }
      activities.push({ key: 'quran', pages });
    } else {
      activities.push({ key: cb.dataset.act });
    }
  }

  btn.disabled = true;
  btn.textContent = 'در حال ثبت…';
  try {
    const imageUrl = await uploadImage($('#f_img').files[0]);
    const payload = {
      first_name: first,
      last_name: last,
      father_name: father,
      gender: val('gender'),
      birth_date: birthG,
      death_date: deathG,
      province_id: provinceId,
      city_id: cityId,
      slug: val('slug') || null,
      memorial_text: val('memorial_text') || null,
      submitter_name: val('submitter_name') || null,
      submitter_phone: phone,
      consent: 'true',
      category: val('category') || 'general',
      burial_section: val('burial_section') || null,
      burial_row: val('burial_row') || null,
      burial_grave: val('burial_grave') || null,
      image_url: imageUrl,
      activities,
    };
    const { data: slug, error } = await requireDb().rpc('submit_deceased', { p: payload });
    if (error) throw error;
    showSuccess(slug);
  } catch (err) {
    console.error(err);
    if (err.message === 'image_too_large') toast('حجم تصویر بیش از ۲ مگابایت است.', 'error');
    else if (err.message === 'image_type') toast('فقط تصاویر JPG، PNG یا WebP مجاز است.', 'error');
    else toast(dbErrorMessage(err), 'error');
    btn.disabled = false;
    btn.textContent = 'ثبت یادبود';
  }
}

function showSuccess(slug) {
  const url = memorialUrl(slug);
  setView(`
    <section class="section">
      <div class="glass form-wrap" style="text-align:center">
        <h2 class="section-title" style="justify-content:center">یادبود با موفقیت ثبت شد</h2>
        <p>یادبود هم‌اکنون در سامانه منتشر شده و در صفحه اصلی نمایش داده می‌شود.</p>
        <p class="hint">لینک اختصاصی یادبود:</p>
        <div class="amount-row" style="justify-content:center">
          <input class="input" id="memLink" dir="ltr" readonly value="${esc(url)}" style="max-width:520px" />
          <button class="btn" id="copyMemLink">کپی لینک</button>
        </div>
        <div class="form-actions" style="justify-content:center">
          <a class="btn btn-gold" href="#/memorial/${encodeURIComponent(slug)}">مشاهده صفحه یادبود</a>
          <a class="btn" href="#/">بازگشت به خانه</a>
          <a class="btn" href="#/register">ثبت یادبود دیگر</a>
        </div>
      </div>
    </section>`);
  $('#copyMemLink').addEventListener('click', () => copyText(url));
}
