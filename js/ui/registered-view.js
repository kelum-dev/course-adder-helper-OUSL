/**
 * "Upload & Registered" tab: JSON upload, the registered courses table
 * and the download of the updated list.
 */
import { hasConversion, isMissingCritical } from '../core/course.js';
import { LEVEL3_GPA_WARNING, isLevel3MarkedForGpa } from '../core/gpa.js';
import * as store from '../core/store.js';
import { emptyViewState } from '../core/table-view.js';
import { DEMO_DATA_URL } from '../core/config.js';
import { downloadJson, fetchJson, readCoursesFile, toCourseList } from '../services/file-io.js';
import { $ } from '../utils/dom.js';
import { createCourseTable } from './course-table.js';
import { openEditModal } from './edit-modal.js';
import { createTableToolbar } from './table-toolbar.js';
import { showToast } from './toast.js';

let toolbar = null;

/** Ask before replacing loaded courses. */
function confirmReplace() {
  const existing = store.getCourses(store.SOURCES.REGISTERED).length;
  return existing === 0 || confirm(`Replace the ${existing} registered courses currently loaded?`);
}

async function handleFile(file) {
  let courses;
  try {
    courses = await readCoursesFile(file);
  } catch (err) {
    showToast(`Could not read ${file.name}: ${err.message}`, 'error');
    return;
  }
  // Outside the try: a rendering bug must not be reported as a bad file.
  if (!confirmReplace()) return;
  loadCourses(courses, file.name);
}

/** Load the demo dataset, so visitors can try the app without a file of their own. */
async function loadDemo() {
  if (!confirmReplace()) return;
  let courses;
  try {
    courses = toCourseList(await fetchJson(DEMO_DATA_URL));
  } catch (err) {
    showToast(`Could not load the demo data (${err.message})`, 'error');
    return;
  }
  loadCourses(courses, 'the demo dataset');
}

function loadCourses(courses, sourceName) {
  toolbar?.reset(); // new data starts with no search, filters or sort
  store.setRegistered(courses);
  showToast(`Loaded ${courses.length} courses from ${sourceName}`, 'success');
  const level3 = store.getCourses(store.SOURCES.REGISTERED).filter(isLevel3MarkedForGpa);
  if (level3.length > 0) {
    showToast(`${level3.length} level 3 course(s) are marked GPA Included. ${LEVEL3_GPA_WARNING}, so they will not count towards it`, 'warn');
  }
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
  $('btnLoadDemo').addEventListener('click', loadDemo);

  const view = emptyViewState();
  const getCourses = () => store.getCourses(store.SOURCES.REGISTERED);
  let table = null;
  toolbar = createTableToolbar({
    container: $('regToolbar'),
    idPrefix: 'reg',
    view,
    getCourses,
    onChange: () => table.render(),
    onEditToggle: on => table.setEditable(on),
  });

  table = createCourseTable({
    source: store.SOURCES.REGISTERED,
    table: $('registeredTable'),
    emptyText: 'No registered courses yet. Upload a JSON file above, or register courses from the "Add Courses" tab.',
    onEdit: openEditModal,
    view,
    lockable: true, // editing is off until "Allow editing" is ticked
    onRender: counts => {
      $('regToolbar').hidden = counts.total === 0;
      toolbar.showCount(counts);
    },
  });

  store.subscribe(source => {
    if (source !== store.SOURCES.REGISTERED) return;
    renderHeader();
    toolbar.refresh(); // dropdowns list the values now in the data
  });
  renderHeader();
}
