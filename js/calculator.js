/* Калькулятор вартості у модальному вікні. Ціни — у js/prices.js */
(function () {
  'use strict';
  const cfg = window.EVEREST_PRICES;
  const form = document.querySelector('#calc-modal form');
  if (!cfg || !form) return;
  const i18n = window.EverestI18n || { t: s => s, lang: () => 'ua' };
  const q = s => form.querySelector(s);

  const el = {
    product: q('[name="product"]'), format: q('[name="format"]'), paper: q('[name="paper"]'),
    colors: q('[name="colors"]'), qty: q('[name="qty"]'), pages: q('[name="pages"]'),
    options: q('#calc-options'), sum: q('[data-calc-sum]'), note: q('[data-calc-note]'), estimate: q('[name="estimate"]')
  };
  const rows = {};
  form.querySelectorAll('[data-calc-row]').forEach(r => { rows[r.dataset.calcRow] = r; });

  const fmt = (n, d) => n.toLocaleString(i18n.lang() === 'ru' ? 'ru-RU' : 'uk-UA',
    { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  function opt(value, text) { const o = document.createElement('option'); o.value = value; o.textContent = text; return o; }

  el.product.append(opt('', 'Оберіть продукцію'));
  Object.keys(cfg.products).forEach(k => el.product.append(opt(k, cfg.products[k].label)));
  el.product.append(opt('other', 'Інше (розрахує менеджер)'));
  cfg.papers.forEach(p => el.paper.append(opt(p.id, p.label)));
  cfg.colors.forEach(c => el.colors.append(opt(c.id, c.label)));

  function selectedOptions() {
    return Array.from(form.querySelectorAll('input[name="opt"]:checked'))
      .map(i => cfg.options.find(o => o.id === i.value)).filter(Boolean);
  }

  function update() {
    const key = el.product.value;
    const p = cfg.products[key];
    const qty = parseInt(el.qty.value, 10);
    let sum = '—', note, estimate = '';

    if (!key) note = 'Оберіть продукцію та вкажіть тираж.';
    else if (!p) note = 'Вартість нестандартних виробів розрахує менеджер.';
    else if (!qty || qty < 1) note = 'Вкажіть тираж, щоб побачити орієнтовну вартість.';
    else {
      const f = p.formats[parseInt(el.format.value, 10) || 0];
      const paper = cfg.papers.find(x => x.id === el.paper.value) || cfg.papers[0];
      const col = cfg.colors.find(x => x.id === el.colors.value) || cfg.colors[1];
      const disc = cfg.discounts.reduce((d, tier) => qty >= tier[0] ? tier[1] : d, 1);
      let base = p.unit;
      if (p.pages) {
        let pg = parseInt(el.pages.value, 10) || p.pages.default;
        pg = Math.max(p.pages.min, Math.ceil(pg / p.pages.step) * p.pages.step);
        base = p.perPage * pg;
      }
      const unit = base * f.k * paper.k * col.k * disc;
      let total = p.setup + unit * qty;
      selectedOptions().forEach(o => { total += (o.setup || 0) + o.perUnit * qty; });
      total = Math.max(total, cfg.minOrder);
      sum = fmt(Math.round(total)) + ' ' + cfg.currency;
      note = '≈ ' + fmt(total / qty, 2) + ' ' + cfg.currency + ' ' + i18n.t('за шт.');
      estimate = String(Math.round(total));
    }
    el.sum.textContent = sum;
    el.note.textContent = note;
    el.estimate.value = estimate;
  }

  function onProduct() {
    const key = el.product.value;
    const p = cfg.products[key];
    ['format', 'paper', 'colors', 'options'].forEach(r => { rows[r].hidden = !p; });
    rows.pages.hidden = !(p && p.pages);
    el.format.replaceChildren();
    el.options.replaceChildren();
    if (p) {
      p.formats.forEach((f, i) => el.format.append(opt(String(i), f.label)));
      el.paper.value = p.paper || cfg.papers[0].id;
      el.colors.value = '4+0';
      if (p.pages) el.pages.value = p.pages.default;
      cfg.options.filter(o => !o.only || o.only.indexOf(key) !== -1).forEach(o => {
        const l = document.createElement('label');
        l.className = 'swatch';
        l.innerHTML = '<input type="checkbox" name="opt"><span></span>';
        l.querySelector('input').value = o.id;
        l.querySelector('span').textContent = o.label;
        el.options.append(l);
      });
    }
    update();
  }

  el.product.addEventListener('change', onProduct);
  form.addEventListener('input', e => { if (e.target !== el.product) update(); });
  form.addEventListener('change', e => { if (e.target !== el.product) update(); });
  form.addEventListener('reset', () => setTimeout(onProduct, 0));
  document.addEventListener('langchange', update);
  onProduct();
})();
