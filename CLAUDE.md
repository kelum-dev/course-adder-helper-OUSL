# CLAUDE.md

Course Adder Helper: a backend-free OUSL course registration helper. Plain
HTML/CSS/ES modules, no framework, no build step, no npm dependencies. Full
docs are in `docs/DOCUMENTATION.md`; requirements are in `docs/REQUIREMENTS.md`
(local only).

## Commands

```bash
npm start            # python3 -m http.server 8000 (must be served over HTTP, not file://)
npm test             # all tests (Node 22+ built-in runner)
npm run test:unit    # core logic only, fast
npm run test:e2e     # headless Chromium over CDP; skipped if no browser (CHROME_PATH to override)
```

Expected result: all tests pass, plus 1 `todo` (the courses-db code-rule check, see Open questions).

## Architecture rules

- `js/core/` is pure logic and must never touch the DOM (unit tests import it directly in Node).
- All state changes go through `js/core/store.js`, which emits `(source, reason)`. `reason === 'field'`
  means an inline cell edit; tables must **not** re-render on it, or they lose input focus.
- The UI is generated from `COURSE_FIELDS` in `js/core/config.js`. To add a field, edit the schema
  (and `KEY_ALIASES` for other spellings), not the HTML.
- Every value from a file or from user input must go through `escHtml` before it is inserted
  into HTML. Toasts use `textContent`.
- `type` is the one-letter code (X, I, M…) and `category` is the full name; `normalizeCourse` fixes swapped values.
- Course code `EEX3345`: index 2 = type, 3 = level, 4 = credit.
- GPA Included default (add form only, `suggestGpaIncluded`): levels 5–6 → Yes; level 4 → Yes only if
  Compulsory; level 3 → No. Levels 4–6 may be exceptions: the stored flag wins.
- Real GPA = gradable courses with `is-gpa-included === 'Yes'`, never level 3 (`countsForRealGpa`, effective
  level); setting a level-3 course to Yes warns (`isLevel3MarkedForGpa`). Overall GPA = all gradable courses.
- Statistics use `effectiveCourse()` (`js/core/conversion.js`): converted type/level/credit replace the
  originals. A lower converted credit leaves `virtual-credit`, counted in total credits (`sumTotalCredits`)
  but never in the GPA or the category/level breakdowns (statistics tab and queue). Data-quality reports use
  the stored values.
- Status values (`STATUS` in config.js): Not Started (add-form default), In Progress, Pending, Eligible, Repeat,
  Passed. Every status except Passed counts as In Progress (`IN_PROGRESS_STATUSES`) and appears in the what-if GPA.
  Status never excludes a course from the GPA. There is no Drop status.
- Yearly credits 8–38 (`YEARLY_CREDIT_LIMITS`, `js/core/yearly-credits.js`) are a warning, never a block:
  `confirm()` on Add to Queue (maximum only) and on Register All (minimum and maximum), per `year-taken`.
  Counts the actual `credit` only (no converted or virtual credits; an exception to the `effectiveCourse` rule).
  The add form's Year Taken defaults to the current year; courses without a year are not counted.

## Testing conventions

- Unit tests are in `test/unit/*.test.js`; browser tests in `test/e2e/app.test.js` use `harness.js` (`page.run(fn, ...args)`).
- E2E suites for the Add tab must switch to that tab first; hidden panels can't receive focus.
- `test/fixtures/registered-courses.json` has hand-checked results: 18 passed + 13 in progress credits (incl. 1 Eligible), Real GPA 3.67, Overall GPA 3.60.
- Converted courses: unit tests in `test/unit/conversion.test.js`; browser tests in the
  "converted courses (BR-11, BR-12)" group, which builds data with `convert({ CODE: { ...fields } })`.
- When fixing a bug, add a test that fails without the fix.

## Git

- Commit with the locally configured git identity; don't override the author.
- Commit only when asked. Write descriptive messages that cover what changed, what's new and the test results.
- The default branch is `main`, tracking `origin/main` (https://github.com/kelum-dev/course-adder-helper-OUSL).
  Do feature work on a branch and merge with `--no-ff`.
- `gh` isn't installed: push a branch and open PRs on the GitHub website. Push only when asked.

## Open questions (awaiting a decision from the user)

- The GPA flag doesn't follow level edits or a converted level. Any change here needs the user's decision.
