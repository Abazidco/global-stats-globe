import Fuse from 'fuse.js';

const MAX_RESULTS = 60;

/** Search box, topic chips and result list. Calls onPick(id) when an indicator is chosen. */
export function initSearch({ indicators, onPick }) {
  const input = document.getElementById('q');
  const chips = document.getElementById('topics');
  const list = document.getElementById('results');
  const count = document.getElementById('count');
  const fuse = new Fuse(indicators, {
    keys: [{ name: 'name', weight: 3 }, 'topic', 'source', 'id'],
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
  chips.append(chip('All', ''), ...Object.keys(topics).sort().map((t) => chip(t, t)));

  function render() {
    const hadFocus = list.contains(document.activeElement); // rebuilding the list would drop keyboard focus
    const q = input.value.trim();
    const matches = (q ? fuse.search(q).map((r) => r.item) : indicators).filter((m) => !topic || m.topic === topic);
    for (const b of chips.children) b.setAttribute('aria-pressed', String(b.dataset.topic === topic));
    count.textContent = `${matches.length.toLocaleString('en')} ${q ? 'matches' : 'indicators'}`
      + (matches.length > MAX_RESULTS ? ` · showing ${MAX_RESULTS}` : '');

    list.replaceChildren(...matches.slice(0, MAX_RESULTS).map((m) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'result';
      if (m.id === current) b.setAttribute('aria-current', 'true');
      const name = document.createElement('span');
      name.textContent = m.name;
      const sub = document.createElement('small');
      sub.textContent = `${m.source} · ${m.years[0]}–${m.years[1]} · ${m.countries} countries`;
      b.append(name, sub);
      b.addEventListener('click', () => onPick(m.id));
      return b;
    }));
    if (!matches.length) list.textContent = 'No indicators match. Try another word or topic.';
    if (hadFocus) list.querySelector('[aria-current]')?.focus();
  }

  input.addEventListener('input', render);
  render();
  return { setCurrent(id) { current = id; render(); } };
}
