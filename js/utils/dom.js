/** Small DOM helpers. */

export const $ = id => document.getElementById(id);

/** Escape a value for safe use in HTML text and attribute values. */
export function escHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Render a value for a read-only table cell, with a dash for empty values. */
export const cell = value => (value === undefined || value === null || value === '' ? '–' : escHtml(value));
