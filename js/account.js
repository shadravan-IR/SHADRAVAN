// شادروان - حساب کاربری: ورود، ثبت‌نام، خروج، بازیابی و تعیین رمز جدید
// همه‌چیز با Supabase Auth انجام می‌شود. اطلاعات ورود کاربران در اختیار دیگران قرار نمی‌گیرد.

import { requireDb, dbErrorMessage } from './supabase.js';
import { $, esc, ICON, setView, loader, toast } from './ui.js';

const MIN_PASSWORD = 8;

export async function renderAccount(sub = '') {
  if (sub === 'reset') return renderReset();
  setView(loader());
  const { data: { session } } = await requireDb().auth.getSession();
  return session ? renderProfile(session) : renderAuth('login');
}

function shell(inner) {
  setView(`<section class="section"><div class="auth-wrap">${inner}</div></section>`);
}

function brandHead(title) {
  return `<div class="auth-brand">
      <img src="assets/images/logo.png" alt="" width="64" height="64" />
      <h1>${esc(title)}</h1>
    </div>`;
}

// پیام خطای Supabase Auth به فارسی
function authError(err) {
  const m = (err && err.message) || '';
  if (/invalid login credentials/i.test(m)) return 'ایمیل یا رمز عبور نادرست است.';
  if (/email not confirmed/i.test(m)) return 'ایمیل شما هنوز تأیید نشده است. صندوق ورودی خود را بررسی کنید.';
  if (/already registered|already been registered|user already exists/i.test(m)) return 'این ایمیل قبلاً ثبت شده است.';
  if (/password should be at least/i.test(m)) return `رمز عبور باید حداقل ${MIN_PASSWORD} کاراکتر باشد.`;
  if (/rate limit|too many|over_email_send_rate_limit|over_request_rate_limit/i.test(m)) return 'تعداد درخواست‌ها زیاد است؛ کمی بعد دوباره امتحان کنید.';
  return dbErrorMessage(err);
}

function setBusy(btn, busy, label) {
  if (!btn) return;
  btn.disabled = busy;
  if (label) btn.dataset.label = btn.dataset.label || btn.textContent;
  btn.textContent = busy ? 'لطفاً صبر کنید…' : (btn.dataset.label || label);
}

// ---------- ورود / ثبت‌نام / فراموشی رمز ----------
function renderAuth(mode) {
  const tabs = mode === 'forgot' ? '' : `
      <div class="tabs auth-tabs" role="tablist">
        <button class="tab ${mode === 'login' ? 'active' : ''}" data-mode="login" role="tab" aria-selected="${mode === 'login'}">ورود</button>
        <button class="tab ${mode === 'signup' ? 'active' : ''}" data-mode="signup" role="tab" aria-selected="${mode === 'signup'}">ثبت‌نام</button>
      </div>`;

  const forms = {
    login: `
      <form class="auth-form" id="loginForm" novalidate>
        <div class="field"><label for="l_email">ایمیل</label>
          <input class="input" id="l_email" type="email" dir="ltr" autocomplete="email" required /></div>
        <div class="field"><label for="l_pw">رمز عبور</label>
          <input class="input" id="l_pw" type="password" dir="ltr" autocomplete="current-password" required /></div>
        <button class="btn btn-gold btn-block" type="submit">ورود به حساب</button>
        <button class="link-btn" type="button" data-mode="forgot">رمز عبور را فراموش کرده‌ام</button>
      </form>`,
    signup: `
      <form class="auth-form" id="signupForm" novalidate>
        <div class="field"><label for="s_name">نام نمایشی (اختیاری)</label>
          <input class="input" id="s_name" maxlength="60" autocomplete="name" /></div>
        <div class="field"><label for="s_email">ایمیل</label>
          <input class="input" id="s_email" type="email" dir="ltr" autocomplete="email" required /></div>
        <div class="field"><label for="s_pw">رمز عبور (حداقل ${MIN_PASSWORD} کاراکتر)</label>
          <input class="input" id="s_pw" type="password" dir="ltr" minlength="${MIN_PASSWORD}" autocomplete="new-password" required /></div>
        <button class="btn btn-gold btn-block" type="submit">ساخت حساب</button>
      </form>`,
    forgot: `
      <form class="auth-form" id="forgotForm" novalidate>
        <p class="hint">ایمیل حساب خود را وارد کنید تا لینک تعیین رمز جدید برایتان ارسال شود.</p>
        <div class="field"><label for="f_email">ایمیل</label>
          <input class="input" id="f_email" type="email" dir="ltr" autocomplete="email" required /></div>
        <button class="btn btn-gold btn-block" type="submit">ارسال لینک بازیابی</button>
        <button class="link-btn" type="button" data-mode="login">بازگشت به ورود</button>
      </form>`,
  };

  shell(`
    <div class="glass auth-card">
      ${brandHead(mode === 'forgot' ? 'بازیابی رمز عبور' : 'حساب کاربری')}
      ${tabs}
      ${forms[mode]}
    </div>`);

  document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => renderAuth(b.dataset.mode)));

  const db = requireDb();

  if (mode === 'login') {
    $('#loginForm').addEventListener('submit', async e => {
      e.preventDefault();
      const btn = e.currentTarget.querySelector('button[type="submit"]');
      const email = $('#l_email').value.trim();
      const password = $('#l_pw').value;
      if (!email || !password) return toast('ایمیل و رمز عبور را وارد کنید.', 'error');
      setBusy(btn, true, 'ورود به حساب');
      const { error } = await db.auth.signInWithPassword({ email, password });
      setBusy(btn, false, 'ورود به حساب');
      if (error) return toast(authError(error), 'error');
      toast('با موفقیت وارد شدید.');
      renderAccount();
    });
  }

  if (mode === 'signup') {
    $('#signupForm').addEventListener('submit', async e => {
      e.preventDefault();
      const btn = e.currentTarget.querySelector('button[type="submit"]');
      const name = $('#s_name').value.trim();
      const email = $('#s_email').value.trim();
      const password = $('#s_pw').value;
      if (password.length < MIN_PASSWORD) return toast(`رمز عبور باید حداقل ${MIN_PASSWORD} کاراکتر باشد.`, 'error');
      setBusy(btn, true, 'ساخت حساب');
      const { data, error } = await db.auth.signUp({
        email, password,
        options: { data: name ? { name } : {} },
      });
      setBusy(btn, false, 'ساخت حساب');
      if (error) return toast(authError(error), 'error');
      if (data.session) {
        toast('حساب شما ساخته شد.');
        return renderAccount();
      }
      toast('حساب ساخته شد. برای ورود، ایمیل تأیید را بررسی کنید.');
      renderAuth('login');
    });
  }

  if (mode === 'forgot') {
    $('#forgotForm').addEventListener('submit', async e => {
      e.preventDefault();
      const btn = e.currentTarget.querySelector('button[type="submit"]');
      const email = $('#f_email').value.trim();
      if (!email) return toast('ایمیل را وارد کنید.', 'error');
      const redirectTo = `${location.origin}${location.pathname}#/account/reset`;
      setBusy(btn, true, 'ارسال لینک بازیابی');
      const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo });
      setBusy(btn, false, 'ارسال لینک بازیابی');
      if (error) return toast(authError(error), 'error');
      // پیام یکسان برای هر ایمیل؛ وجود یا نبودن حساب فاش نمی‌شود
      toast('اگر این ایمیل ثبت شده باشد، لینک بازیابی ارسال شد.');
    });
  }
}

// ---------- تعیین رمز جدید (از لینک ایمیل) ----------
async function renderReset() {
  setView(loader());
  const { data: { session } } = await requireDb().auth.getSession();
  if (!session) {
    return shell(`<div class="glass auth-card">
      ${brandHead('لینک نامعتبر')}
      <p class="hint" style="text-align:center">لینک بازیابی منقضی شده یا نامعتبر است. دوباره درخواست دهید.</p>
      <div class="form-actions" style="justify-content:center"><a class="btn" href="#/account">بازگشت</a></div>
    </div>`);
  }

  shell(`
    <div class="glass auth-card">
      ${brandHead('رمز عبور جدید')}
      <form class="auth-form" id="resetForm" novalidate>
        <div class="field"><label for="r_pw">رمز عبور جدید (حداقل ${MIN_PASSWORD} کاراکتر)</label>
          <input class="input" id="r_pw" type="password" dir="ltr" minlength="${MIN_PASSWORD}" autocomplete="new-password" required /></div>
        <button class="btn btn-gold btn-block" type="submit">ذخیره رمز جدید</button>
      </form>
    </div>`);

  $('#resetForm').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = e.currentTarget.querySelector('button[type="submit"]');
    const password = $('#r_pw').value;
    if (password.length < MIN_PASSWORD) return toast(`رمز عبور باید حداقل ${MIN_PASSWORD} کاراکتر باشد.`, 'error');
    setBusy(btn, true, 'ذخیره رمز جدید');
    const { error } = await requireDb().auth.updateUser({ password });
    setBusy(btn, false, 'ذخیره رمز جدید');
    if (error) return toast(authError(error), 'error');
    toast('رمز عبور با موفقیت تغییر کرد.');
    location.hash = '#/account';
  });
}

// ---------- پروفایل کاربر وارد‌شده ----------
async function renderProfile(session) {
  const db = requireDb();
  const { data: profile } = await db.from('profiles').select('display_name').eq('id', session.user.id).maybeSingle();
  const name = profile?.display_name || session.user.user_metadata?.name || '';

  shell(`
    <div class="glass auth-card">
      ${brandHead(name ? `سلام، ${name}` : 'حساب کاربری')}
      <p class="hint" style="text-align:center">ایمیل: <span dir="ltr">${esc(session.user.email)}</span></p>

      <h2 class="section-title" style="font-size:1rem;margin-top:1.4rem">تغییر رمز عبور</h2>
      <form class="auth-form" id="pwForm" novalidate>
        <div class="field"><label for="p_pw">رمز عبور جدید</label>
          <input class="input" id="p_pw" type="password" dir="ltr" minlength="${MIN_PASSWORD}" autocomplete="new-password" required /></div>
        <button class="btn btn-block" type="submit">تغییر رمز</button>
      </form>

      <div class="form-actions" style="justify-content:center;margin-top:1.4rem">
        <a class="btn" href="#/register">ثبت یادبود</a>
        <button class="btn" id="logoutBtn">${ICON.logout} خروج از حساب</button>
      </div>
    </div>`);

  $('#pwForm').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = e.currentTarget.querySelector('button[type="submit"]');
    const password = $('#p_pw').value;
    if (password.length < MIN_PASSWORD) return toast(`رمز عبور باید حداقل ${MIN_PASSWORD} کاراکتر باشد.`, 'error');
    setBusy(btn, true, 'تغییر رمز');
    const { error } = await db.auth.updateUser({ password });
    setBusy(btn, false, 'تغییر رمز');
    if (error) return toast(authError(error), 'error');
    $('#pwForm').reset();
    toast('رمز عبور تغییر کرد.');
  });

  $('#logoutBtn').addEventListener('click', async () => {
    const { error } = await db.auth.signOut();
    if (error) return toast(dbErrorMessage(error), 'error');
    toast('از حساب خارج شدید.');
    renderAccount();
  });
}
