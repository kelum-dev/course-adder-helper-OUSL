# CLAUDE.md

Course Adder Helper: a backend-free OUSL course registration helper. Plain HTML/CSS/ES modules, no
framework, no build step, no npm dependencies. Full docs: `docs/DOCUMENTATION.md`; requirements:
`docs/REQUIREMENTS.md` (BR-xx ids used in test names come from there).

## Commands

```bash
npm start                                   # python3 -m http.server 8000 (needs HTTP, not file://)
npm test                                    # all tests (Node 22+ built-in runner)
npm run test:unit                           # core logic only, fast
npm run test:e2e                            # headless Chromium over CDP; skipped if no browser (CHROME_PATH to override)
node --test test/unit/gpa.test.js           # one file
node --test --test-name-pattern="what-if" "test/**/*.test.js"   # tests whose name matches
```

Expected result: all tests pass, plus 1 `todo` (the courses-db code-rule check, see Open questions).
Run `npm test` before saying a change is done.

## Architecture rules

- `js/core/` is pure logic and never touches the DOM (unit tests import it directly in Node).
- All state changes go through `js/core/store.js`, which emits `(source, reason)`. `reason === 'field'`
  means an inline cell edit; tables must not re-render on it, or they lose input focus.
- The UI is generated from `COURSE_FIELDS` in `js/core/config.js`. To add a field, edit the schema
  (and `KEY_ALIASES` for other spellings), not the HTML.
- Every value from a file or from user input goes through `escHtml` before it is inserted into HTML.
  Toasts use `textContent`.
- Warnings the user can override use `confirm()`; they never block.

## Domain rules (the user's decisions; don't change them without asking)

- GPA Included default (add form, `suggestGpaIncluded`): levels 5–6 → Yes; level 4 → Yes only if
  Compulsory; level 3 → No. The stored flag wins.
- Real GPA = `is-gpa-included === 'Yes'`, never level 3 (effective level). Overall GPA = all gradable courses.
- Statistics use `effectiveCourse()`: converted values replace the originals. Virtual credit counts in
  total credits only, never in the GPA or the category/level breakdowns.
- Status never excludes a course from the GPA; the what-if GPA covers every status except Passed.
- Yearly credits 8–38 are a warning and count the actual `credit` only (an exception to `effectiveCourse`).

## Testing

- Unit tests: `test/unit/*.test.js`. Browser tests: `test/e2e/app.test.js`, driven by `harness.js`
  (`page.run(fn, ...args)`; helpers on `t` such as `submitAdd`, `upload`, `select`, `tab`).
- E2E suites for the Add tab must switch to that tab first; hidden panels can't receive focus.
- The registered table's fields are locked by default: call `t.allowEditing()` before an inline edit.
- `harness.js` stubs `window.confirm`: set `__t.confirmAnswer`, read the messages from `__t.confirms`.
- Course codes in e2e tests must exist in `data/courses-db.json`; other codes trigger an extra
  "not in the predefined course list" confirm. The DB's key is `code` (an alias of `course-code`).
- `test/fixtures/registered-courses.json` has hand-checked results: 18 passed + 13 in progress credits
  (incl. 1 Eligible), Real GPA 3.67, Overall GPA 3.60. Credits per year: 2022 4, 2023 5, 2024 6, 2025 7, 2026 9.
  Changing the fixture or `data/demo-courses.json` changes the expected numbers in tests and docs.
- Converted courses: unit tests in `test/unit/conversion.test.js`; browser tests in the
  "converted courses (BR-11, BR-12)" group, which builds data with `convert({ CODE: { ...fields } })`.
- Every new feature gets new test cases (unit tests for `js/core/` logic, e2e tests for UI behaviour).
- When an existing feature or rule changes, find the tests that cover it and update them if needed.
- When fixing a bug, add a test that fails without the fix.
- When a rule changes, update `docs/DOCUMENTATION.md`, `README.md` and this file too.

## Git

- Commit with the locally configured git identity; don't override the author.
- Commit only when asked. Write descriptive messages that cover what changed, what's new and the test results.
- Stage files by name. `Instructions.md` is private (excluded in `.git/info/exclude`); never commit it.
- The default branch is `main`, tracking `origin/main` (https://github.com/kelum-dev/course-adder-helper-OUSL).
  Do feature work on a branch and merge with `--no-ff`. Check the current branch before committing or merging.
- `gh` isn't installed: push a branch and open PRs on the GitHub website. Push only when asked.

## Open questions (awaiting a decision from the user)

- The GPA flag doesn't follow level edits or a converted level. Any change here needs the user's decision.
