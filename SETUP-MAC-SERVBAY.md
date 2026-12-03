# MinSU CMI Portal — macOS + ServBay Setup

This project runs on **Node.js + Express**. `npm run dev` uses Google Sheets as its database; follow the no-sign-in bridge setup below. `npm run start:local` is a separate local mode. You do **not** need Laravel, PHP, MySQL, MariaDB, Apache, or a separate database installation.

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

Express serves both the website and its `/api` backend on this one port. It loads the public Google Sheet when available; otherwise it uses the bundled demonstration snapshot. Local-mode edits are held only while the server is running. Use the Google Sheets setup below with `npm run dev` when changes must persist to the workbook.

The administrator sidebar includes **Budget & milestones** for approved/obligated/disbursed amounts, BUR, dates, elapsed days, risk, and the workbook's nine-field milestone export. It also shows the populated ₱4,551,000 operational-plan benchmark, all 14 committee/objective reference rows, plan CSV export, and the live formula center. **Strategic plan** contains all nine objectives, five committee benchmark rows, and the seven-sheet coverage ledger. `WORKBOOK-COVERAGE.md` documents every source field and formula. The workbook's grouped-total and LGU-range discrepancies and the portal's raw-join reconciliation are documented in `WORKBOOK-COVERAGE.md`.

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

- In `npm run dev` mode, account and record changes are written to the configured Google Sheet.
- In `npm run start:local` mode, unsynchronized changes last only until the server stops.
- Back up the Google Sheet using Google Sheets' version history or by exporting a copy.

## Google Sheets database for `npm run dev`

The project already includes Google's `googleapis` SDK. Google does not allow an SDK to write to a spreadsheet anonymously, so the no-Google-sign-in setup uses a small Apps Script bridge that runs as you. Your Google account must have Editor access to the workbook. The bridge URL and secret stay on the Node server; do not put them in frontend code or commit `.env`.

1. Open [script.google.com](https://script.google.com) while signed in to the Google account that can edit the workbook, create a project, and replace its code with [`google-sheets-bridge.gs`](./google-sheets-bridge.gs).
2. In **Project Settings → Script properties**, add `CMI_APPS_SCRIPT_SECRET` with a newly generated random value. For example, run `openssl rand -hex 32` in Terminal and keep the value private.
3. Click **Deploy → New deployment**, choose **Web app**, set **Execute as** to **Me**, and set access to **Anyone** if Google Workspace policy allows it. Deploy and authorize the requested spreadsheet access. Copy the deployment URL ending in `/exec`.
4. Create `.env` in the project root (it is ignored by Git) with the deployment URL and the exact same secret:

   ```dotenv
   CMI_SHEET_ID=1d2mVic7DJCnKqMYugRhUHk1h0EW4FxiSUMz1rM2C-aI
   CMI_APPS_SCRIPT_URL=https://script.google.com/macros/s/DEPLOYMENT_ID/exec
   CMI_APPS_SCRIPT_SECRET=the-same-private-random-value
   PORT=3000
   ```

5. Run `npm run dev` and open `http://localhost:3000`. If the workbook cannot be read or write access is not configured, startup stops with an error instead of loading local data. Confirm the login screen reports **Apps Script bridge active**.

Apps Script's **Anyone** deployment makes its URL reachable publicly, but writes are rejected unless the request includes the secret. Keep the secret private and rotate it in both Apps Script properties and `.env` if exposed. If your organization disallows anonymous web apps, configure a Google Service Account instead and share the workbook with its service-account email; the portal still will not need Google sign-in.

`npm run start:local` remains separate and can use local fallback data. It does not use the Sheets-required behavior enabled by `npm run dev`.

## Troubleshooting

### `node: command not found` or the wrong Node version

Use a **ServBay Terminal**, confirm Node.js 22 is installed and enabled under ServBay **Packages**, then run `node -v` again. The included `.servbay.config` applies when ServBay detects the project directory.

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
