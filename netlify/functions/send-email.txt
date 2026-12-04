'use strict';

/**
 * Netlify Function: приймає заявку з форм сайту та надсилає її менеджеру через Resend.
 *
 * Змінна середовища (Netlify → Site configuration → Environment variables):
 *   RESEND_API_KEY — API-ключ з https://resend.com/api-keys
 * Пошта отримувача вказана нижче в MANAGER_EMAILS.
 *
 * Тіло запиту (JSON):
 *   { formType: 'calc' | 'diploma', name, phone, details, fileName, fileBase64 }
 *   details — об'єкт «назва поля → значення» або рядок.
 */

// Куди надходять заявки. Для onboarding@resend.dev це має бути пошта,
// з якою ви зареєстровані в Resend. Кілька адрес — через кому.
const MANAGER_EMAILS = ['den.youtube123@gmail.com'];

// Netlify Functions приймають тіло запиту до ~6 МБ, а Base64 збільшує файл на ~33%,
// тому безпечний ліміт для самого файлу — 4 МБ.
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const ALLOWED_EXT = ['pdf', 'tif', 'tiff', 'ai', 'zip', 'jpg', 'jpeg', 'png'];
const FORM_TITLES = {
  calc: 'Розрахунок вартості',
  diploma: 'Прошивка диплома онлайн'
};

// Допустимі синоніми formType → канонічне значення
const FORM_ALIASES = {
  calc: 'calc',
  calculator: 'calc',
  calculation: 'calc',
  kalkulyator: 'calc',
  'calc-form': 'calc',
  diploma: 'diploma',
  diplom: 'diploma',
  'diploma-form': 'diploma'
};

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify(body)
});

const clip = (value, max) => String(value == null ? '' : value).trim().slice(0, max);
const oneLine = value => value.replace(/[\r\n]+/g, ' ');
const esc = value => String(value).replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

// Визначає тип форми: за formType, а якщо він невідомий — за вмістом details
function resolveFormType(data) {
  const raw = String(data.formType || '').trim().toLowerCase();
  if (FORM_ALIASES[raw]) return FORM_ALIASES[raw];
  const d = data.details;
  if (d && typeof d === 'object') {
    if ('Тип продукції' in d) return 'calc';
    if ('Тип переплету' in d) return 'diploma';
  }
  return '';
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return json(405, { error: 'Method not allowed' });
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error('RESEND_API_KEY is not set');
    return json(500, { error: 'Server is not configured' });
  }

  let data;
  try {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body || '', 'base64').toString('utf8')
      : (event.body || '');
    data = JSON.parse(raw);
  } catch (e) {
    return json(400, { error: 'Invalid JSON' });
  }
  if (!data || typeof data !== 'object') return json(400, { error: 'Invalid JSON' });

  // --- Перевірка полів ---
  const formType = resolveFormType(data);
  if (!formType) {
    console.error('Unknown formType received:', JSON.stringify(data.formType));
    return json(400, { error: 'Unknown formType', received: clip(data.formType, 50) });
  }

  const name = oneLine(clip(data.name, 100));
  const phone = oneLine(clip(data.phone, 40));
  if (!name) return json(400, { error: 'Name is required' });
  if (phone.replace(/\D/g, '').length < 9) return json(400, { error: 'Phone is invalid' });

  // details: об'єкт або рядок → рядки таблиці
  const rows = [];
  if (data.details && typeof data.details === 'object') {
    Object.keys(data.details).slice(0, 30).forEach(key => {
      const value = clip(data.details[key], 2000);
      if (value) rows.push([clip(key, 100), value]);
    });
  } else if (data.details) {
    rows.push(['Деталі', clip(data.details, 4000)]);
  }

  // --- Вкладення ---
  const attachments = [];
  let attachedName = '';
  const fileBase64 = typeof data.fileBase64 === 'string' ? data.fileBase64 : '';
  if (fileBase64) {
    const fileName = clip(data.fileName, 150).replace(/[\\/:*?"<>|\r\n]+/g, '_') || 'file';
    const ext = (fileName.split('.').pop() || '').toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) return json(400, { error: 'File type is not allowed' });
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(fileBase64)) return json(400, { error: 'Invalid file data' });

    const padding = fileBase64.endsWith('==') ? 2 : fileBase64.endsWith('=') ? 1 : 0;
    const bytes = Math.floor(fileBase64.length * 3 / 4) - padding;
    if (bytes > MAX_FILE_BYTES) return json(413, { error: 'File is too large' });

    attachments.push({ filename: fileName, content: fileBase64 });
    attachedName = fileName;
  }

  // --- Лист ---
  const title = FORM_TITLES[formType];
  const allRows = [['Ім’я', name], ['Телефон', phone]].concat(rows);
  if (attachedName) allRows.push(['Файл', attachedName + ' (у вкладенні)']);

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#0F172A">
  <h2 style="margin:0 0 12px;color:#1E3A8A">${esc(title)}</h2>
  <table cellpadding="8" cellspacing="0" style="border-collapse:collapse;border:1px solid #CBD5E1">
    ${allRows.map(([k, v]) => `<tr>
      <td style="border:1px solid #CBD5E1;background:#F1F5F9;font-weight:bold;vertical-align:top">${esc(k)}</td>
      <td style="border:1px solid #CBD5E1;white-space:pre-wrap">${k === 'Телефон'
        ? `<a href="tel:${esc(v.replace(/[^\d+]/g, ''))}">${esc(v)}</a>` : esc(v)}</td>
    </tr>`).join('')}
  </table>
  <p style="color:#64748B;font-size:13px;margin-top:16px">Заявка із сайту Everest</p>
</div>`;
  const text = title + '\n\n' + allRows.map(([k, v]) => `${k}: ${v}`).join('\n');

  const payload = {
    from: 'Everest Site <onboarding@resend.dev>',
    to: MANAGER_EMAILS,
    subject: `Everest: ${title} — ${name}`,
    html,
    text
  };
  if (attachments.length) payload.attachments = attachments;

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      console.error('Resend error', res.status, await res.text());
      return json(502, { error: 'Email service error' });
    }
    return json(200, { ok: true });
  } catch (e) {
    console.error('Resend request failed', e);
    return json(502, { error: 'Email service unavailable' });
  }
};
