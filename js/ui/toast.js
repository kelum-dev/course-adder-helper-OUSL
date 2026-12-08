/** Transient notifications in the bottom-right corner. */
import { $ } from '../utils/dom.js';

const VISIBLE_MS = 2800;
const LEAVE_MS = 300;

/** @param {'success'|'error'|'warn'|''} type */
export function showToast(message, type = '') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
  toast.textContent = message;
  $('toastContainer').appendChild(toast);

  setTimeout(() => {
    toast.classList.add('leaving');
    setTimeout(() => toast.remove(), LEAVE_MS);
  }, VISIBLE_MS);
}
