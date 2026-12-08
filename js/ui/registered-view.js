/**
 * "Upload & Registered" tab: JSON upload, the registered courses table
 * and the download of the updated list.
 */
import { hasConversion, isMissingCritical } from '../core/course.js';
import * as store from '../core/store.js';
import { downloadJson, readCoursesFile } from '../services/file-io.js';
import { $ } from '../utils/dom.js';
import { createCourseTable } from './course-table.js';
import { openEditModal } from './edit-modal.js';
import { showToast } from './toast.js';

async function handleFile(file) {
  let courses;
  try {
    courses = await readCoursesFile(file);
  } catch (err) {
    showToast(`Could not read ${file.name}: ${err.message}`, 'error');
    return;
  }
  // Outside the try: a rendering bug must not be reported as a bad file.
  const existing = store.getCourses(store.SOURCES.REGISTERED).length;
  if (existing > 0 && !confirm(`Replace the ${existing} registered courses currently loaded?`)) return;
  store.setRegistered(courses);
  showToast(`Loaded ${courses.length} courses from ${file.name}`, 'success');
}

function initUploadZone() {
  const zone = $('uploadZone');
  const input = $('fileInput');

  zone.addEventListener('click', () => input.click());
  zone.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      input.click();
    }
  });
  zone.addEventListener('dragover', e => {
    e.preventDefault();
    zone.classList.add('drag-over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  });
  input.addEventListener('change', () => {
    if (input.files[0]) handleFile(input.files[0]);
    input.value = ''; // allow re-uploading the same file
  });
}

function download() {
  const queued = store.getCourses(store.SOURCES.QUEUE).length;
  if (queued > 0) {
    showToast(`${queued} queued course(s) are not registered yet and are not included`, 'warn');
  }
  const date = new Date().toISOString().slice(0, 10);
  downloadJson(store.getCourses(store.SOURCES.REGISTERED), `registered-courses-${date}.json`);
  showToast('File downloaded', 'success');
}

function renderHeader() {
  const courses = store.getCourses(store.SOURCES.REGISTERED);
  $('regCount').textContent = courses.length;
  $('missingCount').textContent = `⚠️ ${courses.filter(isMissingCritical).length} missing fields`;
  $('convertedCount').textContent = `🔄 ${courses.filter(hasConversion).length} converted`;
  $('btnDownload').disabled = courses.length === 0;
}

export function initRegisteredView() {
  initUploadZone();
  $('btnDownload').addEventListener('click', download);

  createCourseTable({
    source: store.SOURCES.REGISTERED,
    table: $('registeredTable'),
    emptyText: 'No registered courses yet. Upload a JSON file above, or register courses from the "Add Courses" tab.',
    onEdit: openEditModal,
  });

  store.subscribe(source => {
    if (source === store.SOURCES.REGISTERED) renderHeader();
  });
  renderHeader();
}
