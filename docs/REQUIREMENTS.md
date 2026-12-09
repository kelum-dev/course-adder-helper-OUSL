# Course Adder Helper – Requirements v2 (Structured)

> Version 2 of the requirements, rewritten from `Requirements.md` (v1) to describe the app as built.
> Each requirement has an ID, a statement and testable acceptance criteria.
> **MUST** / **SHOULD** follow RFC 2119 meaning.
> Section 9 lists open questions; anything not listed there is decided.

## ID scheme

| Prefix  | Area                        |
| ------- | --------------------------- |
| SC      | Scope                       |
| NFR     | Non-functional requirements |
| DM      | Data model                  |
| BR      | Business rules              |
| FR-UPL  | Upload                      |
| FR-REG  | Registered courses table    |
| FR-ADD  | Add-course form             |
| FR-AC   | Autocomplete                |
| FR-QUE  | Queue                       |
| FR-MOD  | Edit modal                  |
| FR-STAT | Statistics                  |
| FR-UI   | General UI                  |
| TST     | Testing baseline            |
| OQ      | Open questions              |

---

## 1. Purpose and scope

### SC-01 Purpose
**Statement:** The app MUST help an OUSL student manage their registered courses: load them from a
JSON file, edit them, add new courses, view statistics and GPA, and download the updated list.

### SC-02 No backend
**Statement:** The app MUST run entirely in the browser, with no backend and no user accounts.

### SC-03 In-memory data
**Statement:** Data MUST live in memory only. Downloading the JSON file is the only way to save;
reloading the page clears all data.

**Users:** a single student, using a desktop or mobile browser.

---

## 2. Glossary

- **Registered list:** the student's courses, loaded from an upload and/or added through the queue.
- **Queue:** new courses added through the form that are not registered yet.
- **Predefined course list:** `data/courses-db.json`, a read-only catalogue used for suggestions and auto-fill.
- **Gradable course:** a course that can count towards GPA (see BR-06).
- **Real GPA:** GPA over gradable courses with `is-gpa-included = Yes`, except level-3 courses (BR-02).
- **Overall GPA:** GPA over all gradable courses.
- **Converted course:** a course mapped to a new course after a syllabus change; any converted field (code, name, type, level, credit) is set.
- **Effective values:** a course's type, level and credit after conversion: the converted value when set, otherwise the original.
- **Virtual credits:** the original credits not covered by a lower converted credit; they count towards total credits but not the GPA.
- **Critical fields:** `course-code`, `name`, `level`, `credit`, `status`.

---

## 3. Non-functional requirements

### NFR-01 Technology
**Statement:** Plain HTML, CSS and JavaScript ES modules. No framework, no build step, no runtime dependencies.

**Acceptance criteria:**
- There is no bundler config and no npm runtime dependency.
- `index.html` loads `js/main.js` with `type="module"`.

### NFR-02 Served over HTTP
**Statement:** The app MUST be served over HTTP (e.g. `python3 -m http.server 8000`).

**Acceptance criteria:**
- When opened via `file://`, a visible banner explains how to serve it.

### NFR-03 Calm, responsive UI
**Statement:** The interface MUST be calm (soft colours, plenty of spacing) and responsive.

**Acceptance criteria:**
- Usable on narrow (mobile) screens.
- Wide tables scroll horizontally inside their card instead of breaking the layout.

### NFR-04 Keyboard accessibility
**Statement:** The app MUST be usable with the keyboard.

**Acceptance criteria:**
- The upload zone works with Enter and Space.
- Autocomplete works with ↑, ↓, Enter and Esc.
- Esc closes the edit modal.
- Tabs, the progress bar and toasts have ARIA roles.

### NFR-05 Safe rendering
**Statement:** All text from files or user input MUST be HTML-escaped before it is rendered.

**Acceptance criteria:**
- A course name containing an HTML image tag with an onerror script is shown as literal text.
- No script from uploaded data ever runs.

### NFR-06 Code organisation
**Statement:**
- Pure logic lives in `js/core/` (no DOM) and UI modules in `js/ui/`.
- A single store holds the state.
- The UI is generated from the course schema.

**Acceptance criteria:**
- `js/core/*` can be imported in Node without a DOM.

### NFR-07 Tests
**Statement:** Tests MUST use Node's built-in test runner (Node 22+) with no npm dependencies. Browser
tests drive headless Chromium.

**Acceptance criteria:**
- `npm test` runs the unit and browser tests.
- Browser tests are skipped when no browser is found.

### NFR-08 Works without the course list
**Statement:** If the predefined course list can't be loaded, the app MUST keep working without suggestions.

**Acceptance criteria:**
- A warning toast appears.
- Upload, editing and statistics still work.

---

## 4. Data model

### DM-01 Course fields

| Key                     | Label                 | Type   | Allowed values                     | In tables |
| ----------------------- | --------------------- | ------ | ---------------------------------- | --------- |
| `course-code`           | Course Code           | string | 3 letters + 4 digits, e.g. EEX3345 | yes       |
| `name`                  | Course Name           | string | free text                          | yes       |
| `level`                 | Level                 | number | 3, 4, 5, 6                         | yes       |
| `type`                  | Type                  | string | one-letter type code (DM-02)       | yes       |
| `category`              | Category              | string | category name (DM-02)              | yes       |
| `credit`                | Credit                | number | 1–6                                | yes       |
| `semester`              | Semester              | number | 1–8                                | yes       |
| `status`                | Status                | string | Ongoing, Completed, Drop           | yes       |
| `duration`              | Duration              | string | 1 Semester, 2 Semester             | yes       |
| `grade`                 | Grade                 | string | grades in DM-03                    | yes       |
| `year-taken`            | Year Taken            | number | e.g. 2024                          | yes       |
| `is-gpa-included`       | GPA Included          | string | Yes, No                            | yes       |
| `course-type`           | Course Type           | string | Compulsory, Elective               | yes       |
| `converted-course-code` | Converted Course Code | string | optional, e.g. EEX5373             | hidden    |
| `converted-name`        | Converted Course Name | string | optional, free text                | hidden    |
| `converted-type`        | Converted Type        | string | optional, type code (DM-02)        | hidden    |
| `converted-level`       | Converted Level       | number | optional, 3–6                      | hidden    |
| `converted-credit`      | Converted Credit      | number | optional, 1–6                      | hidden    |

**Acceptance criteria:**
- Course codes are stored in upper case.
- Empty values are stored as `''`.
- Numeric fields are exported as JSON numbers.
- Unknown extra keys in uploaded data are kept and exported unchanged.
- A value outside the allowed list is kept and shown as an extra option; it is never dropped.

### DM-02 Type codes

**Type** is always the one-letter code; **Category** is always the full name.

| Type | Category             |
| ---- | -------------------- |
| X    | Engineering          |
| Y    | Engineering Projects |
| Z    | Mathematics          |
| I    | Industrial           |
| M    | Management           |
| J    | General              |
| W    | Industrial Placement |
| E    | English              |
| R    | Research             |

### DM-03 Grades and Grade Point Values (OUSL)

| Mark (Z%) | Grade | GPV |
| --------- | ----- | --- |
| 85–100    | A+    | 4.0 |
| 75–84     | A     | 4.0 |
| 70–74     | A-    | 3.7 |
| 63–69     | B+    | 3.3 |
| 55–62     | B     | 3.0 |
| 50–54     | B-    | 2.7 |
| 45–49     | C+    | 2.3 |
| 40–44     | C     | 2.0 |
| 35–39     | C-    | 1.7 |
| 30–34     | D+    | 1.3 |
| 20–29     | D     | 1.0 |
| 0–19      | E     | 0.0 |

Grades are entered directly; the marks are for reference only.

### DM-04 Predefined course list
**Statement:** `data/courses-db.json` is an array of course objects using the DM-01 keys (without status, grade or year).

**Acceptance criteria:**
- Course codes are unique.
- Each `category` matches its `type` code.
- `is-gpa-included` is left blank, so the add form selects it by BR-01. A flag set here is copied as an
  exception (none at present).

### DM-05 Upload file formats
**Statement:** An upload can be:
- an array of courses: `[ {...} ]`
- a single course object: `{ ... }`
- a wrapper object: `{ "courses": [ ... ] }`

**Acceptance criteria:**
- Files saved with a UTF-8 BOM are accepted.
- Non-object entries are ignored.
- Invalid JSON, or a file without course objects, shows an error toast and leaves the current data untouched.

---

## 5. Business rules

### BR-01 Course-code rule
**Statement:** In a code like `EEX3345`:
- character 3 (index 2) is the **type** (X)
- character 4 (index 3) is the **level** (3)
- character 5 (index 4) is the **credit** (3)

The GPA Included default comes from the level and the course type:

| Level | Course type        | GPA Included default |
| ----- | ------------------ | -------------------- |
| 5, 6  | any                | Yes                  |
| 4     | Compulsory         | Yes                  |
| 4     | Elective, or blank | No                   |
| 3     | any                | No                   |

This rule only sets a default in the add form; levels 4–6 may have exceptions (BR-02).

**Acceptance criteria:**
- Typing `EEX5362` fills type X, category Engineering, level 5, credit 3, GPA Included Yes.
- Typing `EEX4399` gives No; choosing course type Compulsory changes it to Yes, Elective back to No.
- Codes that are not 3 letters followed by 4 digits fill nothing.
- Digits outside the allowed ranges are not filled.

### BR-02 The stored GPA flag decides; level 3 never counts
**Statement:** For levels 4–6, the stored `is-gpa-included` value is what Real GPA uses, whether it came
from the upload, the add form or a manual edit, so exceptions to BR-01 are allowed. Level-3 courses
are never included in the Real GPA, even when flagged Yes. The level used is the effective level (BR-11).

**Acceptance criteria:**
- A level-4 elective with flag Yes, and a level-5 course with flag No, are kept as stored (exceptions set by
  the user or in the uploaded file).
- A level-3 course with flag Yes is left out of the Real GPA and of the GPA-included credits.
- A level-3 course converted to level 4 with flag Yes counts; a level-4 course converted to level 3 does not.
- Changing a course's level does not change its flag.

### BR-13 Warn about level-3 courses marked GPA Included
**Statement:** When the user tries to include a level-3 course in the Real GPA, a warning toast says that
level 3 courses are never included in the Real GPA. The value is kept; it has no effect (BR-02).

**Acceptance criteria:**
- Add form: choosing Yes for a level-3 course warns once; the course can still be added.
- Tables: changing GPA Included or Level so a level-3 course is flagged Yes warns, naming the course.
- Edit modal: saving a level-3 course flagged Yes warns, as well as "Changes saved".
- Upload: if any loaded course is level 3 and flagged Yes, one warning gives their number.

### BR-03 Normalisation on load
**Statement:** Uploads and the predefined list are cleaned up when loaded.

**Acceptance criteria:**
- `Course Code`, `courseCode` and `code` become `course-code`.
- `Year Taken` and `year` become `year-taken`; `is_gpa_included` becomes `is-gpa-included`.
- When two spellings of a key are present, the first non-empty value wins.
- `"3"` becomes `3` in numeric fields.
- Fixed choices are matched ignoring case: `completed` becomes `Completed`.
- Grades:
  - `a` → `A`
  - `A⁺` → `A+`
  - `B⁻`, `B–`, `B—` or `B−` → `B-`
  - `-` → empty
  - unknown grades are kept as written
- `true` / `false` become `Yes` / `No`.
- Course codes and converted course codes are upper-cased.
- `convertedType`, `Converted Code` and `convertedName` become `converted-type`, `converted-course-code` and `converted-name`.
- A converted type given as a name (`industrial`) becomes its code (`I`).

### BR-04 Type/Category repair
**Acceptance criteria:**
- Swapped values (`type: "Industrial"`, `category: "I"`) are swapped back.
- A category name given as the type is turned into its code, and the category is filled in.
- A type code with no category gets its category filled in.
- A one-letter code in the category (`type: "I"`, `category: "I"`) becomes the full name (`Industrial`),
  in the table and in the downloaded file. When the two letters disagree, the type wins.

### BR-05 Unique course codes
**Statement:** A course code (ignoring case) appears only once across the registered list and the queue.

**Acceptance criteria:**
- The add form rejects a code that already exists in either list.
- Register All skips a queued course whose code is already registered (BR-08).

### BR-06 Gradable course
**Statement:** A course is gradable when all of these are true:
- its status is not `Drop`
- its grade is one of the DM-03 grades
- its credit is a number greater than 0

**Acceptance criteria:**
- Otherwise the reason is `dropped`, `no grade`, `unknown grade "X"` or `no credit`.
- When there are several reasons, they are joined with commas.

### BR-07 GPA formula
**Statement:** GPA = Σ(GPVᵢ × CRᵢ) / Σ(CRᵢ), over gradable courses, where CRᵢ is the effective credit (BR-11).
- **Real GPA:** gradable courses with flag Yes, except level 3 (BR-02).
- **Overall GPA:** all gradable courses.

**Acceptance criteria:**
- Shown with 2 decimals.
- Shown as `–` when no course qualifies.
- A course converted from 3 to 2 credits is weighted by 2; its virtual credit is not in the GPA.

### BR-08 Register All
**Statement:** Register All moves queued courses into the registered list, except courses whose code is
already registered; those stay in the queue.

**Acceptance criteria:**
- A toast reports "N course(s) registered".
- A warning lists the codes that were skipped.

### BR-09 Row highlighting
**Statement:** A row is highlighted as:
- *missing* when any critical field is empty
- *converted* when any converted field is set

**Acceptance criteria:**
- The highlight updates immediately after an inline edit.

### BR-10 Type → Category sync
**Statement:** Selecting a type code anywhere (form, modal, table) sets the matching category.

**Acceptance criteria:**
- Changing a table row's type from X to I changes its category to Industrial.

### BR-11 Converted values
**Statement:** Every calculation, query and grouping uses a course's effective values: converted type,
level and credit replace the originals when set. The stored course keeps its original values.

**Acceptance criteria:**
- A course with converted type I is counted under I – Industrial in the category breakdowns.
- A course with converted level 6 is counted under level 6.
- A converted credit is used for GPA weighting and the credit breakdowns.
- Each converted value applies on its own; a blank one leaves the original in use.
- The GPA flag is not changed by a converted level (BR-02).
- The downloaded file still contains the original and the converted values.

### BR-12 Virtual credits
**Statement:** When the converted credit is lower than the original credit, the difference is a
*virtual credit*. Virtual credits count towards total credits but not towards the GPA.

**Acceptance criteria:**
- 3 credits converted to 2 gives 1 virtual credit; completed credits still include all 3.
- A converted credit equal to or higher than the original gives no virtual credit.
- Virtual credits are included in: the credit progress bar, completed and ongoing credits, the status
  summary and the queue's total credits.
- Virtual credits are not included in: the GPA, GPA-included credits, or the category and level
  credit breakdowns (in the statistics tab and in the queue statistics).
- The Virtual Credits card and the progress text count completed and ongoing courses only, not dropped ones.

---

## 6. Functional requirements

### 6.1 Upload & registered courses (tab 1)

#### FR-UPL-01 Upload a file
**Statement:** Upload a JSON file by clicking the upload zone, using the keyboard on it, or dragging a file onto it.

**Acceptance criteria:**
- The file is parsed (DM-05) and normalised (BR-03, BR-04).
- A success toast shows how many courses were loaded.

#### FR-UPL-02 Confirm before replacing
**Acceptance criteria:**
- If registered courses exist, the user is asked before they are replaced.
- Cancelling keeps the current data.

#### FR-UPL-03 Re-upload the same file
**Acceptance criteria:**
- Choosing the same file a second time triggers a new upload.

#### FR-UPL-04 Demo dataset
**Statement:** A "Load Demo Data" button on the first tab loads `data/demo-courses.json`, so visitors and
testers can try the app without a file of their own.

**Acceptance criteria:**
- If registered courses exist, the user is asked before they are replaced (as FR-UPL-02).
- Loading clears search, filters and sort, and a toast reads "Loaded 27 courses from the demo dataset".
- If the file cannot be fetched, an error toast is shown and nothing changes.
- The demo uses real courses from the course list with valid values, shows every status, converted courses
  with a virtual credit and one row with a missing value, and produces no warnings when loaded.
- It gives 62 completed + 14 ongoing credits, Real GPA 3.32, Overall GPA 3.38 (TST-07).

#### FR-REG-01 Registered table
**Statement:** Show the registered courses in a table with all non-hidden fields.

**Acceptance criteria:**
- Header badges show the course count, the number missing critical fields, and the number converted.
- When empty, the table suggests uploading or registering courses.

#### FR-REG-02 Inline editing
**Statement:** Every visible cell can be edited in place; changes update the data immediately.

**Acceptance criteria:**
- The input keeps focus while typing (the table does not re-render).
- Statistics update.

#### FR-REG-03 Row actions
**Acceptance criteria:**
- **Edit** opens the edit modal (FR-MOD-01).
- **Delete** asks for confirmation, removes the course and shows a toast.

#### FR-REG-05 Search and filter
**Statement:** A toolbar above the registered table narrows the rows shown, without changing the data.

**Acceptance criteria:**
- A search box matches course code, name, converted code and converted name (case-insensitive, substring).
- Filter dropdowns for Level, Type, Category, Credit, Semester, Status, Year Taken, Duration, Grade,
  GPA Included and Course Type list the values present in the data (grades best first), plus
  "(empty)" when some courses leave the field blank. A chosen value stays listed even if no course has it.
- "Problems only" shows the rows missing a critical field (the highlighted rows, BR-10).
- Search, filters and "Problems only" combine (AND). Active dropdowns are highlighted.
- "Clear filters" resets search, filters and "Problems only" (not the sort); it is disabled when none is active.
- "Showing N of M" gives the count; with no match, the table says so.
- The toolbar is hidden when the list is empty; loading a new file clears search, filters and sort.
- Values that come from the file are escaped (NFR).

#### FR-REG-06 Sort
**Statement:** Clicking a column header sorts the registered table by that column.

**Acceptance criteria:**
- Clicks cycle ascending → descending → stored order; the header shows ▲/▼ and `aria-sort`.
- Numbers sort numerically, grades best first (A+ to E), text ignoring case.
- Empty values are last in both directions; equal values keep the stored order.
- Edit, Delete and inline edits in a sorted or filtered view act on the right course; the stored order and
  the downloaded file are unchanged.
- The queue table has no toolbar and no sorting.

#### FR-REG-04 Download
**Statement:** Download the registered list as `registered-courses-YYYY-MM-DD.json` (pretty-printed).

**Acceptance criteria:**
- The button is disabled when the list is empty.
- If the queue is not empty, a warning says those courses are not included.

### 6.2 Add courses (tab 2)

#### FR-ADD-01 Form fields
**Statement:** The form shows every DM-01 field.

**Acceptance criteria:**
- The converted fields sit behind a "Show Hidden Fields" toggle.
- The toggle's label and `aria-expanded` reflect its state.

#### FR-ADD-02 Required fields
**Acceptance criteria:**
- Submitting without Course Code or Course Name shows a warning and adds nothing.

#### FR-ADD-03 Auto-fill from the code
**Statement:** Typing a code fills fields using BR-01.

**Acceptance criteria:**
- A field the user has edited is never overwritten.
- GPA Included follows BR-01 whenever the code, level or course type changes, until the user picks it.
- A course chosen from the predefined list (by code or by name) gets GPA Included from BR-01, using its level
  and course type; e.g. EEI4346 (level 4, Compulsory) gives Yes and EEX4373 (level 4, Elective) gives No.
  A value the user chose before picking is kept. Only a flag set in the course list (DM-04) is copied.
- Auto-filled fields keep updating as the code changes.
- Typing a converted course code fills the converted name, type, level and credit from the predefined
  list, or from the code (BR-01) when the course isn't in the list. Original fields are not touched.
- A converted value auto-filled from an earlier code is cleared when the new code doesn't give one.

#### FR-AC-01 Code autocomplete
**Acceptance criteria:**
- Suggestions are predefined courses whose code contains the typed text (case-insensitive).
- Each suggestion shows the code and name.
- At most 10 suggestions.

#### FR-AC-02 Name autocomplete
**Acceptance criteria:**
- After 2+ characters, suggestions are courses whose name contains the text.
- Each suggestion shows the name and code.
- At most 10 suggestions.

#### FR-AC-03 Choosing a suggestion
**Acceptance criteria:**
- A suggestion can be chosen with the mouse, or with ↑/↓ and Enter.
- Choosing one fills the form from the predefined course.
- Status, grade and year already typed by the user are kept.
- Esc or leaving the field closes the list.

#### FR-ADD-04 Add to queue
**Acceptance criteria:**
- A duplicate code is rejected with an error (BR-05).
- A code not in the predefined list asks for confirmation, and is added if confirmed.
- After adding, the form clears and focus returns to Course Code.

### 6.3 Queue (tab 2)

#### FR-QUE-01 Queue table
**Statement:** Queued courses appear immediately in an editable table that behaves like FR-REG-02 and FR-REG-03.

**Acceptance criteria:**
- The header shows the queue count.
- When empty, the table suggests using the form.

#### FR-QUE-02 Live queue statistics
**Acceptance criteria:**
- Chips: total courses, total credits, number compulsory, number elective.
- Breakdowns of courses and credits by category, by level and by course type, using effective values (BR-11).
- Total credits include virtual credits; the breakdowns show converted credits only (BR-12).
- A message is shown when the queue is empty.

#### FR-QUE-03 Register All to Main
**Acceptance criteria:**
- Follows BR-08.
- Disabled when the queue is empty.
- Registered courses appear in tab 1 and in the statistics.

#### FR-QUE-04 Clear Queue
**Acceptance criteria:**
- Asks for confirmation.
- Disabled when the queue is empty.

### 6.4 Edit modal

#### FR-MOD-01 Edit all fields
**Statement:** A modal edits all fields of a course, including the hidden ones.

**Acceptance criteria:**
- The title is "Edit: " followed by the course code and name (e.g. "Edit: EEX3345 Data Science").
- Save applies all changes at once and shows a toast.
- Cancel, ✕, Esc or a click on the backdrop closes it without saving.

### 6.5 Statistics (tab 3), registered courses only

#### FR-STAT-01 Empty state
**Acceptance criteria:**
- With no registered courses, a message prompts the user to upload, and no tables are shown.

#### FR-STAT-02 Credit progress bar
**Statement:** Completed and ongoing credits are shown against an editable target (default 125).

**Acceptance criteria:**
- The text reads "C completed + O ongoing = T / target (R remaining)".
- Credits include virtual credits (BR-12); when there are any, the text ends with ", incl. V virtual".
- A blank target, or one ≤ 0, uses 125.
- The segments never exceed 100%.

#### FR-STAT-03 Summary cards
**Acceptance criteria:**
- Cards: total courses, completed, ongoing, dropped, completed credits, ongoing credits, GPA-included credits,
  virtual credits.
- GPA-included credits are the credits of courses counted in the Real GPA (flag Yes, not level 3).
- The virtual credits card shows the virtual credits of completed and ongoing courses, also when 0,
  and explains them on hover.

#### FR-STAT-04 Real and Overall GPA
**Acceptance criteria:**
- Real and Overall GPA follow BR-07.
- The formula and the GPV list are shown.
- "Excluded from GPA (n)" lists each excluded course with its reason (BR-06).
- "Not counted in the Real GPA (n)" lists level-3 courses flagged Yes (BR-02), shown only when there are any.

#### FR-STAT-18 What-if GPA
**Statement:** A "What-if GPA" card, under the GPA overview, lets the user pick an expected grade for each
ongoing course and shows the projected Real and Overall GPA.

**Acceptance criteria:**
- One row per ongoing course: course, credits, whether it counts in the Real and Overall GPA or the Overall GPA
  only, and an expected-grade dropdown (blank = no projection for that course).
- The projected Real and Overall GPA follow BR-07 with the expected grades applied, and show the current value
  and the change (e.g. "now 3.67 +0.08"). Courses not flagged GPA Included, and level-3 courses, only move the
  Overall GPA (BR-02).
- "Set all to" applies one grade to every ongoing course; "Clear" removes every choice and is disabled when
  there are none.
- Expected grades are not saved: the courses, the download and the GPA overview are unchanged.
- Choices are kept when other courses are edited; a course that is no longer ongoing leaves the card.
- With no ongoing courses, the card says so and hides its controls.

#### FR-STAT-05 to FR-STAT-14 Statistics tables

| ID         | Table                     | Columns                                 | Order / notes         |
| ---------- | ------------------------- | --------------------------------------- | --------------------- |
| FR-STAT-05 | Status summary            | Status, Courses, Credits                | –                     |
| FR-STAT-06 | Current (ongoing) courses | Course, Level, Sem, Credits, Type, Cat. | ongoing only          |
| FR-STAT-07 | By category               | Category, Total, Credits, Courses       | by type code          |
| FR-STAT-08 | By level                  | Level, Total, Credits, Courses          | numeric               |
| FR-STAT-09 | By grade                  | Grade, Total, Courses                   | A+ → E, then ungraded |
| FR-STAT-10 | By course type            | Course Type, Total, Courses             | Compulsory / Elective |
| FR-STAT-11 | GPA inclusion             | GPA Included, Total, Courses            | Yes / No / Unknown    |
| FR-STAT-12 | Empty / missing props     | Course, checked fields, Missing         | see criteria below    |
| FR-STAT-13 | Courses in a given year   | Course, Year, Sem, Credits, Status      | year selector         |
| FR-STAT-14 | Property inventory        | Property, Used in (n / total), Unique   | see criteria below    |

**Acceptance criteria:**
- FR-STAT-05 to FR-STAT-11 and FR-STAT-13 use effective values (BR-11); FR-STAT-12 and FR-STAT-14 check the stored values.
- Converted courses are marked 🔄 in course lists, and their labels name the converted course.
- **Credits columns (FR-STAT-06, FR-STAT-13):** show "2 (+1 virtual)" when a course has virtual credits.
- **Category column (FR-STAT-07):** shows the code badge and the category name.
- **FR-STAT-12:**
  - Lists only courses with an empty level, type, credit, semester, duration, category, year-taken, course-code, grade or status.
  - The Missing column names the empty fields.
  - "No missing properties" is shown when nothing is missing.
- **FR-STAT-13:**
  - The selector offers "All Years" plus each distinct year, sorted.
  - The selection is kept when data changes.
- **FR-STAT-14:**
  - One row per visible field except name.
  - Unique values are sorted; the first 8 are shown, then "…".

#### FR-STAT-15 Course names on hover
**Acceptance criteria:**
- In every list of courses, hovering a code shows the full name.

#### FR-STAT-16 Automatic refresh
**Acceptance criteria:**
- Any change to the registered list refreshes the statistics.
- Editing a grade inline updates the GPA without a reload.

#### FR-STAT-17 Converted courses table
**Statement:** A "Converted Courses" table, at the bottom of the statistics page, lists every registered course
with at least one converted value (code, name, type, level or credit), with all its converted values.

**Acceptance criteria:**
- Columns: Course, Status, Converted Code, Converted Name, Type, Level, Credit, Virtual Credits.
- A converted type, level or credit is shown as "original → converted" (e.g. `4 → 6`); an unset one as `–`.
- Hovering a converted type shows its category name.
- Virtual Credits follows BR-12 (`0` when there are none).
- The header badge shows the number of converted courses.
- The table is hidden when no course has a converted value, and updates after every edit.

### 6.6 General UI

#### FR-UI-01 Tabs
**Acceptance criteria:**
- Three tabs: Upload & Registered, Add Courses, Statistics.
- The active tab has `aria-selected="true"`.

#### FR-UI-02 Toasts
**Acceptance criteria:**
- Success, warning and error toasts disappear after about 3 seconds.
- Error toasts use `role="alert"`.

---

## 7. Acceptance baseline (tests)

### TST-01 Commands
- `npm test` runs all tests.
- `npm run test:unit` runs the logic tests.
- `npm run test:e2e` runs the browser tests.

### TST-02 Fixture results
`test/fixtures/registered-courses.json` (9 courses) MUST give:

| Measure          | Expected |
| ---------------- | -------- |
| Completed credit | 18       |
| Ongoing credit   | 9        |
| Real GPA         | 3.67     |
| Overall GPA      | 3.60     |

In the fixture, EEX4373 has converted level 5, so it counts under level 5 in the level breakdown.

### TST-03 Regression tests
Every bug fix comes with a test that fails without the fix.

### TST-04 Converted courses
**Statement:** BR-11 and BR-12 MUST be covered by unit tests (`test/unit/conversion.test.js`) and by
the browser test group "converted courses (BR-11, BR-12)" in `test/e2e/app.test.js`.

**Acceptance criteria:**
- Unit tests cover a lower, equal, higher, 0, blank and non-numeric converted credit.
- Browser tests cover the statistics tab, the queue statistics, row highlighting, labels, uploads and downloads.

### TST-05 Search, filter and sort
**Statement:** FR-REG-05 and FR-REG-06 MUST be covered by unit tests (`test/unit/table-view.test.js`) and by
the browser test group "registered table search, filter and sort".

### TST-06 GPA Included rules
**Statement:** BR-01, BR-02 and BR-13 MUST be covered by unit tests (`suggestGpaIncluded` in
`test/unit/course.test.js`, `countsForRealGpa` and `isLevel3MarkedForGpa` in `test/unit/gpa.test.js`) and by
the browser test group "GPA Included rules (level 3 never in the Real GPA)".


### TST-07 Demo dataset
**Statement:** FR-UPL-04 MUST be covered by unit tests (`test/unit/demo-data.test.js`: values, links to the
course list, GPA rules, expected statistics) and by the browser test group "demo dataset".

### TST-08 What-if GPA
**Statement:** FR-STAT-18 MUST be covered by unit tests (`projectCourses`, `projectGPA` in
`test/unit/gpa.test.js`) and by the browser test group "what-if GPA", with hand-checked projected values.

---

## 8. Out of scope

- Backend, accounts, sync between devices.
- Persistence beyond the downloaded file.

---

## 9. Open questions

### OQ-01 Converted values (resolved)
**Decision (2026-12-09):** converted type, level and credit replace the originals in every calculation
(BR-11); a lower converted credit leaves virtual credits (BR-12).

### OQ-02 Course-list GPA flags (resolved)
**Decision (2026-12-09):** BR-01 is only the add-form default (levels 5–6, and compulsory level 4); levels 4–6
may be exceptions and level 3 never counts (BR-02).

**Update (2026-12-10):** the course list no longer stores GPA flags (all `is-gpa-included` values are blank),
so the add form selects every course's flag by BR-01, including picked suggestions. EEX4373 and EEW5611 are
no longer exceptions; a unit test checks the flags stay blank.

**Closed:** LLJ3265 (level 3) was flagged Yes in the course list; it was corrected to No. A unit test
now checks that no level-3 course in the list is flagged Yes.

---

## 10. Traceability (v1 → v2)

| v1 requirement (Requirements.md)           | v2 IDs                       |
| ------------------------------------------ | ---------------------------- |
| Simple web page, no backend                | SC-01, SC-02, NFR-01         |
| Calm and responsive interface              | NFR-03                       |
| Predefined course database (JSON)          | DM-04, FR-AC-01 to FR-AC-03  |
| Uploaded registered JSON → array           | DM-05, FR-UPL-01             |
| Registered courses shown in a table        | FR-REG-01                    |
| Edit values in table, array updated        | FR-REG-02                    |
| Form to add courses; code + name required  | FR-ADD-01, FR-ADD-02         |
| New courses table below                    | FR-QUE-01                    |
| Search predefined DB by code / name        | FR-AC-01, FR-AC-02, FR-AC-03 |
| Course not in DB can still be added        | FR-ADD-04                    |
| Inserted courses shown live, editable      | FR-QUE-01                    |
| Register button adds to registered list    | FR-QUE-03, BR-08             |
| Download updated JSON                      | FR-REG-04                    |
| Course attributes list                     | DM-01                        |
| Hidden converted level / credit, highlight | DM-01, BR-09, BR-11          |
| Converted values used, virtual credits     | BR-11, BR-12, FR-STAT-02/03  |
| Converted courses table                    | FR-STAT-17                   |
| All attributes in add form                 | FR-ADD-01                    |
| Auto-extract from code; level 5–6 in GPA   | BR-01, BR-02, FR-ADD-03      |
| GPA default by level/course type; level 3  | BR-01, BR-02, BR-13          |
| Search, filter and sort registered table   | FR-REG-05, FR-REG-06         |
| Delete course from both tables             | FR-REG-03, FR-QUE-01         |
| Separate button to edit all values         | FR-MOD-01                    |
| Property inventory                         | FR-STAT-14                   |
| Empty or missing properties                | FR-STAT-12                   |
| Current (ongoing) courses                  | FR-STAT-06                   |
| Status summary / summary                   | FR-STAT-03, FR-STAT-05       |
| By category                                | FR-STAT-07                   |
| By level                                   | FR-STAT-08                   |
| Courses taken in a specific year           | FR-STAT-13                   |
| By grade                                   | FR-STAT-09                   |
| By course type                             | FR-STAT-10                   |
| Is included in GPA                         | FR-STAT-11                   |
| Credit progress bar, editable total (125)  | FR-STAT-02                   |
| Real / Overall GPA, excluded courses shown | FR-STAT-04, BR-06, BR-07     |
| Demo dataset for visitors and testing      | FR-UPL-04, TST-07            |
| What-if GPA with expected grades           | FR-STAT-18, TST-08           |
| Type code table                            | DM-02 (adds R = Research)    |
| Grade / GPV table and GPA formula          | DM-03, BR-07                 |
