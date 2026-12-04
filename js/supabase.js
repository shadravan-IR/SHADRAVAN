// آخرت - اتصال به Supabase و ابزارهای تاریخ شمسی
// ماژول: ES Module - بدون نیاز به bundler

import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// ---- تنظیمات (از فایل config.js خوانده می‌شود) ----
// کلید anon عمومی است و در فرانت‌اند مجاز است.
// هرگز Service Role Key را اینجا قرار ندهید.
const cfg = window.SHADVAN_CONFIG || {};
export const isConfigured = Boolean(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY
  && !cfg.SUPABASE_URL.includes('YOUR-PROJECT') && !cfg.SUPABASE_ANON_KEY.includes('YOUR-ANON'));

export const supabase = isConfigured
  ? createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true }
    })
  : null;

// ---- خطای واضح؛ هیچ داده‌ی جعلی ثبت نمی‌شود ----
export function requireDb() {
  if (!supabase) {
    throw new Error('اتصال به پایگاه داده برقرار نیست. فایل js/config.js را با اطلاعات Supabase تنظیم کنید.');
  }
  return supabase;
}

// ---- پیام‌های خطای دیتابیس به فارسی ----
const ERROR_MAP = {
  consent_required: 'برای ثبت یادبود باید قوانین و حریم خصوصی را بپذیرید.',
  invalid_phone: 'شماره موبایل معتبر نیست (مثال: 09121234567).',
  invalid_category: 'دسته‌بندی انتخاب‌شده معتبر نیست.',
  burial_too_long: 'هر یک از فیلدهای محل دفن حداکثر ۲۰ نویسه باشد.',
  invalid_surah: 'شماره سوره نامعتبر است.',
  reason_required: 'علت گزارش را انتخاب کنید.',
  rate_limited: 'تعداد ثبت‌ها در یک دقیقه زیاد است. کمی صبر کنید.',
  memorial_not_found: 'این یادبود یافت نشد یا هنوز تأیید نشده است.',
  activity_disabled: 'این عمل عبادی برای این یادبود فعال نیست.',
  invalid_amount: 'عدد واردشده معتبر نیست (بین ۱ تا ۱۰۰۰).',
  death_before_birth: 'تاریخ وفات نمی‌تواند قبل از تاریخ تولد باشد.',
  death_in_future: 'تاریخ وفات نمی‌تواند در آینده باشد.',
  missing_required_fields: 'لطفاً فیلدهای الزامی را کامل کنید.',
  city_not_in_province: 'شهر انتخاب‌شده متعلق به استان انتخابی نیست.',
  slug_taken: 'این نام لینک قبلاً استفاده شده است. نام دیگری انتخاب کنید.',
  forbidden: 'شما دسترسی لازم را ندارید.',
  geo_empty: 'اطلاعات استان‌ها در پایگاه داده نیست. فایل supabase/seed_geo.sql را در Supabase اجرا کنید.',
  'duplicate key': 'این نام قبلاً ثبت شده است.',
  'violates foreign key': 'این مورد در یادبودهای ثبت‌شده استفاده شده و قابل حذف نیست.',
  'row-level security': 'شما دسترسی لازم را ندارید.',
  'permission denied': 'شما دسترسی لازم را ندارید.',
};

export function dbErrorMessage(err) {
  const msg = (err && (err.message || err.details)) || '';
  for (const key of Object.keys(ERROR_MAP)) {
    if (msg.includes(key)) return ERROR_MAP[key];
  }
  if (msg.includes('Failed to fetch')) return 'ارتباط با سرور برقرار نشد. اینترنت خود را بررسی کنید.';
  return 'خطایی رخ داد. لطفاً دوباره تلاش کنید.';
}

// ---- تبدیل تاریخ شمسی به میلادی (برای فرم‌ها) ----
const JDAYS_IN_MONTH = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, 30, 29];
const GDAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function jalaliToGregorian(jy, jm, jd) {
  const jy2 = jy - 979, jm2 = jm - 1, jd2 = jd - 1;
  let jDayNo = 365 * jy2 + Math.floor(jy2 / 33) * 8 + Math.floor(((jy2 % 33) + 3) / 4);
  for (let i = 0; i < jm2; i++) jDayNo += JDAYS_IN_MONTH[i];
  jDayNo += jd2;
  let gDayNo = jDayNo + 79;
  let gy = 1600 + 400 * Math.floor(gDayNo / 146097);
  gDayNo %= 146097;
  let leap = true;
  if (gDayNo >= 36525) {
    gDayNo--;
    gy += 100 * Math.floor(gDayNo / 36524);
    gDayNo %= 36524;
    if (gDayNo >= 365) gDayNo++;
    else leap = false;
  }
  gy += 4 * Math.floor(gDayNo / 1461);
  gDayNo %= 1461;
  if (gDayNo >= 366) {
    leap = false;
    gDayNo--;
    gy += Math.floor(gDayNo / 365);
    gDayNo %= 365;
  }
  let i = 0;
  for (; i < 12; i++) {
    const len = GDAYS_IN_MONTH[i] + (i === 1 && leap ? 1 : 0);
    if (gDayNo < len) break;
    gDayNo -= len;
  }
  const gm = i + 1, gd = gDayNo + 1;
  return `${gy}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`;
}

// ---- نمایش تاریخ شمسی (ISO میلادی ورودی) ----
const jalaliFormatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Tehran'
});

export function formatJalali(isoDate) {
  if (isoDate === null || isoDate === undefined || isoDate === '') return '—';

  // تاریخ‌های ساده (YYYY-MM-DD) را در میانه روز UTC می‌خوانیم تا روز جابه‌جا نشود؛
  // تاریخ‌های دارای ساعت مثل created_at را بدون افزودن ساعت اضافی parse می‌کنیم.
  const value = isoDate instanceof Date ? isoDate : String(isoDate);
  const date = value instanceof Date
    ? value
    : new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00Z` : value);

  if (!Number.isFinite(date.getTime())) return 'تاریخ نامشخص';
  try {
    return jalaliFormatter.format(date);
  } catch (error) {
    return 'تاریخ نامشخص';
  }
}

// ---- عدد فارسی ----
export function faNum(n) {
  return Number(n || 0).toLocaleString('fa-IR');
}

// ---- ساخت هش ناشناس کلاینت برای محدودیت نرخ (بدون ذخیره IP) ----
export async function clientHash() {
  let id = localStorage.getItem('shadvan_cid');
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem('shadvan_cid', id);
  }
  const buf = new TextEncoder().encode(id + '|shadvan');
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}
