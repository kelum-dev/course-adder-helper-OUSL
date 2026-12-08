/**
 * Generates inputs/selects from the COURSE_FIELDS schema. Shared by the
 * add form, the edit modal and the inline-editable tables.
 */
import { COURSE_FIELDS, TYPE_CODES } from '../core/config.js';
import { escHtml } from '../utils/dom.js';

const toOption = o => (typeof o === 'object' ? o : { value: o, label: String(o) });

/**
 * @param field     schema entry from COURSE_FIELDS
 * @param value     current value
 * @param attrs     extra HTML attributes (already escaped)
 * @param compact   show raw values in selects (used in narrow table cells)
 * @param emptyLabel text of the blank option
 */
export function renderControl(field, value, { attrs = '', compact = false, emptyLabel = '' } = {}) {
  const current = String(value ?? '');

  if (field.control === 'select') {
    const options = field.options.map(toOption);
    // Keep unexpected values (e.g. from an uploaded file) instead of silently dropping them.
    if (current !== '' && !options.some(o => String(o.value) === current)) {
      options.push({ value: current, label: current });
    }
    const optionHtml = options.map(o => {
      const selected = String(o.value) === current ? ' selected' : '';
      return `<option value="${escHtml(o.value)}"${selected}>${escHtml(compact ? o.value : o.label)}</option>`;
    }).join('');
    return `<select ${attrs}><option value="">${escHtml(emptyLabel)}</option>${optionHtml}</select>`;
  }

  const placeholder = field.placeholder && !compact ? ` placeholder="${escHtml(field.placeholder)}"` : '';
  return `<input type="${field.control}" value="${escHtml(current)}"${placeholder} ${attrs}>`;
}

/** A labelled form group whose control has id `${idPrefix}${field.key}`. */
export function renderFormGroup(field, value, idPrefix, { extraHtml = '', groupClass = '' } = {}) {
  const id = `${idPrefix}${field.key}`;
  const hint = field.hidden ? ' <span class="hint">[hidden]</span>' : '';
  const required = field.required ? ' *' : '';
  return `
    <div class="form-group ${groupClass}" data-group="${field.key}"${field.hidden ? ' data-hidden-field' : ''}>
      <label for="${id}">${escHtml(field.label)}${required}${hint}</label>
      ${renderControl(field, value, { attrs: `id="${id}" autocomplete="off"`, emptyLabel: '– Select –' })}
      ${extraHtml}
    </div>`;
}

/** Read every schema field's control within a form, keyed by field key. */
export function readFormValues(idPrefix) {
  const values = {};
  for (const field of COURSE_FIELDS) {
    const el = document.getElementById(`${idPrefix}${field.key}`);
    if (el) values[field.key] = el.value.trim();
  }
  return values;
}

/** Selecting a type code fills in the matching category name. */
export function linkTypeToCategory(idPrefix) {
  const typeEl = document.getElementById(`${idPrefix}type`);
  const categoryEl = document.getElementById(`${idPrefix}category`);
  typeEl?.addEventListener('change', () => {
    if (TYPE_CODES[typeEl.value]) categoryEl.value = TYPE_CODES[typeEl.value];
  });
}
