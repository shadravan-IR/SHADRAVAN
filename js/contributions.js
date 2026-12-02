// شادروان - ثبت مشارکت‌ها (صلوات، فاتحه، قرآن، اعمال، نماز)
// همه شمارش‌ها سمت سرور و به‌صورت اتمیک انجام می‌شود (RPC: record_contribution).

import { requireDb, clientHash, dbErrorMessage } from './supabase.js';
import { toast } from './ui.js';

const busy = new Set();

/**
 * ثبت یک مشارکت.
 * @param {string} deceasedId
 * @param {string} kind  salavat | fatiha | quran | ayatul_kursi | surah_qadr | surah_yasin |
 *                       surah_rahman | ziarat_ashura | fajr | dhuhr | asr | maghrib | isha
 * @param {number} amount  تعداد (۱ تا ۱۰۰۰)؛ برای قرآن = تعداد صفحات
 * @returns {Promise<{salavat:number, fatiha:number}|null>}
 */
export async function contribute(deceasedId, kind, amount = 1) {
  const key = `${deceasedId}:${kind}`;
  if (busy.has(key)) return null; // جلوگیری از کلیک‌های تکراری هم‌زمان
  busy.add(key);
  try {
    const db = requireDb();
    const hash = await clientHash();
    const { data, error } = await db.rpc('record_contribution', {
      p_deceased_id: deceasedId,
      p_kind: kind,
      p_amount: Number(amount),
      p_client_hash: hash,
      p_pages: kind === 'quran' ? Number(amount) : null,
    });
    if (error) throw error;
    toast('ثبت شد. جزاکم‌الله خیرا.');
    return data;
  } catch (err) {
    console.error(err);
    toast(dbErrorMessage(err), 'error');
    return null;
  } finally {
    busy.delete(key);
  }
}

/** نام فارسی هر عمل برای نمایش */
export const ACTIVITY_LABELS = {
  quran: 'قرائت قرآن',
  ayatul_kursi: 'آیت‌الکرسی',
  surah_qadr: 'سوره قدر',
  surah_yasin: 'سوره یاسین',
  surah_rahman: 'سوره الرحمن',
  ziarat_ashura: 'زیارت عاشورا',
  daily_prayers: 'نمازهای روزانه',
};

export const PRAYER_LABELS = {
  fajr: 'نماز صبح',
  dhuhr: 'نماز ظهر',
  asr: 'نماز عصر',
  maghrib: 'نماز مغرب',
  isha: 'نماز عشا',
};
