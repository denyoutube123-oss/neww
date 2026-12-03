/* Переклад сайту UA ⇄ RU.
   Вихідний текст у HTML — українською. Російські відповідники беруться зі
   словника window.EVEREST_RU (js/i18n-ru.js): ключ — український рядок,
   значення — російський. Нові елементи, що додає JS, перекладаються автоматично. */
(function () {
  'use strict';
  const RU = window.EVEREST_RU || {};
  const KEY = 'everest-lang';
  const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
  const norm = s => s.replace(/\s+/g, ' ').trim();
  const textStore = new WeakMap();   // text node -> {ua, ru}
  const attrStore = new WeakMap();   // element   -> {attr: {ua, ru}}
  let lang = 'ua';

  function t(ua) {
    if (lang !== 'ru') return ua;
    return RU[norm(ua)] || ua;
  }

  function translateText(node) {
    const cur = node.nodeValue;
    const rec = textStore.get(node);
    if (lang === 'ru') {
      if (rec && cur === rec.ru) return;
      const key = norm(cur);
      if (!key || !RU[key]) return;
      const m = cur.match(/^(\s*)[\s\S]*?(\s*)$/);
      const out = m[1] + RU[key] + m[2];
      textStore.set(node, { ua: cur, ru: out });
      node.nodeValue = out;
    } else if (rec && cur === rec.ru) {
      node.nodeValue = rec.ua;
      textStore.delete(node);
    }
  }

  function translateAttrs(el) {
    const names = el.tagName === 'META' && el.getAttribute('name') === 'description' ? ['content'] : ATTRS;
    names.forEach(a => {
      if (!el.hasAttribute(a)) return;
      const store = attrStore.get(el) || {};
      const rec = store[a];
      const cur = el.getAttribute(a);
      if (lang === 'ru') {
        if (rec && cur === rec.ru) return;
        const ru = RU[norm(cur)];
        if (!ru) return;
        store[a] = { ua: cur, ru };
        attrStore.set(el, store);
        el.setAttribute(a, ru);
      } else if (rec && cur === rec.ru) {
        el.setAttribute(a, rec.ua);
        delete store[a];
      }
    });
  }

  function apply(root) {
    root = root || document.documentElement;
    if (root.nodeType === 3) { translateText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: n => /^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.parentNode.nodeName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(translateText);
    const scope = root.nodeType === 9 ? root.documentElement : root;
    if (scope.matches && scope.matches('[placeholder],[title],[aria-label],[alt],meta')) translateAttrs(scope);
    scope.querySelectorAll('[placeholder],[title],[aria-label],[alt],meta[name="description"]').forEach(translateAttrs);
  }

  const observer = new MutationObserver(muts => {
    if (lang !== 'ru') return;
    observer.disconnect();
    muts.forEach(m => {
      if (m.type === 'characterData') translateText(m.target);
      else m.addedNodes.forEach(n => apply(n));
    });
    start();
  });
  function start() { observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true }); }

  function setLang(next, persist) {
    lang = next === 'ru' ? 'ru' : 'ua';
    if (persist !== false) { try { localStorage.setItem(KEY, lang); } catch (e) {} }
    observer.disconnect();
    document.documentElement.lang = lang === 'ru' ? 'ru' : 'uk';
    apply(document.documentElement);
    document.querySelectorAll('.lang-switch button').forEach(b => {
      const active = b.dataset.lang === lang;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    start();
    document.dispatchEvent(new CustomEvent('langchange', { detail: { lang } }));
  }

  document.querySelectorAll('.lang-switch button').forEach(b => b.addEventListener('click', () => setLang(b.dataset.lang)));

  window.EverestI18n = { t, lang: () => lang, setLang, apply };

  let initial = 'ua';
  try {
    const q = new URLSearchParams(location.search).get('lang');
    initial = q === 'ru' || q === 'ua' ? q : (localStorage.getItem(KEY) || 'ua');
  } catch (e) {}
  setLang(initial, false);
})();
