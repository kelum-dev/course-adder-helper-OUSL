/**
 * Inline-editable course table, used for both the registered list and the
 * queue. Edits write straight into the store; rows are highlighted when
 * critical values are missing or any converted value is set. A lockable
 * table starts with its fields disabled until setEditable(true).
 */
import { TABLE_FIELDS, TYPE_CODES } from '../core/config.js';
import { courseLabel, hasConversion, isMissingCritical } from '../core/course.js';
import { LEVEL3_GPA_WARNING, isLevel3MarkedForGpa } from '../core/gpa.js';
import * as store from '../core/store.js';
import { viewIndices } from '../core/table-view.js';
import { escHtml } from '../utils/dom.js';
import { renderControl } from './field-controls.js';
import { showToast } from './toast.js';

function applyHighlight(row, course) {
  row.classList.toggle('hl-missing', isMissingCritical(course));
  row.classList.toggle('hl-converted', hasConversion(course));
}

function renderRow(course, index, editable) {
  const cells = TABLE_FIELDS.map(field => {
    const attrs = `data-key="${field.key}" aria-label="${escHtml(field.label)}"${editable ? '' : ' disabled'}`;
    return `<td>${renderControl(field, course[field.key], { attrs, compact: true })}</td>`;
  }).join('');

  return `<tr data-index="${index}">
    ${cells}
    <td class="actions">
      <button type="button" class="btn btn-ghost btn-sm" data-action="edit" title="Edit all fields, including hidden ones">✏️ Edit</button>
      <button type="button" class="btn btn-danger btn-sm" data-action="delete" title="Delete course" aria-label="Delete course">🗑</button>
    </td>
  </tr>`;
}

const SORT_ARIA = { asc: 'ascending', desc: 'descending' };

function headerCell(field, view) {
  const label = escHtml(field.label);
  if (!view) return `<th>${label}</th>`;
  const dir = view.sort?.key === field.key ? view.sort.dir : null;
  const arrow = dir === 'asc' ? '▲' : dir === 'desc' ? '▼' : '↕';
  return `<th${dir ? ` aria-sort="${SORT_ARIA[dir]}"` : ''}>
    <button type="button" class="th-sort${dir ? ' active' : ''}" data-sort="${field.key}" title="Sort by ${label}">${label} <span class="sort-arrow" aria-hidden="true">${arrow}</span></button>
  </th>`;
}

/**
 * @param source      store.SOURCES value this table displays
 * @param table       the <table> element
 * @param emptyText   message shown when there are no courses
 * @param onEdit      (source, index) => void – opens the full edit modal
 * @param view        optional search/filter/sort state (see core/table-view.js); when given,
 *                    headers sort on click and only matching rows are shown
 * @param onRender    optional ({ shown, total }) => void, called after every render
 * @param lockable    when true, inline fields start disabled (Edit and Delete still work)
 * @returns {{ render: () => void, setEditable: (on: boolean) => void }}
 */
export function createCourseTable({ source, table, emptyText, onEdit, view = null, onRender = () => {}, lockable = false }) {
  table.innerHTML = '<thead><tr></tr></thead><tbody></tbody>';
  const headRow = table.tHead.rows[0];
  const tbody = table.tBodies[0];
  const columnCount = TABLE_FIELDS.length + 1;
  let editable = !lockable;

  function renderHeader() {
    headRow.innerHTML = `${TABLE_FIELDS.map(f => headerCell(f, view)).join('')}<th>Actions</th>`;
  }

  function render() {
    renderHeader();
    const courses = store.getCourses(source);
    const indices = view ? viewIndices(courses, view) : courses.map((_, i) => i);
    onRender({ shown: indices.length, total: courses.length });
    if (courses.length === 0 || indices.length === 0) {
      const text = courses.length === 0 ? emptyText : 'No courses match the current search and filters.';
      tbody.innerHTML = `<tr><td colspan="${columnCount}" class="empty-cell">${escHtml(text)}</td></tr>`;
      return;
    }
    table.classList.toggle('locked', !editable);
    tbody.innerHTML = indices.map(i => renderRow(courses[i], i, editable)).join('');
    [...tbody.rows].forEach((row, n) => applyHighlight(row, courses[indices[n]]));
  }

  // Header clicks cycle the sort: ascending → descending → stored order.
  headRow.addEventListener('click', e => {
    const button = e.target.closest('[data-sort]');
    if (!button || !view) return;
    const key = button.dataset.sort;
    if (view.sort?.key !== key) view.sort = { key, dir: 'asc' };
    else if (view.sort.dir === 'asc') view.sort = { key, dir: 'desc' };
    else view.sort = null;
    render();
    headRow.querySelector(`[data-sort="${key}"]`)?.focus();
  });

  // Inline edits (selects also fire "input").
  tbody.addEventListener('input', e => {
    const control = e.target.closest('[data-key]');
    if (!control || !editable) return;
    const row = control.closest('tr');
    const index = Number(row.dataset.index);
    store.updateField(source, index, control.dataset.key, control.value);

    // Keep the category in step with the type code, as the forms do.
    const categoryName = control.dataset.key === 'type' && TYPE_CODES[control.value];
    if (categoryName) {
      store.updateField(source, index, 'category', categoryName);
      row.querySelector('[data-key="category"]').value = categoryName;
    }
    const course = store.getCourse(source, index);
    applyHighlight(row, course);
    if (['is-gpa-included', 'level'].includes(control.dataset.key) && isLevel3MarkedForGpa(course)) {
      showToast(`${LEVEL3_GPA_WARNING}: ${courseLabel(course)} will not count towards it`, 'warn');
    }
  });

  // Row actions.
  tbody.addEventListener('click', e => {
    const button = e.target.closest('[data-action]');
    if (!button) return;
    const index = Number(button.closest('tr').dataset.index);

    if (button.dataset.action === 'edit') onEdit(source, index);

    if (button.dataset.action === 'delete') {
      const label = courseLabel(store.getCourse(source, index));
      if (!confirm(`Delete "${label}"?`)) return;
      store.removeCourse(source, index);
      showToast(`Deleted "${label}"`, 'warn');
    }
  });

  // Re-render on list changes; single-cell edits already updated the DOM.
  store.subscribe((changed, reason) => {
    if (changed === source && reason !== 'field') render();
  });

  render();
  return {
    render,
    /** Turn inline editing of the fields on or off. */
    setEditable(on) {
      editable = Boolean(on);
      render();
    },
  };
}
