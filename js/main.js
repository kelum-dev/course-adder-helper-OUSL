/**
 * Entry point: loads the predefined course list and wires up every view.
 *
 *   core/      – config, course rules, GPA maths, state store (no DOM)
 *   services/  – file loading / saving
 *   ui/        – one module per part of the page
 *   utils/     – generic helpers
 */
import { PREDEFINED_DB_URL } from './core/config.js';
import * as store from './core/store.js';
import { fetchJson } from './services/file-io.js';
import { initAddForm } from './ui/add-form.js';
import { initEditModal } from './ui/edit-modal.js';
import { initQueueView } from './ui/queue-view.js';
import { initRegisteredView } from './ui/registered-view.js';
import { initStatsView } from './ui/stats-view.js';
import { initTabs } from './ui/tabs.js';
import { showToast } from './ui/toast.js';

async function loadPredefinedCourses() {
  try {
    store.setPredefined(await fetchJson(PREDEFINED_DB_URL));
  } catch (err) {
    showToast(`Could not load ${PREDEFINED_DB_URL} (${err.message}); course suggestions are unavailable`, 'warn');
  }
}

function init() {
  initTabs();
  initEditModal();
  initRegisteredView();
  initAddForm();
  initQueueView();
  initStatsView();
  loadPredefinedCourses();
}

init();
