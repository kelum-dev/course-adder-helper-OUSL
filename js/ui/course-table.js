/**
 * Inline-editable course table, used for both the registered list and the
 * queue. Edits write straight into the store; rows are highlighted when
 * critical values are missing or a converted level/credit is set.
 */
import { TABLE_FIELDS, TYPE_CODES } from '../core/config.js';
import { courseLabel, hasConversion, isMissingCritical } from '../core/course.js';
import * as store from '../core/store.js';
import { escHtml } from '../utils/dom.js';
import { renderControl } from './field-controls.js';
import { showToast } from './toast.js';

function applyHighlight(row, course) {
  row.classList.toggle('hl-missing', isMissingCritical(course));
  row.classList.toggle('hl-converted', hasConversion(course));
}

function renderRow(course, index) {
  const cells = TABLE_FIELDS.map(field => {
    const attrs = `data-key="${field.key}" aria-label="${escHtml(field.label)}"`;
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

/**
 * @param source      store.SOURCES value this table displays
 * @param table       the <table> element
 * @param emptyText   message shown when there are no courses
 * @param onEdit      (source, index) => void – opens the full edit modal
 */
export function createCourseTable({ source, table, emptyText, onEdit }) {
  table.innerHTML = `
    <thead><tr>${TABLE_FIELDS.map(f => `<th>${escHtml(f.label)}</th>`).join('')}<th>Actions</th></tr></thead>
    <tbody></tbody>`;
  const tbody = table.tBodies[0];
  const columnCount = TABLE_FIELDS.length + 1;

  function render() {
    const courses = store.getCourses(source);
    if (courses.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${columnCount}" class="empty-cell">${escHtml(emptyText)}</td></tr>`;
      return;
    }
    tbody.innerHTML = courses.map(renderRow).join('');
    [...tbody.rows].forEach((row, i) => applyHighlight(row, courses[i]));
  }

  // Inline edits (selects also fire "input").
  tbody.addEventListener('input', e => {
    const control = e.target.closest('[data-key]');
    if (!control) return;
    const row = control.closest('tr');
    const index = Number(row.dataset.index);
    store.updateField(source, index, control.dataset.key, control.value);

    // Keep the category in step with the type code, as the forms do.
    const categoryName = control.dataset.key === 'type' && TYPE_CODES[control.value];
    if (categoryName) {
      store.updateField(source, index, 'category', categoryName);
      row.querySelector('[data-key="category"]').value = categoryName;
    }
    applyHighlight(row, store.getCourse(source, index));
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
}
