/** Top navigation tabs. Buttons carry data-tab="<panel id>". */
import { $ } from '../utils/dom.js';

export function initTabs() {
  const buttons = document.querySelectorAll('#navTabs [data-tab]');
  buttons.forEach(button => {
    button.addEventListener('click', () => {
      buttons.forEach(b => {
        const active = b === button;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
        $(b.dataset.tab).classList.toggle('active', active);
      });
    });
  });
}
