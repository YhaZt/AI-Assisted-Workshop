# MinSU CMI Research Portal

A full-stack research management system for MinSU CMI and its MIMAROPA consortium institutions. The product now consists of a **public landing website**, **researcher registration and login**, a **researcher submission workspace**, and a **complete administrator dashboard**. The previous spreadsheet-style interface is not part of the application.

**Using macOS with ServBay?** See [SETUP-MAC-SERVBAY.md](SETUP-MAC-SERVBAY.md) for the local installation, startup, reverse-proxy, backup, and troubleshooting guide.

## Product experiences

### Public website

- Responsive editorial landing page with live aggregate counts from the database
- Searchable public research portfolio with objective and institution filters
- Public research-detail dialogs and MHRDC strategic-alignment summary
- Researcher registration and secure portal sign-in
- No public exposure of account data, password hashes, private review notes, or researcher contact directories

### Researcher workspace

- Self-service researcher registration; public users cannot assign themselves an admin role
- Persistent, HTTP-only cookie sessions
- Personal overview and proposal counts
- Create and save proposal drafts, then submit them for review
- Edit drafts and proposed submissions; implementation-stage records become admin-managed
- View strategic committee assignment, review notes, budgets, and implementation status
- Export personal proposal records as CSV
- Maintain degree and specialization in the linked researcher profile
- Change password with current-password verification; previous sessions are revoked
- Server-enforced ownership checks prevent access to another researcher’s proposals

### Administrator dashboard

- Portfolio KPIs, status distribution, strategic alignment, recent proposals, and audit activity
- Complete workbook KPI ledger and live committee approved/disbursed/BUR/risk analytics
- Proposal creation, filtering, detail review, status changes, budgets, timelines, risk, and review notes
- Dedicated Budget & milestones workspace with approved, obligated, disbursed, BUR, dates, elapsed days, risk, grouped totals, and nine-field CSV export
- Populated ₱4,551,000 operational-plan benchmark with five-committee and nine-objective views, plan CSV export, and a 14-rule live workbook formula center
- Researcher-directory creation and editing, including research metrics and account links
- Compliance monitoring with 100 paginated source records, exact unlinked source IDs, proposal linking, KRA, ISO, PCHRD, and separately labeled workbook-range/full-table LGU counts
- Nine-objective operational plan plus five independently editable committee benchmark rows
- Live objective/committee financial analytics and a seven-sheet source-coverage ledger
- Objective editing that preserves existing proposal links and committee assignments
- User creation, role assignment, account disabling, and password resets
- Server-generated activity log for sign-ins, registrations, submissions, reviews, and administrative changes
- CSV export for proposals, researchers, compliance, and audit records
- Safeguards against disabling or demoting the current/last active administrator

## Technology

- **Frontend:** Vue 3, Vue Router, Vite, Lucide icons, and locally bundled Manrope, Instrument Serif, and IBM Plex Mono fonts
- **Backend:** Node.js and Express
- **Database:** SQLite through `better-sqlite3`, with foreign keys, indexes, transactions, and WAL mode
- **Authentication:** bcrypt password hashes, random 256-bit session tokens, SHA-256 token hashes in the database, and HTTP-only SameSite cookies
- **Testing:** isolated API integration tests and Playwright browser journeys using temporary databases

No spreadsheet credentials, runtime CDN, external API, or public Google Sheets connection is required.

## Run the development system

Install dependencies:

```bash
npm install
```

Start the API/database server in one terminal:

```bash
npm run server
```

The API listens on `0.0.0.0:5174`. Start Vite in another terminal:

```bash
npm run dev
```

The website listens on `0.0.0.0:5173`; Vite proxies relative `/api` requests to the backend. The browser never needs to call a localhost backend URL directly.

Open:

- `#/` — public landing page and research explorer
- `#/login` — account sign-in
- `#/register` — researcher registration
- `#/portal/overview` — protected role-aware dashboard

### Local demonstration accounts

| Role | Email | Password |
|---|---|---|
| Administrator | `admin@minsu.edu.ph` | `CMIadmin2026!` |
| Researcher | `researcher@minsu.edu.ph` | `Research2026!` |

These are local demonstration credentials. **Change them before deploying the system to a shared or public environment.** New public registrations always receive the researcher role.

## Database and seed data

The default persistent database is `data/cmi.db`. On first startup, the server seeds:

- 49 verified proposals and all 49 populated milestone/financial/risk records
- **₱35,120,000 approved, ₱23,904,500 obligated, ₱18,015,000 disbursed, 51.3% overall BUR, and 14 High/Delayed projects**
- 49 researcher profiles
- 100 compliance records: 49 linked to the masterlist and 51 intentionally unlinked source IDs (`MSU_2026_050`–`MSU_2026_100`)
- 9 strategic objectives and 5 committee benchmark records
- One local admin and one local researcher demonstration account

The authoritative source is **Copy of MinSU CMI_GoogleSheetsMaster**, workbook `1UHvLucJ9uplIM2PdN2Bn1r8UKnowVOrbyaQx6gSA0OE`, snapshotted on 02 Dec 2026. Exact formatted-value CSVs, the XLSX export, underlying formula evidence, and a JSON snapshot are retained in `source-workbook/` and `src/data/source-snapshot.json`.

Initialization runs only when each corresponding table is empty. A one-time `authoritative-source-2026-12-02` migration replaces untouched legacy seed data on existing installations. It preserves custom metadata, custom financial values, user-created records, and committee edits; only financial rows that exactly match the old blank baseline are populated automatically. Subsequent accounts, submissions, profile edits, and admin changes persist in SQLite. New proposal IDs begin at `101` so they cannot collide with source compliance IDs through `100`.

Configuration environment variables:

- `PORT` — API port, default `5174`
- `CMI_DB_PATH` — alternate SQLite file path
- `CMI_DATA_DIR` — alternate default data directory
- `COOKIE_SECURE=true` — require HTTPS for the session cookie in production
- `CMI_EMBEDDED_PREVIEW=true` — use a Secure, `SameSite=None`, partitioned (CHIPS) session cookie for a cross-site HTTPS preview frame; also enables `Secure`
- `CMI_API_TARGET` — Vite development/preview proxy target, default `http://127.0.0.1:5174`

The original Google Sheets workbook is used only as a verified source snapshot. The portal does **not** claim live synchronization and performs no writes to Google Sheets. See [WORKBOOK-COVERAGE.md](WORKBOOK-COVERAGE.md) for the exact seven-sheet mapping, formulas, source anomalies, and the distinction between project actuals and operational-plan benchmarks.

## Production build and single-server deployment

Build the Vue application:

```bash
npm run build
```

Then serve the production frontend and API from Express on the same port:

```bash
PORT=5173 COOKIE_SECURE=true npm start
```

`COOKIE_SECURE=true` should only be enabled when the deployment is actually served over HTTPS. Stop the Vite development server before starting Express on the same port. Keep `data/cmi.db` on persistent storage and back it up together with any deployment migration process.

For an internet-facing deployment, also configure the platform’s HTTPS proxy, persistent volume, secrets/credential rotation, database backups, and appropriate process monitoring.

### Resume the workspace preview

After a workspace restart, restore the exact locked dependencies, rebuild the frontend, and start the same-origin Express preview with one command:

```bash
npm run resume
```

This listens on port `5173` with `COOKIE_SECURE=true` and `CMI_EMBEDDED_PREVIEW=true`. No separate Vite or API process is required for the production preview. Stop an existing process on that port before running the command again. For HTTP-only local use, run `npm run serve` without those preview variables.

Sessions are stored in SQLite rather than browser-only storage. The embedded preview uses CHIPS (`Secure; SameSite=None; Partitioned`) so modern browsers can retain the HTTP-only session when third-party cookies are restricted. Ordinary top-level deployments retain `SameSite=Lax`. A non-login HTTP 401 clears stale account state and returns the user to sign-in with the intended portal destination preserved.

### Interface system

The **Regional Research Atlas** interface uses locally bundled Manrope, Instrument Serif, and IBM Plex Mono fonts, editorial record headings, structured status ledgers, and a restrained forest/paper/terracotta palette. Its design overrides are maintained in `src/atlas.css`; all core workflows remain in the Vue views and Express API.

## Verification

Install Playwright Chromium once if needed:

```bash
npx playwright install chromium
```

Run all isolated tests:

```bash
npm test
```

Or run them separately:

```bash
npm run test:source
npm run test:api
npm run test:migration
npm run test:session
npm run test:system
npm run test:framed
npm run build
npm audit --omit=dev
```

The source-parity suite checks all seven sheets row by row: 49×11 proposal fields, 49 milestone inputs and BURs, 49 researcher profiles, all 100 compliance rows and link decisions, all 14 operational-plan references, all 49 dashboard joins, headline KPIs, both LGU ranges, and every raw committee/objective group. It also verifies that grouped portal actuals reconcile to ₱35,120,000 / ₱18,015,000 rather than the workbook’s inconsistent grouped cells.

The API suite verifies registration and password rules, role restrictions, researcher ownership, drafts/submissions, admin review, financial fields, compliance uniqueness, directory CRUD, strategic-link preservation, password changes, account disabling, audit activity, and logout/session revocation.

The browser suite verifies the public explorer, researcher registration and route protection, draft/submission workflows, admin review and CSV export, researcher and compliance creation, strategic-plan editing, user administration, audit views, and mobile navigation. Each suite starts isolated test servers with a temporary database and removes it afterward; portal seed data is not contaminated by QA records.

The session suite starts and stops its own temporary API to verify that an HTTP-only session still authorizes the dashboard after a complete backend process restart.

The framed-session suite reproduces Arena’s cross-site preview environment with Chromium’s third-party cookie restrictions enabled. It verifies login, dashboard access, full-frame reload, protected admin navigation, cookie partitioning, and sign-out against an isolated production server and temporary database. Running it automatically builds the frontend first.

To smoke-test an already running embedded production preview on port `5173`:

```bash
npm run test:production
```

This verifies same-origin login, dashboard reload, 49 researcher profiles, exact populated budget actuals, all 14 formula rules, source reconciliation, 100 compliance records and source IDs, revoked-session recovery with destination preservation, and a fresh sign-in afterward. It uses the demo administrator and writes normal sign-in/sign-out audit entries to the running portal database.

## Data integrity and security notes

- All 49 source projects have reported financial/timeline/risk inputs; eight explicit zero disbursements remain reported zeroes rather than missing values. Operational-plan benchmarks are never presented as project spending.
- The source committee Total row (₱44,650,000 / ₱34,195,000) and objective-row sums (₱35,710,000 / ₱14,864,000) conflict with direct milestone sums. Portal groups use raw joins and the UI discloses the discrepancy.
- The source LGU KPI reads only `E2:E50`, yielding 10; all 100 compliance rows yield 24. Both are labeled separately.
- Compliance source IDs `050`–`100` remain unlinked because no corresponding masterlist rows exist; ownership is never guessed.
- All proposal, user, objective, profile, and compliance writes use parameterized SQL.
- Role and ownership authorization is enforced by the API, not only hidden in the interface.
- Passwords are never returned by account APIs or written to activity details.
- Disabling an account or resetting its password revokes its sessions.
- Cross-site request risk is reduced with HTTP-only SameSite cookies, JSON-only writes, same-origin API proxying, and no permissive CORS configuration.
# AI-Assisted-Workshop
