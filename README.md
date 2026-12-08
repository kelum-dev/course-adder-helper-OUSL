# Course Adder Helper – OUSL

A backend-free web app for managing registered university courses: upload a
JSON file of registered courses, edit them, add new courses (with suggestions
from a predefined course list), view statistics and GPA, and download the
updated JSON.

## Running

The app uses ES modules and loads `data/courses-db.json` with `fetch`, so it
must be served over HTTP (opening `index.html` directly from disk won't work):

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

## Project structure

```
index.html                 Page markup only (no inline CSS/JS logic)
css/
  base.css                 Design tokens, reset, header, tabs, layout
  components.css           Cards, buttons, forms, tables, modal, toast…
  stats.css                Statistics tab and live queue statistics
data/
  courses-db.json          Predefined course list used for suggestions
js/
  main.js                  Entry point – wires everything together
  core/                    Pure logic, no DOM access
    config.js              Course schema (COURSE_FIELDS), type codes, grade points
    course.js              Normalising uploaded data, code parsing, validation
    gpa.js                 GPA calculation and exclusion rules
    store.js               App state (registered, queue, predefined) + change events
  services/
    file-io.js             Reading uploads, fetching JSON, downloading files
  ui/                      One module per part of the page
    field-controls.js      Builds inputs/selects from the schema
    course-table.js        Inline-editable table (registered + queue)
    registered-view.js     Upload zone, registered table, download
    add-form.js            Add-course form, auto-fill from code
    autocomplete.js        Suggestion dropdown with keyboard support
    queue-view.js          Queue table, live queue statistics, register/clear
    edit-modal.js          Edit all fields, including hidden ones
    stats-view.js          Statistics tab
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
  "category": "Engineering", "credit": 3, "semester": 1, "status": "Completed",
  "duration": "1 Semester", "grade": "A", "year-taken": 2024,
  "is-gpa-included": "No", "course-type": "Compulsory",
  "converted-level": "", "converted-credit": ""
}
```
