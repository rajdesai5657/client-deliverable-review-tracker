# Test Log

Every result below comes from a command that was actually run on 2026-12-03 (Node.js v22.23.5, express 5.3.0, better-sqlite3 12.11.1, headless Chromium for the browser run). Nothing here is assumed.

## Required checks

| Check | How it was tested | Result |
| --- | --- | --- |
| **Invalid GitHub URL is rejected** | API: 11 bad URLs (plain text, `http://`, gitlab.com, owner only, extra path, lookalike hosts such as `github.com.evil.com`, credentials in URL, `..`, `javascript:`, empty) each returned **400** with a `github_url` error. Browser: `https://gitlab.com/x/y` shows an inline error and sends no request. | PASS |
| **Feedback is required for Changes Requested** | API: missing, `null`, `""` and whitespace-only feedback each returned **400**, and the record stayed Pending with no feedback in SQLite. Browser: empty and whitespace-only feedback in the modal are blocked and no PATCH is sent. | PASS |
| **An approval is saved** | API: `PATCH …/review` with `Approved` returned **200**; the row in SQLite then read `Approved`. Browser: the badge turned green immediately and the status survived a page reload. | PASS |
| **Records survive a server restart** | Automated: server and database closed and reopened on the same file; statuses and feedback were unchanged. Live: listing captured, server stopped (SIGTERM) and started again, no "Seeded…" message, listing identical (`diff` showed no difference). | PASS |

Also verified: Changes Requested plus feedback is saved and shown in the list; empty title and empty summary are rejected (400); new submissions are always Pending; both dashboards load.

## Bug found and fixed

**Developer Dashboard scrolled sideways on phones.**
- **Found by:** the browser check "no horizontal overflow at 390 px" failed on its first run: page width 415 px in a 390 px viewport.
- **Cause:** the single-column layout used `grid-template-columns: 1fr`, which cannot shrink below the form inputs' intrinsic width.
- **Fix:** `grid-template-columns: minmax(0, 1fr)` in `public/css/styles.css`.
- **Verified:** the check passes, and a sweep of 26 viewport widths (320–1920 px) on both pages found no overflow.

## Test runs

| Run | Result |
| --- | --- |
| `npm test` (Node test runner, real server on a random port, temporary DB) | **28 / 28 passed** |
| Browser check `tests/e2e/browser_check.py` (fresh database) | **32 / 32 passed** |
| Clean-room install: unzip into a new folder, `npm install`, `npm ci`, `npm test`, start, restart | passed |

## Other issues found along the way

- `npm test` failed on Node 22 (a bare directory is treated as a file); the script now uses a `tests/*.test.js` glob.
- The clean-room install failed with `better-sqlite3` 13.x (it tried to compile from source when installing from the lockfile, and needs Node 22+). Switched to 12.x, which installs cleanly and supports Node 20+.
- The summary field originally required 10+ characters, which is stricter than "short summary" in the brief and would reject input like "Todo app". It now only has to be non-empty, with a unit test added.
- The reviewer table was cramped and hid the action buttons between about 820 and 1300 px; below 1340 px it now shows as stacked cards.

## Limitations

- Tested on Node.js 22 and Chromium only; `engines` states Node 20+.
- No login, as the brief does not ask for one.
- The optional Web3 extension was not built.

## Final Audit (2026-12-04)

Verified on Windows (Node.js v24.14.0, npm 11.9.0, Google Chrome headless via CDP):

- Flattened the nested `client-deliverable-review-tracker/client-deliverable-review-tracker` directory so all project files live at the project root.
- Initialized Git at the project root only (`git init`), with `node_modules/` and database files excluded via `.gitignore`.
- Updated frontend GitHub URL validation in `public/js/developer.js` (`isValidGithubUrl`) and port check in `server/validators/submissionValidator.js` so client and server validation match (`new URL`, `https:`, `github.com` / `www.github.com`, no port/credentials/query/hash, valid owner/repo, `.git` suffix handling).
- `npm test`: **28 / 28 passed** across 5 suites.
- Browser & restart audit (headless Chrome, 26 checks): verified Developer and Reviewer dashboards, form validation, live character counter, double-submit guard, approve flow, request-changes modal validation & feedback persistence, filter chips, search, clear filters, refresh button, mobile layout (`390x844`) & sidebar toggle, zero console/page errors, and SQLite persistence across a full server process restart.
- `tests/e2e/browser_check.py` was not executed directly in this session because the Python `playwright` package is not installed in the local Python environment.
