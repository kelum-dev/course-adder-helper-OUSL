/** Array/number helpers used by the statistics views. */

/** Group items into a Map of key → items, keeping first-seen order. */
export function groupBy(items, keyFn) {
  const groups = new Map();
  for (const item of items) {
    const key = keyFn(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}

export const sumCredits = courses =>
  courses.reduce((sum, c) => sum + (Number(c.credit) || 0), 0);

export const percent = (value, total) =>
  (total > 0 ? Math.min(100, Math.max(0, (value / total) * 100)) : 0);

/** Compare numerically when both values are numbers, otherwise as text. */
export function naturalCompare(a, b) {
  const na = Number(a);
  const nb = Number(b);
  if (a !== '' && b !== '' && Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  return String(a).localeCompare(String(b));
}

export const uniqueSorted = values =>
  [...new Set(values.filter(v => v !== undefined && v !== null && v !== ''))].sort(naturalCompare);
