# Course Adder Helper – OUSL

A backend-free web app for managing registered university courses: upload a
JSON file of registered courses, edit them, add new courses (with suggestions
from a predefined course list), view statistics and GPA, try expected grades
for courses not yet passed in a what-if GPA calculator, and download the updated
JSON. Courses converted after a syllabus change use their converted
type, level and credit in every calculation; credits lost in a conversion
are kept as *virtual credits* (counted in total credits, not in the GPA).

Full developer documentation (architecture, data model, GPA rules, testing,
how to extend): [docs/DOCUMENTATION.md](docs/DOCUMENTATION.md).

## Running

The app uses ES modules and loads `data/courses-db.json` with `fetch`, so it
must be served over HTTP (opening `index.html` directly from disk won't work):

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

No file of your own? Click **🎲 Load Demo Data** on the first tab to load
`data/demo-courses.json`, a sample record of 27 courses (every status,
converted courses, and one row with a missing value), to try every feature.

## Testing

Tests use Node's built-in test runner (Node 22+); there are no npm
dependencies to install.

```bash
npm test            # everything
npm run test:unit   # logic only, fast
npm run test:e2e    # drives the real app in headless Chromium/Chrome
```

The browser tests look for `chromium-browser`, `chromium` or `google-chrome`
on your PATH (or set `CHROME_PATH`) and are skipped if none is found.

```
test/
  unit/         course rules, GPA, store, file reading, helpers, search/filter/sort,
                courses-db.json integrity, demo dataset
  e2e/
    harness.js  serves the app, launches the browser, drives it over DevTools
    app.test.js upload, demo dataset, editing, search/filter/sort, GPA Included rules,
                add form, autocomplete, queue, edit modal, statistics, what-if GPA, download,
                HTML-injection scenarios
  fixtures/     sample registered-courses file with hand-checked statistics
```

The test "values agree with the course-code rule" is marked *todo*: it lists
entries in `data/courses-db.json` whose type, level or credit differs from
what the course code implies, for review rather than failing the run.

## Project structure

```
index.html                 Page markup only (no inline CSS/JS logic)
css/
  base.css                 Design tokens, reset, header, tabs, layout
  components.css           Cards, buttons, forms, tables, modal, toast…
  stats.css                Statistics tab and live queue statistics
data/
  courses-db.json          Predefined course list used for suggestions
  demo-courses.json        Sample registered courses for the "Load Demo Data" button
js/
  main.js                  Entry point – wires everything together
  core/                    Pure logic, no DOM access
    config.js              Course schema (COURSE_FIELDS), type codes, grade points
    course.js              Normalising uploaded data, code parsing, validation
    gpa.js                 GPA calculation and exclusion rules
    conversion.js          Converted courses: effective values, virtual credits
    table-view.js          Search, filter and sort of the registered table
    store.js               App state (registered, queue, predefined) + change events
  services/
    file-io.js             Reading uploads, fetching JSON, downloading files
  ui/                      One module per part of the page
    field-controls.js      Builds inputs/selects from the schema
    course-table.js        Inline-editable table (registered, locked by default + queue)
    registered-view.js     Upload zone, demo data, registered table, download
    table-toolbar.js       Search box, filters, "Problems only", "Allow editing" above the registered table
    add-form.js            Add-course form, auto-fill from code
    autocomplete.js        Suggestion dropdown with keyboard support
    queue-view.js          Queue table, live queue statistics, register/clear
    edit-modal.js          Edit all fields, including hidden ones
    stats-view.js          Statistics tab
    what-if-view.js        What-if GPA: expected grades for courses not yet passed
    tabs.js, toast.js
  utils/
    dom.js                 $, HTML escaping
    collections.js         groupBy, sumCredits, sorting helpers
```

### Adding or changing a course field

Edit `COURSE_FIELDS` in `js/core/config.js`. The add form, edit modal and
tables are generated from it. Fields marked `hidden: true` appear only in the
edit modal and the form's "Show Hidden Fields" section.

## Data format

Uploaded files are a JSON array of course objects. Keys are matched
loosely (`Course Code`, `courseCode`, `code` → `course-code`;
`Year Taken` → `year-taken`, …). `type` is the one-letter code (I, X, M…)
and `category` the full name (Industrial, Engineering…); files where the two
are swapped are corrected on upload.

```json
{
  "course-code": "EEX3345", "name": "…", "level": 3, "type": "X",
  "category": "Engineering", "credit": 3, "semester": 1, "status": "Passed",
  "duration": "1 Semester", "grade": "A", "year-taken": 2024,
  "is-gpa-included": "No", "course-type": "Compulsory",
  "converted-course-code": "", "converted-name": "", "converted-type": "",
  "converted-level": "", "converted-credit": ""
}
```
