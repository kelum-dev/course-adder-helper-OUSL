/** Loading and saving JSON files (no backend: fetch, FileReader and Blob downloads). */

export async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  return response.json();
}

/**
 * Read an uploaded file and return its course objects.
 * Accepts an array of courses, a single course object, or { courses: [...] }.
 */
export async function readCoursesFile(file) {
  return toCourseList(JSON.parse(await file.text()));
}

/** Course objects from parsed JSON: an array, a single object, or { courses: [...] }. */
export function toCourseList(data) {
  const list = Array.isArray(data) ? data : Array.isArray(data?.courses) ? data.courses : [data];
  const courses = list.filter(item => item && typeof item === 'object' && !Array.isArray(item));
  if (courses.length === 0) throw new Error('no course objects found');
  return courses;
}

export function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking synchronously can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
