(function () {
  'use strict';

  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));

  /* ---------- Мобільне меню ---------- */
  const toggle = $('#menu-toggle');
  const menu = $('#mobile-menu');

  function setMenu(open) {
    if (!toggle || !menu) return;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Закрити меню' : 'Відкрити меню');
    menu.hidden = !open;
  }
  if (toggle) {
    toggle.addEventListener('click', () => setMenu(toggle.getAttribute('aria-expanded') !== 'true'));
    $$('a', menu).forEach(a => a.addEventListener('click', () => setMenu(false)));
    window.addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });
    window.matchMedia('(min-width: 1024px)').addEventListener('change', e => { if (e.matches) setMenu(false); });
  }

  /* ---------- Модальні вікна (<dialog>) ---------- */
  function openModal(modal) {
    if (!modal) return;
    if (typeof modal.showModal === 'function') modal.showModal();
    else modal.setAttribute('open', '');
    document.body.style.overflow = 'hidden';
  }
  function closeModal(modal) {
    if (!modal) return;
    if (typeof modal.close === 'function') modal.close();
    else { modal.removeAttribute('open'); modal.dispatchEvent(new Event('close')); }
    document.body.style.overflow = '';
  }

  $$('[data-modal-open]').forEach(btn => btn.addEventListener('click', () => {
    setMenu(false);
    const modal = document.getElementById(btn.dataset.modalOpen);
    // Підставляємо вибраний продукт у калькулятор
    const select = modal && $('select[name="product"]', modal);
    if (select && btn.dataset.calc) {
      select.value = btn.dataset.calc;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      const holder = btn.closest('article');
      const title = holder && $('h3', holder);
      const comment = $('textarea[name="comment"]', modal);
      if (btn.dataset.calc === 'other' && title && comment) comment.value = title.textContent.trim();
    }
    openModal(modal);
  }));

  $$('dialog.modal').forEach(modal => {
    modal.addEventListener('click', e => { if (e.target === modal) closeModal(modal); });
    modal.addEventListener('close', () => {
      document.body.style.overflow = '';
      const form = $('form[data-form]', modal);
      if (!form) return;
      form.reset();
      form.hidden = false;
      $('.form-success', modal).hidden = true;
      $('.form-error', modal).hidden = true;
      $$('.is-invalid', form).forEach(f => f.classList.remove('is-invalid'));
      $$('[data-file-label]', form).forEach(l => { l.textContent = l.dataset.default; l.parentElement.classList.remove('has-file'); });
      $$('[data-toggle-target]', form).forEach(c => { document.getElementById(c.dataset.toggleTarget).hidden = true; });
    });
    $$('[data-modal-close]', modal).forEach(b => b.addEventListener('click', () => closeModal(modal)));
  });

  /* ---------- Відправка форм (Netlify Function → Resend) ---------- */
  const ENDPOINT = '/.netlify/functions/send-email';
  // Netlify Functions приймають тіло запиту до ~6 МБ; Base64 збільшує файл на ~33%,
  // тому ліміт для вкладення — 4 МБ (має збігатися з MAX_FILE_BYTES у send-email.js).
  const MAX_FILE_MB = 4;
  const tr = s => (window.EverestI18n ? window.EverestI18n.t(s) : s);

  // Визначає тип форми для бекенду: 'calc' або 'diploma'.
  // Спочатку дивимось на data-form, інакше — на наявні поля.
  function resolveFormType(form) {
    const raw = (form.dataset.form || '').trim().toLowerCase();
    if (raw === 'calc' || raw === 'diploma') return raw;
    if (/calc|kalk|розрах/.test(raw)) return 'calc';
    if (/diplom|диплом/.test(raw)) return 'diploma';
    if (form.elements.product || form.elements.qty) return 'calc';
    if (form.elements.binding) return 'diploma';
    return raw;
  }

  // Читає файл і повертає чистий Base64 (без префікса data:...;base64,)
  function readBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => { const r = String(reader.result); resolve(r.slice(r.indexOf(',') + 1)); };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  // Збирає деталі заявки (українською — для менеджера)
  function collectDetails(form, type) {
    const v = n => (form.elements[n] && form.elements[n].value ? form.elements[n].value.trim() : '');
    const lang = window.EverestI18n && window.EverestI18n.lang() === 'ru' ? 'Російська' : 'Українська';
    if (type === 'diploma') {
      const emboss = form.elements.emboss;
      return {
        'Тип переплету': v('binding'),
        'Колір обкладинки': v('color'),
        'Тиснення': emboss && emboss.checked ? 'Так: ' + (v('emboss_text') || '—') : 'Ні',
        'Мова сайту': lang
      };
    }
    const cfg = window.EVEREST_PRICES;
    const p = cfg && cfg.products[v('product')];
    const d = { 'Тип продукції': p ? p.label : 'Інше (розрахує менеджер)' };
    if (p) {
      const paper = cfg.papers.find(x => x.id === v('paper'));
      const colors = cfg.colors.find(x => x.id === v('colors'));
      d['Формат'] = (p.formats[parseInt(v('format'), 10) || 0] || {}).label;
      d['Папір'] = paper && paper.label;
      d['Друк'] = colors && colors.label;
      if (p.pages) d['Кількість сторінок'] = v('pages');
      d['Додаткова обробка'] = $$('input[name="opt"]:checked', form)
        .map(i => (cfg.options.find(o => o.id === i.value) || {}).label).filter(Boolean).join(', ');
    }
    d['Тираж, шт.'] = v('qty');
    d['Орієнтовна вартість'] = v('estimate') ? v('estimate') + ' ' + (cfg ? cfg.currency : 'грн') : '';
    d['Коментар'] = v('comment');
    d['Мова сайту'] = lang;
    return d;
  }

  /* ---------- Форми у модальних вікнах ---------- */
  $$('form[data-form]').forEach(form => {
    const panel = form.closest('.modal__panel');
    const error = $('.form-error', panel);
    const success = $('.form-success', panel);
    const submitBtn = $('button[type="submit"]', form);
    let sending = false;

    function showError(msg) { error.textContent = msg; error.hidden = false; }

    // Назва вибраного файлу
    $$('input[type="file"]', form).forEach(input => input.addEventListener('change', () => {
      const label = input.nextElementSibling;
      const file = input.files[0];
      label.textContent = file ? file.name : label.dataset.default;
      input.parentElement.classList.toggle('has-file', !!file);
    }));

    // Показ/приховування залежних полів (тиснення)
    $$('[data-toggle-target]', form).forEach(cb => cb.addEventListener('change', () => {
      const target = document.getElementById(cb.dataset.toggleTarget);
      target.hidden = !cb.checked;
      if (cb.checked) $('input', target).focus();
    }));

    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (sending) return;

      // 1. Перевірка полів
      let ok = true;
      $$('[required]', form).forEach(f => {
        const bad = !f.value.trim();
        f.classList.toggle('is-invalid', bad);
        if (bad) ok = false;
      });
      const phone = form.elements.phone;
      if (phone.value && phone.value.replace(/\D/g, '').length < 9) { phone.classList.add('is-invalid'); ok = false; }
      error.hidden = ok;
      if (!ok) { showError(tr('Заповніть обов’язкові поля та перевірте номер телефону.')); return; }

      // 2. Перевірка файлу
      const fileInput = $('input[type="file"]', form);
      const file = fileInput && fileInput.files[0];
      if (file && file.size > MAX_FILE_MB * 1024 * 1024) {
        showError(tr('Файл завеликий. Максимальний розмір — {n} МБ.').replace('{n}', MAX_FILE_MB));
        return;
      }

      // 3. Відправка
      sending = true;
      const label = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = tr('Відправка...');
      try {
        let fileBase64 = '';
        if (file) {
          try { fileBase64 = await readBase64(file); }
          catch (err) { showError(tr('Не вдалося прочитати файл. Спробуйте інший файл.')); return; }
        }
        const formType = resolveFormType(form);
        const res = await fetch(ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            formType,
            name: form.elements.name.value.trim(),
            phone: phone.value.trim(),
            details: collectDetails(form, formType),
            fileName: file ? file.name : '',
            fileBase64
          })
        });
        if (res.status === 200) {
          form.hidden = true;
          success.hidden = false;           // вікно «Дякуємо!» — лише після відповіді 200
        } else if (res.status === 413) {
          showError(tr('Файл завеликий для відправки. Зменште його розмір або надішліть файл на druk_r@ukr.net.'));
        } else {
          showError(tr('Не вдалося надіслати заявку. Спробуйте ще раз або зателефонуйте нам.'));
        }
      } catch (err) {
        showError(tr('Не вдалося надіслати заявку. Спробуйте ще раз або зателефонуйте нам.'));
      } finally {
        sending = false;
        submitBtn.disabled = false;
        submitBtn.textContent = label;
      }
    });
    $$('input, select, textarea', form).forEach(f => f.addEventListener('input', () => f.classList.remove('is-invalid')));
  });

  /* ---------- Фільтр послуг ---------- */
  const filterBtns = $$('[data-filter]');
  filterBtns.forEach(btn => btn.addEventListener('click', () => {
    const f = btn.dataset.filter;
    filterBtns.forEach(b => {
      b.classList.toggle('is-active', b === btn);
      b.setAttribute('aria-pressed', String(b === btn));
    });
    $$('[data-category]').forEach(card => {
      card.classList.toggle('is-hidden', f !== 'all' && !card.dataset.category.split(' ').includes(f));
    });
  }));

  /* ---------- Аккордеон ---------- */
  function setPanel(trigger, open) {
    const panel = document.getElementById(trigger.getAttribute('aria-controls'));
    trigger.setAttribute('aria-expanded', String(open));
    if (panel) panel.style.maxHeight = open ? panel.scrollHeight + 'px' : '0px';
  }
  $$('[data-accordion-trigger]').forEach(trigger => trigger.addEventListener('click', () => {
    const open = trigger.getAttribute('aria-expanded') === 'true';
    const scope = trigger.closest('[data-accordion]') || document;
    $$('[data-accordion-trigger][aria-expanded="true"]', scope).forEach(t => { if (t !== trigger) setPanel(t, false); });
    setPanel(trigger, !open);
  }));
  window.addEventListener('resize', () => {
    $$('[data-accordion-trigger][aria-expanded="true"]').forEach(t => setPanel(t, true));
  });
})();
