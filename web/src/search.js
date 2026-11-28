import Fuse from 'fuse.js';
import { locale, t } from './i18n.js';

const MAX_RESULTS = 60;

/** Search box, topic chips and result list. Calls onPick(id) when an indicator is chosen. */
export function initSearch({ indicators, onPick }) {
  const input = document.getElementById('q');
  const chips = document.getElementById('topics');
  const list = document.getElementById('results');
  const count = document.getElementById('count');
  const fuse = new Fuse(indicators, {
    keys: [{ name: 'name', weight: 3 }, 'name_en', 'topic', 'source', 'id'], // English names still find a statistic
    threshold: 0.35,
    ignoreLocation: true,
  });
  let topic = '';
  let current = '';

  const topics = {};
  for (const m of indicators) topics[m.topic] = (topics[m.topic] || 0) + 1;
  const chip = (label, value) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = label;
    b.dataset.topic = value;
    b.addEventListener('click', () => { topic = topic === value ? '' : value; render(); });
    return b;
  };
  chips.append(chip(t('topic.All'), ''), ...Object.keys(topics).sort().map((k) => chip(t(`topic.${k}`), k)));

  function render() {
    const hadFocus = list.contains(document.activeElement); // rebuilding the list would drop keyboard focus
    const q = input.value.trim();
    const matches = (q ? fuse.search(q).map((r) => r.item) : indicators).filter((m) => !topic || m.topic === topic);
    for (const b of chips.children) b.setAttribute('aria-pressed', String(b.dataset.topic === topic));
    const n = matches.length.toLocaleString(locale());
    count.textContent = t(q ? 'countMatches' : 'countIndicators', { n })
      + (matches.length > MAX_RESULTS ? t('countShowing', { max: MAX_RESULTS }) : '');

    list.replaceChildren(...matches.slice(0, MAX_RESULTS).map((m) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'result';
      if (m.id === current) b.setAttribute('aria-current', 'true');
      const name = document.createElement('span');
      name.textContent = m.name;
      if (m.englishName) {
        name.lang = 'en';
        name.className = 'en';
        name.title = t('englishOnly');
      }
      const sub = document.createElement('small');
      sub.textContent = t('resultSub', { source: m.source, from: m.years[0], to: m.years[1], n: m.countries });
      b.append(name, sub);
      b.addEventListener('click', () => onPick(m.id));
      return b;
    }));
    if (!matches.length) list.textContent = t('noMatch');
    if (hadFocus) list.querySelector('[aria-current]')?.focus();
  }

  input.addEventListener('input', render);
  render();
  return { setCurrent(id) { current = id; render(); } };
}
