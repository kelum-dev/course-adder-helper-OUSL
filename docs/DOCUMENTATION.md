# Course Adder Helper – Developer Documentation

This document covers how the app is organised, how data moves through it,
and the rules it applies to courses and GPA. For a quick start, see
[README.md](../README.md).

---

## 1. Overview

Course Adder Helper is a backend-free, single-page web app for students of
the Open University of Sri Lanka (OUSL). It runs entirely in the browser
using plain HTML, CSS and JavaScript ES modules, with no framework and no
build step. You can use it to:

1. **Upload** a JSON file of registered courses.
2. **View and edit** them in a table (inline editing is off until *Allow editing* is ticked), or edit every field in a popup.
3. **Add new courses** through a form. Suggestions come from a predefined course list, and some fields fill in automatically from the course code.
4. **Queue** new courses, see live statistics for the queue, then **register** them into the main list.
5. **Download** the updated list as JSON.
6. **View statistics**: credit progress, Real and Overall GPA, breakdowns by status, category, level, grade, course type and GPA inclusion, missing properties, a per-year view and a property inventory.

Data is held only in memory. Reloading the page clears everything, so
download the JSON to keep your changes.

---

## 2. Running the app

ES modules and `fetch('data/courses-db.json')` don't work from `file://`,
so the app must be served over HTTP:

```bash
python3 -m http.server 8000      # or: npm start
# open http://localhost:8000
```

If `index.html` is opened directly from disk, a banner at the top of the
page explains this.

**Requirements:** any modern browser. Node.js 22+ is needed only to run the tests.

---

## 3. File structure

```
Course Adder Helper/
├── index.html                 Page markup only: tabs, containers, modal, toast area
├── package.json               npm scripts (start, test, test:unit, test:e2e); no dependencies
├── README.md                  Quick start
├── docs/
│   └── DOCUMENTATION.md       This file
├── css/
│   ├── base.css               Design tokens (colours, radii, shadows), reset, header, tabs, layout
│   ├── components.css         Cards, buttons, badges, forms, tables, autocomplete, modal, toast
│   └── stats.css              Statistics tab and live queue statistics
├── data/
│   ├── courses-db.json        Predefined course list (36 courses) used for suggestions
│   └── demo-courses.json      Sample registered courses (27) for the "Load Demo Data" button
├── js/
│   ├── main.js                Entry point: initialises every view, loads the course list
│   ├── core/                  Pure logic, no DOM access (unit-testable in Node)
│   │   ├── config.js          Course schema, type codes, grade points, constants
│   │   ├── course.js          Normalisation, code parsing, validation helpers
│   │   ├── gpa.js             GPA calculation and exclusion rules
│   │   ├── conversion.js      Converted courses: effective values, virtual credits
│   │   ├── yearly-credits.js  Credits per year and the 8–38 yearly credit warning
│   │   ├── table-view.js      Search, filter and sort of the registered table (returns row indices)
│   │   └── store.js           Application state + change notifications
│   ├── services/
│   │   └── file-io.js         Reading uploads, fetching JSON, downloading files
│   ├── ui/                    One module per part of the page
│   │   ├── tabs.js            Tab switching
│   │   ├── toast.js           Notifications
│   │   ├── field-controls.js  Builds inputs/selects from the schema
│   │   ├── course-table.js    Inline-editable table (registered list, lockable, and queue)
│   │   ├── registered-view.js Upload zone, registered table, download
│   │   ├── table-toolbar.js   Search box, filter dropdowns, "Problems only", "Allow editing" above the registered table
│   │   ├── add-form.js        Add-course form, auto-fill, validation
│   │   ├── autocomplete.js    Suggestion dropdown with keyboard support
│   │   ├── queue-view.js      Queue table, live queue stats, Register/Clear
│   │   ├── edit-modal.js      Edit-all-fields popup
│   │   ├── stats-view.js      Statistics tab
│   │   └── what-if-view.js    What-if GPA card (expected grades for courses not yet passed)
│   └── utils/
│       ├── dom.js             $, escHtml, cell
│       └── collections.js     groupBy, sumCredits, sumTotalCredits, percent, naturalCompare, uniqueSorted
└── test/
    ├── unit/                  Logic tests (Node's built-in test runner)
    ├── e2e/                   Browser tests over the Chrome DevTools Protocol
    │   ├── harness.js
    │   └── app.test.js
    └── fixtures/
        └── registered-courses.json
```

### Layering rules

| Layer | May import | Must not |
|---|---|---|
| `core/` | other `core/` modules | touch the DOM or `window` |
| `services/` | nothing from the app | know about views |
| `utils/` | nothing | – |
| `ui/` | `core/`, `services/`, `utils/`, other `ui/` | change state other than through `store.js` |
| `main.js` | everything | contain logic beyond wiring |

Because `core/` never touches the DOM, its modules can be imported directly
by the Node unit tests.

---

## 4. Architecture

### 4.1 Start-up (`js/main.js`)

```
initTabs → initEditModal → initRegisteredView → initAddForm
        → initQueueView → initStatsView → loadPredefinedCourses()
```

`loadPredefinedCourses` fetches `data/courses-db.json` and passes it to
`store.setPredefined`. If the fetch fails, a warning toast appears. The app
still works, but without suggestions.

### 4.2 State and events (`js/core/store.js`)

Everything the app knows lives in one module:

| State | Contents |
|---|---|
| `registered` | Courses from the uploaded file plus registered ones |
| `queue` | Courses added through the form, not yet registered |
| `predefined` | Normalised `courses-db.json` |

Every change goes through a store function, which then notifies its
subscribers:

```js
store.subscribe((source, reason) => { ... });
// source: 'registered' | 'queue'
// reason: 'field' (one inline cell edit) | 'list' (anything else)
```

| Function | Effect | Emits |
|---|---|---|
| `setRegistered(raw)` | Normalises and replaces the registered list | registered / list |
| `addToQueue(course)` | Appends a course to the queue | queue / list |
| `updateField(src, i, key, value)` | Sets one value, converting numbers | src / **field** |
| `updateCourse(src, i, changes)` | Sets several values (edit modal) | src / list |
| `removeCourse(src, i)` | Deletes a course | src / list |
| `clearQueue()` | Empties the queue | queue / list |
| `registerQueue()` | Moves queued courses into the registered list and skips codes that are already registered | queue (and registered if any were added) |
| `findExisting(code)` | Looks for a code in either list | – |
| `findPredefined(code)` | Looks for a code in the predefined list | – |

**Why `'field'` exists:** when you type in a table cell, the store updates
but the table does **not** re-render, because that would destroy the input
you are typing in and lose focus. Views that show derived data, such as
headers and statistics, still update on every change.

### 4.3 Who listens to what

| View | Re-renders on |
|---|---|
| Registered table | `registered`, except `field` |
| Registered header (count, missing, converted, download button) | any `registered` change |
| Queue table | `queue`, except `field` |
| Queue header and live stats | any `queue` change |
| Statistics tab | any `registered` change |

### 4.4 Schema-driven UI

`COURSE_FIELDS` in `js/core/config.js` is the single definition of a
course. Three parts of the UI are generated from it:

- the **add form** (`add-form.js`, element ids `add-<key>`)
- the **edit modal** (`edit-modal.js`, element ids `edit-<key>`)
- the **table columns** (`course-table.js`, `TABLE_FIELDS`, which excludes `hidden` fields)

Each entry looks like this:

```js
{ key, label, control: 'text'|'number'|'select', options, numeric, hidden, placeholder, required }
```

- `numeric`: the value is stored as a number, so the exported JSON stays consistent.
- `hidden`: the field isn't shown in the tables. It appears in the edit modal and under the form's "Show Hidden Fields" button.
- Select options: if a course has a value that isn't in the list (for example from an uploaded file), it is **added as an extra option** rather than silently dropped.

**To add or change a field**, edit `COURSE_FIELDS`. The forms and tables
pick up the change automatically. If the field should also be loaded
from other spellings, add those to `KEY_ALIASES`.

---

## 5. Data model

### 5.1 Course object

| Key | Type | Values / notes |
|---|---|---|
| `course-code` | string | e.g. `EEX3345`; stored in upper case |
| `name` | string | |
| `level` | number | 3–6 |
| `type` | string | One-letter type code (see 5.2) |
| `category` | string | Full category name (see 5.2) |
| `credit` | number | 1–6 |
| `semester` | number | 1–8 |
| `status` | string | `Not Started`, `In Progress`, `Pending`, `Eligible`, `Repeat`, `Passed` (`STATUS`; every status except Passed counts as In Progress, `IN_PROGRESS_STATUSES`) |
| `duration` | string | `1 Semester`, `2 Semester` |
| `grade` | string | `A+ A A- B+ B B- C+ C C- D+ D E` |
| `year-taken` | number | e.g. 2024 |
| `is-gpa-included` | string | `Yes`, `No` |
| `course-type` | string | `Compulsory`, `Elective` |
| `converted-course-code` | string | optional (hidden); the new course this one maps to, upper case |
| `converted-name` | string | optional (hidden) |
| `converted-type` | string | optional (hidden); type code, a name like `Industrial` is converted to `I` |
| `converted-level` | number | optional (hidden), 3–6 |
| `converted-credit` | number | optional (hidden), 1–6 |

Empty values are stored as `''`. Extra keys in an uploaded file are
kept and written back on download.

### 5.2 Type codes

| Code | Category |
|---|---|
| X | Engineering |
| Y | Engineering Projects |
| Z | Mathematics |
| I | Industrial |
| M | Management |
| J | General |
| W | Industrial Placement |
| E | English |
| R | Research |

### 5.3 Course-code rule (`deriveFromCode`)

A code is three letters followed by four digits, e.g. `EEX3345`:

```
E E X 3 3 4 5
    │ │ └── index 4 → credit (1–6)
    │ └──── index 3 → level (3–6)
    └────── index 2 → type code → category
```

**GPA Included default (`suggestGpaIncluded(level, courseType)`):** used by the
add form only. Levels 5–6 → `Yes`; level 4 → `Yes` if the course type is
`Compulsory`, otherwise `No`; level 3 → `No`; unknown level → no suggestion.
The code alone can't decide level 4, so `deriveFromCode` doesn't set the flag.

### 5.4 Accepted upload formats (`readCoursesFile`)

- An array of courses: `[ {...}, {...} ]`
- A single course: `{ ... }`
- A wrapper object: `{ "courses": [ ... ] }`

Entries that aren't objects are ignored. If nothing usable remains, an
error toast reports "no course objects found".

### 5.5 Normalisation (`normalizeCourse`)

Every uploaded or predefined course is cleaned up when it's loaded:

| Problem in the file | Becomes |
|---|---|
| Keys like `Course Code`, `courseCode`, `code`, `Year Taken`, `is_gpa_included` | Schema keys (`KEY_ALIASES`) |
| Two keys with different spellings for the same field | The first non-empty value wins |
| `"3"` for a numeric field | `3` |
| `passed`, `1 semester` (wrong case) | `Passed`, `1 Semester` |
| Grades `a`, `A⁺`, `B–`, `B−` (en dash, minus sign) | `A`, `A+`, `B-`, `B-` |
| Grade `-` | `''` |
| Unknown grade (e.g. `P`) | kept as written, but shown as excluded from GPA |
| `is-gpa-included: true/false` | `Yes` / `No` |
| `type: "Industrial"`, `category: "I"` (swapped) | swapped back |
| `type: "I"`, `category: "I"` (code in both) | category becomes `Industrial`; if the letters differ, the type wins |
| `type: "Industrial"` with no category | `type: "I"`, `category: "Industrial"` |
| Type code with no category | category filled in from the code |
| Lower-case course code | upper case |

---

## 6. Features in detail

### 6.1 Upload & Registered tab (`registered-view.js`, `course-table.js`)

- **Upload:** click the zone, press Enter/Space on it, or drag a file onto it. If courses are already loaded, you're asked to confirm before they're replaced. You can upload the same file again.
- **🎲 Load Demo Data:** fetches `data/demo-courses.json` (`DEMO_DATA_URL`) and loads it like an upload: it asks before replacing loaded courses, clears search, filters and sort, and shows an error toast if the file can't be fetched. Uploads and the demo share `toCourseList` (`file-io.js`). The demo is 27 real courses from the course list (2022–2026): a course with each status (Passed, In Progress, Pending, Eligible, Repeat, Not Started), two converted courses (one with a virtual credit) and one row missing its credit; it gives 62 passed + 18 in progress credits, Real GPA 3.32, Overall GPA 3.38.
- **Table:** the fields are locked (read-only, shown as plain text) by default. Ticking **✏️ Allow editing** in the toolbar unlocks every visible field for editing in place; unticking locks them again. The setting survives sorting, filtering and new uploads, and resets to locked when the page is reloaded. ✏️ Edit and 🗑 Delete always work. Changing the type code also updates the category. The queue table is always editable.
- **Row highlighting:**
  - orange (`hl-missing`): one of `course-code`, `name`, `level`, `credit` or `status` is empty (`CRITICAL_FIELDS`)
  - green (`hl-converted`): any converted field is set
- **Header badges:** course count, number of courses missing critical fields, number converted.
- **Search and filters** (`table-toolbar.js`, `table-view.js`): a search box (code, name, converted code and name), dropdowns for Level, Type, Category, Credit, Semester, Status, Year Taken, Duration, Grade, GPA Included and Course Type (values present in the data, plus "(empty)"), a *Problems only* switch (orange rows), *Clear filters* and the *Allow editing* tick box. "Showing N of M" gives the count. The toolbar is hidden when the list is empty, and a new upload clears it.
- **Sorting:** click a header to sort ascending, again for descending, a third time for the stored order. Numbers sort numerically, grades best first, empty values last.
- Filtering and sorting only change the display: `viewIndices` returns store indices, so each row keeps its `data-index` and edits, Edit and Delete act on the right course. A row edited so it no longer matches stays until the next re-render (the table doesn't re-render on `'field'`).
- **Row actions:** ✏️ opens the edit modal; 🗑 deletes after a confirmation.
- **Download:** saves `registered-courses-YYYY-MM-DD.json`. It warns you if the queue still has courses that aren't registered yet.

### 6.2 Add Courses tab (`add-form.js`, `autocomplete.js`, `queue-view.js`)

**Form**
- Suggestions appear when you type in *Course Code* (any substring) or *Course Name* (2+ characters). Use ↑/↓ to move, Enter to pick and Esc to close; clicking also works. Picking a suggestion fills the form from the predefined course.
- Typing a code that matches the code rule fills in type, category, level and credit. A field you have edited yourself is never overwritten; auto-filled fields keep updating while you type.
- *GPA Included* is suggested from the level and course type (`suggestGpaIncluded`) whenever the code, level or course type changes, until you pick it yourself. Picking a suggestion (by code or by name) also applies the rule after the form is filled, since `courses-db.json` leaves `is-gpa-included` blank; a value you chose before picking is kept, and a flag set in the course list would be copied as an exception.
- Choosing *Yes* for a level-3 course (or picking a level-3 course flagged Yes) shows one warning; the course can still be added.
- Choosing a type fills in the category.
- *Status* starts at **Not Started** (`DEFAULT_STATUS`), and Clear or adding a course puts it back.
- *Year Taken* starts at the current year, and Clear or adding a course puts it back, so new courses count in the yearly credit warning. You can change it before adding.
- *Show Hidden Fields* reveals the converted fields. Typing a *Converted Course Code* fills the converted name, type, level and credit from the predefined list, or from the code rule when the course isn't in the list. The original fields are not touched, and values you chose yourself are kept.
- **On submit:**
  1. Course code and name are required.
  2. A code already in the registered list or the queue is rejected.
  3. A code that isn't in the predefined list asks for confirmation.
  4. If the course would take its year (`year-taken`) **above 38 credits**, counting registered and queued courses, a pop-up warns and you can add it anyway or cancel. The minimum isn't checked here, since a year's first courses are always below it.
  5. The course is added to the queue, the form clears and focus returns to the code field.

**Queue**
- The same editable table as the registered list.
- **Live stats:** total courses, total credits, compulsory and elective counts, plus breakdowns by category, level and course type. Converted values apply here too (see 7.1): total credits include virtual credits, but the breakdowns show converted credits only.
- **Register All** moves courses into the registered list. A course whose code is already registered (for example after editing its code, or uploading a new file) is **skipped and stays in the queue**, and a warning lists it.
- **Yearly credit warning:** before registering, each year of the queued courses is checked against the recommended **8–38 credits per year** (`YEARLY_CREDIT_LIMITS`). If a year would be below 8 or above 38, one pop-up lists those years and their credits; *OK* registers anyway, *Cancel* registers nothing. It is a warning, not a rule.
  - Counted: registered and queued courses with the same `year-taken`, using each course's actual `credit`; converted and virtual credits are ignored here. Every status counts. Courses without a year (possible in uploaded files or when the add form's year is cleared) are not counted, and only the years of the queued courses are checked.
- **Clear Queue** empties the queue after a confirmation.

### 6.3 Edit modal (`edit-modal.js`)

Shows every field, including the hidden ones. **Save** applies all changes
at once. **Cancel**, ✕, Esc or clicking the backdrop closes it without saving.

### 6.4 Statistics tab (`stats-view.js`)

Calculated from the **registered** courses only (the queue is excluded),
and refreshed whenever they change. Calculations use effective values
(converted values applied, see 7.1); the missing-properties report and the
property inventory check the stored values.

| Section | Contents |
|---|---|
| Credit progress | Passed and In Progress credits (including virtual credits). In Progress covers In Progress, Pending, Eligible, Repeat and Not Started against a target (default 125; a value ≤ 0 or an empty field falls back to the default). The text ends with ", incl. N virtual" when there are any |
| Summary cards | Total, Passed and In Progress courses; Passed, In Progress and GPA-included credits; virtual credits (always shown, explained on hover). The In Progress cards list the statuses they cover on hover |
| GPA | Real GPA, Overall GPA, the formula, and a list of courses excluded from GPA with the reason |
| What-if GPA (`what-if-view.js`) | An expected-grade dropdown, with the status, for each course not yet passed (any status except Passed, `isWhatIfCourse`), *Set all to* and *Clear*; shows the projected Real and Overall GPA with the current value and the change. Courses not GPA-included, and level 3, only move the Overall GPA. Expected grades are kept in memory only (by course code): never saved, not in the download, and the GPA overview is unchanged. Choosing a grade only re-renders the results, so the dropdown keeps focus |
| Status | Courses and credits per status |
| Courses In Progress | Details and status of each course not yet passed (In Progress, Pending, Eligible, Repeat, Not Started); credits show as "2 (+1 virtual)" when there are virtual credits |
| By category / level / grade / course type / GPA inclusion | Grouped tables with course codes (hover a code to see the name). Converted courses are marked 🔄 and the hover text names the converted course |
| Missing properties | Courses with empty fields among `REPORTED_FIELDS` |
| By year | Filter by `year-taken` |
| Property inventory | How many courses use each field, and its distinct values |
| Converted courses | Only shown when a course has a converted value: each such course with its converted code, name, type, level and credit (as "original → converted") and its virtual credits |

---

## 7. GPA rules (`js/core/gpa.js`)

```
GPA = Σ(GPV × Credit) / Σ(Credit)
```

| Grade | GPV | Grade | GPV | Grade | GPV |
|---|---|---|---|---|---|
| A+ | 4.0 | B+ | 3.3 | C+ | 2.3 |
| A | 4.0 | B | 3.0 | C | 2.0 |
| A- | 3.7 | B- | 2.7 | C- | 1.7 |
| D+ | 1.3 | D | 1.0 | E | 0.0 |

**A course counts (`isGradable`) only if both of these are true, whatever its status:**
- its grade is one of the grades above
- its credit is a number greater than 0

Otherwise `gpaExclusionReason` returns `no grade`,
`unknown grade "X"` or `no credit`, and the reason is shown in the
"Excluded from GPA" list.

| Value | Courses used |
|---|---|
| **Real GPA** | gradable courses where `is-gpa-included === 'Yes'` and the level isn't 3 (`countsForRealGpa`) |
| **Overall GPA** | all gradable courses |

If no course qualifies, the GPA shows as `–`.

**Where `is-gpa-included` comes from:** the uploaded file;
`suggestGpaIncluded` (levels 5–6, and compulsory level 4) in the add form,
for a typed code and for a picked suggestion (the course list leaves the flag
blank); or a manual edit. Levels 4–6 may be exceptions to the rule: the
stored flag wins. The flag is **not**
recalculated when the level changes later, and a converted level doesn't
change it either.

**Level 3 never counts in the Real GPA**, even when flagged `Yes`. The
effective (converted) level is used. Such courses are left out of the Real
GPA and the *GPA-Included Credits* card, listed under "Not counted in the
Real GPA", and `isLevel3MarkedForGpa` triggers a warning toast when the user
sets one: in the add form, an inline table edit (GPA Included or Level), the
edit modal, or an upload (with a count).

### 7.1 Converted courses (`js/core/conversion.js`)

After a syllabus change an old course can be mapped to a new one.
`effectiveCourse(course)` returns a copy in which `converted-type`,
`converted-level` and `converted-credit` replace `type` (and `category`),
`level` and `credit` when set. Every calculation, query and grouping uses
these effective courses; the stored course is unchanged and downloads keep
both values.

**Virtual credits:** when the converted credit is lower than the original,
the difference is the course's `virtual-credit`.

| Used in | Credit used |
|---|---|
| GPA (Real and Overall), GPA-included credits | converted credit |
| Category and level credit breakdowns (statistics and queue) | converted credit |
| Progress bar, Passed and In Progress credits, status summary, queue total | converted + virtual (`sumTotalCredits`) |
| Virtual Credits card, ", incl. N virtual" in the progress text | virtual credits of all courses |

Example: a 3-credit course converted to 2 credits adds 3 to passed
credits, 2 to the GPA weighting, and shows 1 on the *Virtual Credits* card.

---

## 8. Security

All values that come from files or user input are passed through
`escHtml` before they're inserted into HTML: table cells, select options,
suggestions, statistics and the edit modal title. Toasts use `textContent`.
The e2e suite includes HTML-injection tests ("untrusted file content")
that upload malicious course names, codes and keys.

---

## 9. Testing

Tests use Node's built-in test runner (Node 22+). There are no npm dependencies.

```bash
npm test             # all tests
npm run test:unit    # logic only (fast)
npm run test:e2e     # real app in headless Chromium/Chrome
```

### 9.1 Unit tests (`test/unit/`)

| File | Covers |
|---|---|
| `course.test.js` | key aliases, number conversion, option case, grade cleanup, type/category fixes, code rule, GPA Included suggestion, validation helpers |
| `gpa.test.js` | exclusion reasons, weighted average, Real vs Overall, level 3 never in the Real GPA, the level-3 warning check, what-if projection (`projectCourses`, `projectGPA`) |
| `demo-data.test.js` | `demo-courses.json`: clean and valid values, real courses from the course list, GPA rules, feature coverage, expected statistics |
| `table-view.test.js` | search, filters, "(empty)", problems only, sort order (numbers, grades, text, empty last, stable) |
| `conversion.test.js` | effective values, virtual credits (lower, equal, higher, 0, blank or non-numeric converted credit), GPA flag unchanged by a converted level, totals and GPA weighting |
| `yearly-credits.test.js` | the 8–38 limits, credits per year (fixture, every status, yearless courses, actual credit only: converted and virtual credits ignored), above/below/at the limits, only the added years, the warning text |
| `store.test.js` | lists, events and their reasons, duplicates, `registerQueue` skipping |
| `file-io.test.js` | array / single / wrapper formats, non-object entries, UTF-8 BOM, invalid JSON, no courses |
| `utils.test.js` | `groupBy`, `sumCredits`, `sumVirtualCredits`, `sumTotalCredits`, `percent`, `naturalCompare`, `uniqueSorted`, `escHtml`, `cell` |
| `courses-db.test.js` | `courses-db.json` integrity: non-empty array, code and name present, unique codes, values the form can show, category matches the type code, GPA flags left blank (no exceptions) so the form applies the rule, no level-3 course flagged GPA Included |

The test *"values agree with the course-code rule"* is marked **todo**. It
lists predefined courses whose type, level or credit doesn't match their
code, for someone to review. It does not fail the run.

### 9.2 Browser tests (`test/e2e/`)

- `harness.js` serves the project over a local `node:http` server, launches headless Chromium, and drives it over the Chrome DevTools Protocol (built-in `WebSocket`). `confirm()` and downloads are stubbed so the tests can control and inspect them.
- `app.test.js` covers the initial state, uploading, the demo dataset, table editing (locked by default, *Allow editing*), search/filter/sort of the registered table, the GPA Included rules and level-3 warnings, download, the add form and autocomplete, the queue (including the yearly credit warnings), the edit modal, statistics, what-if GPA, converted courses and virtual credits, and untrusted file content.
- The browser is found from `CHROME_PATH`, or from `chromium-browser`, `chromium` or `google-chrome` on the PATH. If none is found, the browser tests are **skipped**.

### 9.3 Fixture

`test/fixtures/registered-courses.json` contains 9 courses with
hand-checked results: 18 passed and 13 in progress credits (one Eligible course included), Real GPA
**3.67**, Overall GPA **3.60**.

---

## 10. Extending the app

| Task | Where |
|---|---|
| Add or rename a course field | `COURSE_FIELDS` (+ `KEY_ALIASES`) in `config.js` |
| Change which fields mark a row as missing | `CRITICAL_FIELDS` |
| Change the fields in the missing-properties report | `REPORTED_FIELDS` |
| Add a type code | `TYPE_CODES` |
| Change grade points | `GRADE_POINTS` (best grade first, since grade tables follow this order) |
| Change the default credit target | `DEFAULT_TARGET_CREDITS` |
| Change the yearly credit warning limits | `YEARLY_CREDIT_LIMITS` in `config.js` (logic: `yearly-credits.js`) |
| Change the demo dataset | `data/demo-courses.json`, then update the expected values in `test/unit/demo-data.test.js` and the "demo dataset" browser tests |
| Change GPA inclusion rules | `gpa.js` (gradability, `countsForRealGpa`, `isLevel3MarkedForGpa`); the add-form default: `suggestGpaIncluded` in `course.js` |
| Add a filter to the registered table | `FILTER_KEYS` (and `SEARCH_KEYS`) in `table-view.js` |
| Change how converted values or virtual credits are applied | `conversion.js` (`effectiveCourse`, `virtualCredit`); which totals include virtual credits: `sumTotalCredits` vs `sumCredits` in `stats-view.js` and `queue-view.js` |
| Add a statistics table | Add a `<table id>` in `index.html` and call `renderGroupTable` or `setTable` in `renderStats` |
| Update the predefined course list | `data/courses-db.json` (then run `npm run test:unit`) |

---

## 11. Known limitations and open questions

- **No persistence:** data is lost on reload unless you download it.
- **Course-list GPA flags:** `courses-db.json` leaves every `is-gpa-included` blank, so the add form selects the flag by the rule (levels 5–6 and compulsory level 4; level 3 never). Exceptions are set by the user in the form or the tables.
- **The GPA flag doesn't follow the level:** editing a course's level doesn't update `is-gpa-included`.
- **Converted courses don't affect duplicate checks:** adding a course whose code is another course's converted code isn't rejected.
- Status never excludes a course from the GPA: a course of any status (for example Repeat) that has a valid grade and credit counts.
