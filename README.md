# Client Deliverable Review Tracker

A small web application that replaces "paste the GitHub link in chat and hope someone remembers it". Developers submit project deliverables; reviewers approve them or send them back with feedback. Every submission has a clear status — **Pending**, **Approved** or **Changes Requested** — and everything is stored in SQLite.

| Developer Dashboard | Reviewer Dashboard |
| --- | --- |
| ![Developer dashboard](docs/screenshots/developer-dashboard.png) | ![Reviewer dashboard](docs/screenshots/reviewer-dashboard.png) |

## Features

**Developer Dashboard** (`/`)
- Submission form: project title, GitHub repository URL, short summary (all required)
- Validation on the frontend **and** the backend, with clear inline messages
- Only real GitHub repository URLs are accepted (`https://github.com/owner/repo`)
- New submissions automatically get **Pending** status
- Success notification after submitting
- Double-click protection: the button locks while a request is in flight (plus a server-side duplicate guard)
- "Recent submissions" panel showing the latest status of each deliverable

**Reviewer Dashboard** (`/reviewer`)
- Table of all submissions: title, summary, repository link, submission date, status, reviewer feedback
- **Approve** — status saved to SQLite and updated on screen immediately
- **Request Changes** — opens a modal; feedback is mandatory (empty or whitespace-only feedback is rejected on both client and server)
- Status filters (All / Pending / Approved / Changes Requested) with live counts
- Search by project title
- Loading skeleton, empty states, error state with *Try again*, success/error toast notifications
- Summary cards (total / pending / approved / changes requested)

**Design**: light SaaS look, navy/blue accents, status badges, responsive sidebar. Layout adapts for desktop, tablet and mobile (the table turns into stacked cards below 1340 px so the action buttons are never hidden).

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | HTML5, CSS3, Vanilla JavaScript (no frameworks, no build step) |
| Backend | Node.js, Express.js |
| Database | SQLite (via the `better-sqlite3` driver) |
| API | REST, JSON |
| Version control | Git / GitHub |

Runtime dependencies: `express`, `better-sqlite3`. Tests use only Node's built-in test runner.

## Folder structure

```
client-deliverable-review-tracker/
├── database/                  # SQLite file lives here (created automatically, git-ignored)
│   └── .gitkeep
├── docs/screenshots/          # README images
├── public/                    # Frontend (served statically by Express)
│   ├── index.html             #   Developer Dashboard
│   ├── reviewer.html          #   Reviewer Dashboard
│   ├── css/styles.css
│   └── js/
│       ├── common.js          #   API client, toasts, helpers
│       ├── developer.js
│       └── reviewer.js
├── server/
│   ├── index.js               # Entry point: opens DB, seeds if empty, starts server
│   ├── app.js                 # Express app factory
│   ├── config/index.js        # PORT and DB_PATH
│   ├── db/
│   │   ├── database.js        #   Opens DB, creates `submissions` table (IF NOT EXISTS)
│   │   └── seed.js            #   Demo data, inserted only into an EMPTY table
│   ├── routes/submissions.js  # The three REST endpoints
│   ├── validators/submissionValidator.js
│   └── middleware/errors.js   # Centralized error handling + response helpers
├── tests/
│   ├── api.test.js            # API + validation + error handling + page loading
│   ├── persistence.test.js    # Restart persistence + safe seeding
│   ├── helpers.js
│   └── e2e/browser_check.py   # Optional browser check (Python Playwright)
├── .env.example
├── .gitignore
├── package.json
├── README.md
└── test-log.md
```

## Prerequisites

- **Node.js 20 or newer** and npm (developed and tested on Node.js 22)
- Git (to clone / push)

## Installation

```bash
git clone https://github.com/siddhipatil13/client-deliverable-review-tracker.git
cd client-deliverable-review-tracker
npm ci
```

## Environment configuration

The application reads `process.env` directly and does **not** use `dotenv`. Configure `PORT` and `DB_PATH` using terminal environment variables or Node's `--env-file` option (`.env.example` is included only as a reference for variable names):

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | Port for the web server |
| `DB_PATH` | `database/submissions.db` | SQLite file location |

### Examples

- **macOS/Linux environment variables:**

  ```bash
  PORT=4000 DB_PATH=database/dev.db npm start
  ```

- **PowerShell environment variables:**

  ```powershell
  $env:PORT=4000; $env:DB_PATH="database/dev.db"; npm start
  ```

- **Node `--env-file=.env`:**

  ```bash
  node --env-file=.env server/index.js
  ```

## Running the application

```bash
npm start
```

Then open:

- Developer Dashboard: <http://localhost:3000/>
- Reviewer Dashboard: <http://localhost:3000/reviewer>

On the very first start the database file is created in `database/` and three demo submissions (one Pending, one Approved, one Changes Requested with feedback) are inserted. On later starts nothing is seeded or modified.

## API documentation

Base URL: `http://localhost:3000`. All bodies are JSON.

Successful responses: `{ "success": true, "data": ... }`
Error responses: `{ "success": false, "error": { "message": "...", "details": { "<field>": "..." } } }` (`details` appears for validation errors).

### 1. `POST /api/submissions` — create a submission

Body:

```json
{
  "title": "Billing Dashboard",
  "github_url": "https://github.com/octo-org/billing-dashboard",
  "summary": "Admin dashboard for invoices and payment history."
}
```

| Status | Meaning |
| --- | --- |
| `201` | Created. `data` is the new record with `status: "Pending"` |
| `400` | Validation failed (`details` lists each invalid field) |
| `409` | Identical submission received within the last 10 s (accidental double submit) |

Rules: title required (≤ 120 chars); summary required (≤ 1000 chars); `github_url` must be `https://github.com/<owner>/<repo>` (optional `.git` / trailing slash). Values are trimmed. Any `status` sent by the client is ignored.

### 2. `GET /api/submissions` — list submissions

Returns every submission, newest first (`created_at` descending). `200` with `data` as an array.

### 3. `PATCH /api/submissions/:id/review` — review a submission

Approve:

```json
{ "status": "Approved" }
```

Request changes (feedback required, not blank):

```json
{ "status": "Changes Requested", "feedback": "Please add unit tests." }
```

| Status | Meaning |
| --- | --- |
| `200` | Updated record returned in `data` |
| `400` | Invalid ID (not a positive integer), invalid `status`, or missing/blank feedback for *Changes Requested* |
| `404` | No submission with that ID |

Approving clears any older change-request feedback. Unknown routes return a JSON `404`; malformed JSON returns `400`; oversized bodies return `413`; unexpected failures return a generic `500` (details are logged server-side only).

### Quick curl examples

```bash
curl -X POST localhost:3000/api/submissions -H "Content-Type: application/json" \
  -d '{"title":"Demo","github_url":"https://github.com/octo-org/demo","summary":"A demo submission."}'

curl localhost:3000/api/submissions

curl -X PATCH localhost:3000/api/submissions/1/review -H "Content-Type: application/json" \
  -d '{"status":"Changes Requested","feedback":"Please add a README."}'
```

## Database

- Engine: SQLite, file `database/submissions.db` (created automatically; git-ignored).
- One table, `submissions`:

| Column | Type | Notes |
| --- | --- | --- |
| `id` | INTEGER | Primary key, autoincrement |
| `title` | TEXT | Project title |
| `github_url` | TEXT | Repository URL |
| `summary` | TEXT | Project summary |
| `status` | TEXT | `Pending` \| `Approved` \| `Changes Requested` (enforced by a CHECK constraint) |
| `feedback` | TEXT | Reviewer feedback, nullable |
| `created_at` | TEXT | ISO-8601 UTC timestamp |
| `updated_at` | TEXT | ISO-8601 UTC timestamp, changes on each review |

- The table is created with `CREATE TABLE IF NOT EXISTS`; restarting never deletes or alters data.
- All SQL uses parameterized (prepared) statements.
- Seed data is inserted **only when the table is completely empty**, so user data is never overwritten. To reset the demo data, stop the server and delete `database/submissions.db`.

## Testing

### Automated tests

```bash
npm test
```

Runs 28 tests (Node's built-in runner, real server on a random port, temporary database per test file — your real database is never touched). They cover: invalid GitHub URL, empty title, empty summary, *Changes Requested* without feedback, saving *Approved*, saving *Changes Requested* + feedback, restart persistence, both pages loading, invalid IDs/status/JSON/routes, SQL-injection-looking input, newest-first ordering and safe seeding.

### Manual test: both review outcomes

1. `npm start`, open the **Developer Dashboard** and submit a project (e.g. title `Manual Test A`, URL `https://github.com/octo-org/manual-a`, and any non-empty summary). A success toast appears and it shows as **Pending**.
2. Open the **Reviewer Dashboard**. The new submission is at the top.
3. **Approved outcome:** click **Approve**. The badge turns green *Approved* immediately; a toast confirms it.
4. Submit a second project, then click **Request Changes** on it.
   - Click **Request changes** with the box empty (or only spaces) → blocked with *"Feedback is required when requesting changes."*
   - Type feedback and confirm → badge turns red *Changes Requested* and the feedback appears in the **Reviewer feedback** column.
5. Try the filter chips and the search box.

### Verify database persistence after a server restart

1. With some reviewed submissions on screen, stop the server (`Ctrl+C`).
2. Start it again: `npm start`. The console will **not** print "Seeded…" (the database already has data).
3. Reload the Reviewer Dashboard (or run `curl localhost:3000/api/submissions`). All submissions, statuses and feedback are exactly as before.

### Optional browser check

`tests/e2e/browser_check.py` drives both dashboards in headless Chromium (form validation, double-click protection, approve, request changes, filters, search, error state, responsive overflow). It needs Python Playwright and a running server on an **empty** database:

```bash
pip install playwright && playwright install chromium
rm -f database/submissions.db && npm start &        # fresh database
BASE_URL=http://localhost:3000 python3 tests/e2e/browser_check.py
```

Results of the runs performed during development are recorded in [`test-log.md`](test-log.md).

## Repository & Git ignore

Published on GitHub at <https://github.com/siddhipatil13/client-deliverable-review-tracker>. `node_modules/`, SQLite database files (`database/*.db*`), `.env`, and logs are excluded via `.gitignore`.
