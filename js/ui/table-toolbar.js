/**
 * Search box, filter dropdowns, "problems only" and "allow editing" switches shown above a
 * course table. It edits a view state (see core/table-view.js) and asks
 * the table to re-render; the stored courses are never changed.
 */
import { CRITICAL_FIELDS, FIELD_BY_KEY, TYPE_CODES } from '../core/config.js';
import { BLANK, FILTER_KEYS, emptyViewState, filterOptions, isFiltered } from '../core/table-view.js';
import { escHtml } from '../utils/dom.js';

const optionLabel = (key, value) => (key === 'type' && TYPE_CODES[value] ? `${value} – ${TYPE_CODES[value]}` : value);

function renderOptions(key, courses, selected) {
  const { values, hasBlank } = filterOptions(courses, key);
  // Keep a chosen value listed even if no course has it any more, so the dropdown shows the active filter.
  if (selected && selected !== BLANK && !values.includes(selected)) values.push(selected);
  const label = FIELD_BY_KEY[key].label;
  const option = (value, text) =>
    `<option value="${escHtml(value)}"${value === selected ? ' selected' : ''}>${escHtml(text)}</option>`;
  return [
    option('', `${label}: All`),
    ...values.map(v => option(v, optionLabel(key, v))),
    ...(hasBlank || selected === BLANK ? [option(BLANK, `${label}: (empty)`)] : []),
  ].join('');
}

/**
 * @param container  element the toolbar is rendered into
 * @param idPrefix   prefix for element ids (e.g. "reg")
 * @param view       view state object, edited in place
 * @param getCourses () => the stored courses the table shows
 * @param onChange   () => void – re-render the table
 * @param onEditToggle optional (on: boolean) => void; when given, an "Allow editing" tick box
 *                   is shown, unticked by default
 * @returns {{ refresh: () => void, reset: () => void, showCount: ({ shown, total }) => void }}
 */
export function createTableToolbar({ container, idPrefix, view, getCourses, onChange, onEditToggle = null }) {
  const problemsTitle = `Rows highlighted for a missing ${CRITICAL_FIELDS.map(k => FIELD_BY_KEY[k].label).join(', ')}`;
  container.innerHTML = `
    <input type="search" id="${idPrefix}Search" class="toolbar-search" placeholder="🔍 Search code or name…"
           aria-label="Search by course code or name" autocomplete="off">
    ${FILTER_KEYS.map(key => `<select data-filter="${key}" aria-label="Filter by ${escHtml(FIELD_BY_KEY[key].label)}"></select>`).join('')}
    <label class="toolbar-check" title="${escHtml(problemsTitle)}">
      <input type="checkbox" id="${idPrefix}ProblemsOnly"> ⚠️ Problems only
    </label>
    <button type="button" class="btn btn-ghost btn-sm" id="${idPrefix}ClearFilters">✖ Clear filters</button>
    ${onEditToggle ? `<label class="toolbar-check" title="Edit fields directly in the table. ✏️ Edit and 🗑 always work.">
      <input type="checkbox" id="${idPrefix}AllowEdit"> ✏️ Allow editing
    </label>` : ''}
    <span class="toolbar-count" id="${idPrefix}Showing" aria-live="polite"></span>`;

  const search = container.querySelector(`#${idPrefix}Search`);
  const problems = container.querySelector(`#${idPrefix}ProblemsOnly`);
  const clear = container.querySelector(`#${idPrefix}ClearFilters`);
  const count = container.querySelector(`#${idPrefix}Showing`);
  const selects = [...container.querySelectorAll('[data-filter]')];
  const allowEdit = container.querySelector(`#${idPrefix}AllowEdit`);

  function syncControls() {
    const courses = getCourses();
    search.value = view.search;
    problems.checked = view.problemsOnly;
    for (const select of selects) {
      const key = select.dataset.filter;
      select.innerHTML = renderOptions(key, courses, view.filters[key] ?? '');
      select.classList.toggle('active', Boolean(view.filters[key]));
    }
    clear.disabled = !isFiltered(view);
  }

  function changed() {
    clear.disabled = !isFiltered(view);
    onChange();
  }

  search.addEventListener('input', () => {
    view.search = search.value;
    changed();
  });
  problems.addEventListener('change', () => {
    view.problemsOnly = problems.checked;
    changed();
  });
  container.addEventListener('change', e => {
    const key = e.target.dataset?.filter;
    if (!key) return;
    if (e.target.value) view.filters[key] = e.target.value;
    else delete view.filters[key];
    e.target.classList.toggle('active', Boolean(e.target.value));
    changed();
  });
  allowEdit?.addEventListener('change', () => onEditToggle(allowEdit.checked));
  clear.addEventListener('click', () => {
    Object.assign(view, { search: '', filters: {}, problemsOnly: false });
    syncControls();
    onChange();
    search.focus();
  });

  syncControls();

  return {
    /** Rebuild the dropdown options from the current courses. */
    refresh: syncControls,
    /** Clear search, filters and sort (e.g. after a new file is loaded). */
    reset() {
      Object.assign(view, emptyViewState());
      syncControls();
    },
    showCount({ shown, total }) {
      count.textContent = total === 0 ? '' : `Showing ${shown} of ${total}`;
    },
  };
}
