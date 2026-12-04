// آخرت - صفحه اختصاصی هر متوفی
// نام پدر هرگز در این صفحه واکشی یا نمایش داده نمی‌شود.

import { requireDb, formatJalali, faNum } from './supabase.js';
import { $, $$, esc, ICON, setView, loader, memorialUrl, copyText, toast } from './ui.js';
import { contribute, ACTIVITY_LABELS, PRAYER_LABELS } from './contributions.js';
import { renderBurial, surahPanelShell, paintSurahs, moderationPanel, bindModeration } from './extras.js';

const PUBLIC_MEMORIAL_COLS = 'id,slug,first_name,last_name,gender,birth_date,death_date,image_url,memorial_text,salavat_count,fatiha_count,province_name,city_name,category,burial_section,burial_row,burial_grave';

export async function renderMemorial(slug) {
  setView(loader());
  const db = requireDb();
  const { data: m, error } = await db.from('deceased_public')
    .select(PUBLIC_MEMORIAL_COLS).eq('slug', slug).maybeSingle();
  if (error) throw error;
  if (!m) {
    setView(`<div class="glass empty">این یادبود یافت نشد یا هنوز منتشر نشده است.
      <p><a href="#/">بازگشت به خانه</a></p></div>`);
    return;
  }

  const name = `${esc(m.first_name)} ${esc(m.last_name)}`;
  const photo = m.image_url
    ? `<img src="${esc(m.image_url)}" alt="${name}" decoding="async" />`
    : `<span aria-hidden="true">${ICON.candle}</span>`;

  setView(`
    <section class="memorial-page" data-id="${esc(m.id)}">
      <div class="mem-head">
        <div class="mem-photo">${photo}</div>
        <div class="mem-info">
          <h1>${name}</h1>
          <div class="dates">
            <span>تولد: ${formatJalali(m.birth_date)}</span>
            <span>وفات: ${formatJalali(m.death_date)}</span>
            <span>${esc(m.province_name || '')}${m.city_name ? '، ' + esc(m.city_name) : ''}</span>
          </div>
        </div>
      </div>

      <div class="mem-main">
        ${m.memorial_text ? `<div class="memorial-text">${esc(m.memorial_text)}</div>` : ''}

        <div class="glass act-panel">
          <div class="act-grid">
            <div class="count-box">
              <div class="lbl">صلوات</div>
              <div class="num" id="salavatNum">${faNum(m.salavat_count)}</div>
              <button class="big-btn" data-act="salavat" data-amount="1">ثبت یک صلوات</button>
              <div class="amount-row">
                <input class="input" type="number" inputmode="numeric" min="1" max="1000" id="salavatCustom" placeholder="تعداد دلخواه" aria-label="تعداد دلخواه صلوات" />
                <button class="btn" data-act="salavat" data-custom="salavatCustom">ثبت</button>
              </div>
            </div>
            <div class="count-box">
              <div class="lbl">فاتحه</div>
              <div class="num" id="fatihaNum">${faNum(m.fatiha_count)}</div>
              <button class="big-btn" data-act="fatiha" data-amount="1">قرائت فاتحه</button>
              <div class="amount-row">
                <input class="input" type="number" inputmode="numeric" min="1" max="1000" id="fatihaCustom" placeholder="تعداد دلخواه" aria-label="تعداد دلخواه فاتحه" />
                <button class="btn" data-act="fatiha" data-custom="fatihaCustom">ثبت</button>
              </div>
            </div>
          </div>
        </div>

        ${renderBurial(m)}

        <div class="glass act-panel" id="activities">${loader()}</div>

        ${surahPanelShell()}

        ${moderationPanel()}

        <div class="glass act-panel">
          <h2 class="section-title" style="font-size:1rem;margin-bottom:.8rem">اشتراک‌گذاری یادبود</h2>
          <div class="share-row">
            <button class="btn btn-gold" id="shareBtn">اشتراک‌گذاری</button>
            <button class="btn" id="copyBtn">کپی لینک</button>
          </div>
        </div>
      </div>
    </section>`);

  bindMemorialEvents(m);
  bindModeration(m);
  await paintActivities(m.id);
  await paintSurahs(m);
}

function bindMemorialEvents(m) {
  const url = memorialUrl(m.slug);
  const title = `یادبود ${m.first_name} ${m.last_name} - آخرت`;

  $('#copyBtn').addEventListener('click', () => copyText(url));
  $('#shareBtn').addEventListener('click', async () => {
    if (navigator.share) {
      try { await navigator.share({ title, text: 'یادبود در آخرت', url }); return; }
      catch { /* کاربر اشتراک‌گذاری را لغو کرده */ }
    }
    copyText(url);
  });

  // صلوات و فاتحه (همیشه فعال)
  $$('.memorial-page [data-act]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const kind = btn.dataset.act;
      let amount = Number(btn.dataset.amount || 0);
      if (btn.dataset.custom) {
        amount = Number($('#' + btn.dataset.custom).value);
        if (!Number.isInteger(amount) || amount < 1 || amount > 1000) {
          toast('عددی بین ۱ تا ۱۰۰۰ وارد کنید.', 'error');
          return;
        }
      }
      const res = await contribute(m.id, kind, amount);
      if (res) {
        $('#salavatNum').textContent = faNum(res.salavat);
        $('#fatihaNum').textContent = faNum(res.fatiha);
        if (btn.dataset.custom) $('#' + btn.dataset.custom).value = '';
      }
    });
  });
}

// فعال‌سازی‌های اختیاری یادبود و شمارنده‌هایشان
async function paintActivities(deceasedId) {
  const db = requireDb();
  const [{ data: acts, error: e1 }, { data: prayers, error: e2 }] = await Promise.all([
    db.from('memorial_activities').select('activity_key,quran_total_pages,quran_read_pages,done_count').eq('deceased_id', deceasedId),
    db.from('prayer_counts').select('prayer,count').eq('deceased_id', deceasedId),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;

  const box = $('#activities');
  if (!acts || !acts.length) {
    box.innerHTML = '<p class="hint">برای این یادبود اعمال عبادی اضافه‌ای فعال نشده است.</p>';
    return;
  }

  const items = [];
  for (const a of acts) {
    if (a.activity_key === 'quran') {
      const total = a.quran_total_pages;
      const remaining = total != null ? Math.max(total - a.quran_read_pages, 0) : null;
      items.push(`
        <div class="activity-item">
          <div>
            <strong>${ACTIVITY_LABELS.quran}</strong>
            <div class="hint">خوانده‌شده: ${faNum(a.quran_read_pages)} صفحه${total != null ? ` از ${faNum(total)} · باقی‌مانده: ${faNum(remaining)}` : ''}</div>
          </div>
          <div class="amount-row" style="margin:0">
            <input class="input" type="number" inputmode="numeric" min="1" max="1000" id="quranPages" placeholder="صفحه" style="width:96px" aria-label="تعداد صفحات" />
            <button class="btn btn-small" data-quran="1">ثبت</button>
          </div>
        </div>`);
    } else if (a.activity_key === 'daily_prayers') {
      const byKey = Object.fromEntries((prayers || []).map(p => [p.prayer, p.count]));
      items.push(`
        <div class="activity-item" style="flex-direction:column;align-items:stretch">
          <strong>${ACTIVITY_LABELS.daily_prayers}</strong>
          <div class="act-grid" style="grid-template-columns:repeat(auto-fit,minmax(140px,1fr));margin-top:.6rem">
            ${Object.entries(PRAYER_LABELS).map(([k, label]) => `
              <button class="btn" data-prayer="${k}">${label}
                <span class="pill" style="margin-inline-start:.4rem">${faNum(byKey[k] || 0)}</span></button>`).join('')}
          </div>
        </div>`);
    } else if (ACTIVITY_LABELS[a.activity_key]) {
      items.push(`
        <div class="activity-item">
          <div><strong>${ACTIVITY_LABELS[a.activity_key]}</strong>
            <div class="hint">ثبت‌شده: ${faNum(a.done_count)} بار</div></div>
          <button class="btn btn-small" data-once="${a.activity_key}">ثبت یک بار</button>
        </div>`);
    }
  }

  box.innerHTML = `<h2 class="section-title" style="font-size:1rem">اعمال عبادی</h2>
    <div class="activity-list">${items.join('')}</div>`;

  const id = deceasedId;
  box.querySelectorAll('[data-quran]').forEach(btn => btn.addEventListener('click', async () => {
    const pages = Number($('#quranPages').value);
    if (!Number.isInteger(pages) || pages < 1) { toast('تعداد صفحات را وارد کنید.', 'error'); return; }
    if (await contribute(id, 'quran', pages)) await paintActivities(id);
  }));
  box.querySelectorAll('[data-prayer]').forEach(btn => btn.addEventListener('click', async () => {
    if (await contribute(id, btn.dataset.prayer, 1)) await paintActivities(id);
  }));
  box.querySelectorAll('[data-once]').forEach(btn => btn.addEventListener('click', async () => {
    if (await contribute(id, btn.dataset.once, 1)) await paintActivities(id);
  }));
}
