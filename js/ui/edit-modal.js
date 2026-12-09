/** Modal for editing every field of a course, including the hidden ones. */
import { COURSE_FIELDS } from '../core/config.js';
import { courseLabel } from '../core/course.js';
import { LEVEL3_GPA_WARNING, isLevel3MarkedForGpa } from '../core/gpa.js';
import * as store from '../core/store.js';
import { $ } from '../utils/dom.js';
import { linkTypeToCategory, readFormValues, renderFormGroup } from './field-controls.js';
import { showToast } from './toast.js';

const ID_PREFIX = 'edit-';
let target = null; // { source, index }

function close() {
  $('editModal').classList.remove('open');
  target = null;
}

function save() {
  if (!target) return;
  const { source, index } = target;
  store.updateCourse(source, index, readFormValues(ID_PREFIX));
  close();
  showToast('Changes saved', 'success');
  const course = store.getCourse(source, index);
  if (isLevel3MarkedForGpa(course)) {
    showToast(`${LEVEL3_GPA_WARNING}: ${courseLabel(course)} will not count towards it`, 'warn');
  }
}

export function openEditModal(source, index) {
  const course = store.getCourse(source, index);
  target = { source, index };

  $('editModalTitle').textContent = `Edit: ${courseLabel(course)}`;
  $('editFields').innerHTML = COURSE_FIELDS
    .map(field => renderFormGroup(field, course[field.key], ID_PREFIX))
    .join('');
  linkTypeToCategory(ID_PREFIX);

  $('editModal').classList.add('open');
  $(`${ID_PREFIX}course-code`).focus();
}

export function initEditModal() {
  $('closeEditModal').addEventListener('click', close);
  $('cancelEditBtn').addEventListener('click', close);
  $('editForm').addEventListener('submit', e => {
    e.preventDefault();
    save();
  });
  $('editModal').addEventListener('click', e => {
    if (e.target === $('editModal')) close();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && target) close();
  });
}
