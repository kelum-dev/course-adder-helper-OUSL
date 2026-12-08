/**
 * Dropdown suggestions under a text input, with mouse and keyboard
 * (↑ ↓ Enter Esc) support.
 */
const MAX_SUGGESTIONS = 10;

/**
 * @param input       the text input
 * @param dropdown    an empty element placed after the input
 * @param search      (query) => matching items
 * @param renderItem  (item) => HTML for one suggestion (must escape its own text)
 * @param onSelect    (item) => void
 */
export function attachAutocomplete({ input, dropdown, search, renderItem, onSelect }) {
  let items = [];
  let active = -1;

  const close = () => {
    dropdown.hidden = true;
    dropdown.innerHTML = '';
    items = [];
    active = -1;
  };

  const highlight = index => {
    active = index;
    [...dropdown.children].forEach((el, i) => el.classList.toggle('active', i === index));
    dropdown.children[index]?.scrollIntoView({ block: 'nearest' });
  };

  const choose = index => {
    const item = items[index];
    close();
    if (item) onSelect(item);
  };

  input.addEventListener('input', () => {
    items = search(input.value.trim()).slice(0, MAX_SUGGESTIONS);
    if (items.length === 0) return close();
    dropdown.innerHTML = items.map((item, i) => `<div data-index="${i}">${renderItem(item)}</div>`).join('');
    dropdown.hidden = false;
    active = -1;
  });

  input.addEventListener('keydown', e => {
    if (dropdown.hidden) return;
    if (e.key === 'ArrowDown') highlight((active + 1) % items.length);
    else if (e.key === 'ArrowUp') highlight((active - 1 + items.length) % items.length);
    else if (e.key === 'Enter' && active >= 0) choose(active);
    else if (e.key === 'Escape') close();
    else return;
    e.preventDefault();
  });

  // mousedown + preventDefault keeps focus in the input, so blur below
  // doesn't close the list before the click lands.
  dropdown.addEventListener('mousedown', e => {
    e.preventDefault();
    const el = e.target.closest('[data-index]');
    if (el) choose(Number(el.dataset.index));
  });

  input.addEventListener('blur', close);

  return { close };
}
