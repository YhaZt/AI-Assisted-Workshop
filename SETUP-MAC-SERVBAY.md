# MinSU CMI Portal — macOS + ServBay Setup

This project runs on **Node.js + Express + SQLite**. You do **not** need Laravel, PHP, MySQL, MariaDB, Apache, or a separate database installation.

## 1. Install Node.js in ServBay

1. Open **ServBay**.
2. Go to **Packages**.
3. Install and enable **Node.js 22**.
4. Open a **ServBay Terminal** so the ServBay Node.js environment is available.

The included `.servbay.config` selects Node.js 22 for this project.

Check the terminal:

```bash
node -v
npm -v
```

`node -v` should show a `v22.x` version.

## 2. Extract the project

Extract the downloaded ZIP into ServBay's web directory. The recommended final path is:

```text
/Applications/ServBay/www/minsu-cmi-portal
```

The folder must directly contain `package.json`, `server`, `src`, and the other project files.

Open the project in the ServBay Terminal:

```bash
cd /Applications/ServBay/www/minsu-cmi-portal
```

If you extracted it somewhere else, use that folder instead.

## 3. Install and build

Run:

```bash
npm run setup:local
```

This installs the exact locked dependencies and builds the Vue frontend. The first installation can take a few minutes. An internet connection is needed for this installation step.

Do not copy `node_modules` from another computer. The ZIP intentionally excludes it because native dependencies must match your Mac and Node.js version.

## 4. Start the portal

Run:

```bash
npm run start:local
```

Leave this terminal open. Then visit:

```text
http://localhost:5173
```

Express serves both the website and its `/api` backend on this one port. On the first startup, the app creates `data/cmi.db` and loads the authoritative populated snapshot automatically: 49 proposals and milestone records (₱35,120,000 approved / ₱18,015,000 disbursed), 49 researchers, 100 compliance rows, nine objectives, and five committee benchmarks. There is no database import command.

The administrator sidebar includes **Budget & milestones** for approved/obligated/disbursed amounts, BUR, dates, elapsed days, risk, and the workbook's nine-field milestone export. It also shows the populated ₱4,551,000 operational-plan benchmark, all 14 committee/objective reference rows, plan CSV export, and the live formula center. **Strategic plan** contains all nine objectives, five committee benchmark rows, and the seven-sheet coverage ledger. `WORKBOOK-COVERAGE.md` documents every source field and formula. Existing databases receive a one-time authoritative-source upgrade on startup: untouched legacy blank-financial rows are populated, while custom metadata, custom finances, user-created records, and committee edits are preserved. Later spreadsheet edits are not synchronized automatically. See `WORKBOOK-COVERAGE.md` for the workbook’s grouped-total and LGU-range discrepancies and the portal’s raw-join reconciliation.

### Demonstration accounts

| Role | Email | Password |
|---|---|---|
| Administrator | `admin@minsu.edu.ph` | `CMIadmin2026!` |
| Researcher | `researcher@minsu.edu.ph` | `Research2026!` |

Change these passwords before using the portal with other people.

## Optional: use a ServBay local domain

Use this only if you want a address such as `http://minsu-cmi.servbay.demo` instead of `localhost:5173`.

1. Keep `npm run start:local` running.
2. In ServBay, open **Sites** and add a website.
3. Use these settings:
   - **Name:** `MinSU CMI Portal`
   - **Domain:** `minsu-cmi.servbay.demo`
   - **Site Type:** **Reverse Proxy**
   - **IP / Proxy Address:** `127.0.0.1`
   - **Port:** `5173`
4. Save and open `http://minsu-cmi.servbay.demo`.

Do not point a static website at `dist` while bypassing Express: the application needs the Express API for login and records.

For ordinary local use, do **not** enable `COOKIE_SECURE` or `CMI_EMBEDDED_PREVIEW`. Those settings are for HTTPS deployment and Arena's embedded preview, not a normal ServBay site.

## Data persistence and backups

- Data is stored in `data/cmi.db` inside the project.
- Accounts and record changes survive server and Mac restarts.
- To reset everything to the original demonstration seed, stop the server, remove `data/cmi.db` and any `data/cmi.db-wal` or `data/cmi.db-shm` files, then start again. **This permanently removes local changes.**
- For a backup, stop the server and copy `data/cmi.db` somewhere safe. Keep the project folder writable.
- The portal does not automatically synchronize later Excel or Google Sheets edits.

## Optional development mode

Use the single-server mode above for normal use. If you are editing the Vue source and want hot reload, open two ServBay terminals in the project folder.

Terminal 1 — Express API:

```bash
npm run server
```

Terminal 2 — Vite frontend:

```bash
npm run dev -- --port 5173
```

Open `http://localhost:5173`. Vite proxies `/api` requests to Express on port `5174`.

After source changes, return to single-server mode with:

```bash
npm run build
npm run start:local
```

## Troubleshooting

### `node: command not found` or the wrong Node version

Use a **ServBay Terminal**, confirm Node.js 22 is installed and enabled under ServBay **Packages**, then run `node -v` again. The included `.servbay.config` applies when ServBay detects the project directory.

### `better-sqlite3`, `node-gyp`, or compilation errors

Install Apple's command-line build tools, then reinstall the dependencies:

```bash
xcode-select --install
```

After that installation finishes:

```bash
rm -rf node_modules
npm run setup:local
```

This is usually unnecessary when a prebuilt Mac binary is available.

### `EADDRINUSE` or port 5173 is already used

Find the process using the port:

```bash
lsof -nP -iTCP:5173 -sTCP:LISTEN
```

Stop that process, or run the portal on another port:

```bash
PORT=5174 npm start
```

Then open `http://localhost:5174`. If you use a ServBay reverse proxy, update its port to match.

### Login works locally but the dashboard asks for sign-in again

For a normal ServBay site, start with the plain local command:

```bash
npm run start:local
```

Do not use `npm run resume` or `npm run preview:system`; those commands intentionally enable cookies for Arena's HTTPS iframe preview.

### Do not open `index.html` directly

Double-clicking the HTML file bypasses Express and will not provide authentication or database access. Always start Node and open the local HTTP address.

## Official ServBay references

- [Using Node.js in ServBay](https://support.servbay.com/nodejs/using-nodejs)
- [Project-specific Node.js versions with `.servbay.config`](https://support.servbay.com/nodejs/set-different-nodejs-for-each-project)
- [Adding a ServBay website](https://support.servbay.com/basic-usage/websites/adding-first-website)
