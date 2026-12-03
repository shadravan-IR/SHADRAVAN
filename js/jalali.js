// شادروان - تبدیل و محاسبه تاریخ شمسی
// ماژول بدون وابستگی (قابل اجرا و تست در Node). هیچ داده‌ای را تغییر نمی‌دهد.

const JDAYS_IN_MONTH = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, 30, 29];
const GDAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// شمسی -> میلادی (ISO: YYYY-MM-DD)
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
  return `${gy}-${String(i + 1).padStart(2, '0')}-${String(gDayNo + 1).padStart(2, '0')}`;
}

// میلادی (ISO) -> شمسی: [jy, jm, jd]  (با موتور تقویم فارسی مرورگر/Node)
const jFormatter = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', {
  year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC',
});
export function isoToJalali(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const parts = jFormatter.formatToParts(new Date(Date.UTC(y, m - 1, d, 12)));
  const get = t => Number(parts.find(p => p.type === t).value);
  return [get('year'), get('month'), get('day')];
}

// تاریخ امروز به وقت تهران (ISO)
export function todayTehran() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' });
}

// تاریخ سالگرد شمسی در سال مشخص؛ اگر روز در آن ماه وجود نداشت (مثلاً ۳۰ اسفند) روز قبل
function anniversaryIso(jy, jm, jd) {
  let day = jd;
  while (day > 28) {
    const iso = jalaliToGregorian(jy, jm, day);
    const back = isoToJalali(iso);
    if (back[0] === jy && back[1] === jm && back[2] === day) return iso;
    day--;
  }
  return jalaliToGregorian(jy, jm, day);
}

// سالگردهای پیش رو (از امروز تا maxDays روز آینده)، مرتب‌شده بر اساس نزدیک‌ترین
export function upcomingAnniversaries(items, todayIso = todayTehran(), maxDays = 60) {
  const [ty] = isoToJalali(todayIso);
  const todayMs = Date.parse(todayIso + 'T00:00:00Z');
  const out = [];
  for (const m of items) {
    if (!m || !m.death_date) continue;
    const [, jm, jd] = isoToJalali(m.death_date);
    for (const jy of [ty, ty + 1]) {
      const iso = anniversaryIso(jy, jm, jd);
      const days = Math.round((Date.parse(iso + 'T00:00:00Z') - todayMs) / 86400000);
      if (days >= 0) {
        if (days <= maxDays) out.push({ m, iso, days });
        break;
      }
    }
  }
  return out.sort((a, b) => a.days - b.days);
}
