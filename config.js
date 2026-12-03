// شادروان - تنظیمات عمومی
// این فایل را با اطلاعات پروژه Supabase خود جایگزین کنید:
// Supabase Dashboard -> Project Settings -> API
// فقط کلید anon (public) را اینجا قرار دهید. هرگز service_role را ننویسید.

window.SHADVAN_CONFIG = {
  SUPABASE_URL: 'https://YOUR-PROJECT.supabase.co',
  SUPABASE_ANON_KEY: 'YOUR-ANON-PUBLIC-KEY',

  // نمایش تبلیغ (اختیاری). تا وقتی enabled برابر true نشده، هیچ فضای تبلیغاتی نمایش داده نمی‌شود.
  // image: آدرس تصویر افقی تبلیغ (مثلاً assets/images/ad.jpg یا یک آدرس https)
  // link:  آدرس مقصد تبلیغ (اختیاری)
  ADS: {
    enabled: false,
    image: '',
    link: '',
    alt: 'تبلیغات',
  },
};
