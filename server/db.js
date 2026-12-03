import Database from 'better-sqlite3'
import bcrypt from 'bcryptjs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { snapshotProposals, researchers, objectives, committees, milestones, compliance } from '../src/data/portfolio.js'
import legacyBaseline from '../scripts/legacy-baseline.json' with { type: 'json' }
import { replaceLegacySource } from './source-migration.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const dataDirectory = process.env.CMI_DATA_DIR || path.resolve(here, '../data')
const databasePath = process.env.CMI_DB_PATH || path.join(dataDirectory, 'cmi.db')
fs.mkdirSync(path.dirname(databasePath), { recursive: true })

export const db = new Database(databasePath)
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')
db.pragma('busy_timeout = 5000')

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    institution TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'researcher')),
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'disabled')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  CREATE TABLE IF NOT EXISTS researchers (
    id TEXT PRIMARY KEY,
    user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    institution TEXT NOT NULL,
    degree TEXT NOT NULL DEFAULT '',
    specialization TEXT NOT NULL DEFAULT '',
    citations INTEGER NOT NULL DEFAULT 0,
    h_index INTEGER NOT NULL DEFAULT 0,
    email TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS proposals (
    id TEXT PRIMARY KEY,
    owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    abstract TEXT NOT NULL DEFAULT '',
    institution TEXT NOT NULL,
    investigator TEXT NOT NULL,
    theme TEXT NOT NULL DEFAULT '',
    ethics TEXT NOT NULL DEFAULT 'In Review',
    status TEXT NOT NULL DEFAULT 'Proposed',
    objective TEXT NOT NULL,
    committee TEXT NOT NULL,
    initiative TEXT NOT NULL DEFAULT '',
    approved_budget REAL,
    obligated_budget REAL,
    disbursed_budget REAL,
    start_date TEXT NOT NULL DEFAULT '',
    target_date TEXT NOT NULL DEFAULT '',
    risk_status TEXT NOT NULL DEFAULT '',
    review_notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_proposals_owner ON proposals(owner_id);
  CREATE INDEX IF NOT EXISTS idx_proposals_status ON proposals(status);
  CREATE INDEX IF NOT EXISTS idx_proposals_objective ON proposals(objective);
  CREATE TABLE IF NOT EXISTS objectives (
    code TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    committee TEXT NOT NULL,
    planned INTEGER NOT NULL DEFAULT 0,
    benchmark REAL NOT NULL DEFAULT 0,
    focus TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS committees (
    code TEXT PRIMARY KEY,
    committee TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    planned INTEGER NOT NULL DEFAULT 0,
    benchmark REAL NOT NULL DEFAULT 0,
    high_risks INTEGER NOT NULL DEFAULT 0,
    focus TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS compliance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    proposal_id TEXT UNIQUE REFERENCES proposals(id) ON DELETE SET NULL,
    source_project_id TEXT NOT NULL DEFAULT '',
    kra TEXT NOT NULL DEFAULT '',
    iso TEXT NOT NULL DEFAULT '',
    pchrd_funded TEXT NOT NULL DEFAULT 'No' CHECK(pchrd_funded IN ('Yes', 'No')),
    lgu_policy_adopted TEXT NOT NULL DEFAULT 'No' CHECK(lgu_policy_adopted IN ('Yes', 'No')),
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS activity_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL DEFAULT '',
    detail TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_log(created_at DESC);
  CREATE TABLE IF NOT EXISTS app_migrations (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    applied_at TEXT NOT NULL
  );
`)

// Non-destructive migrations for portals created before the seven-sheet import.
const proposalColumns = db.prepare('PRAGMA table_info(proposals)').all().map(column => column.name)
if (!proposalColumns.includes('obligated_budget')) db.exec('ALTER TABLE proposals ADD COLUMN obligated_budget REAL')
if (!proposalColumns.includes('risk_status')) db.exec("ALTER TABLE proposals ADD COLUMN risk_status TEXT NOT NULL DEFAULT ''")
const complianceColumns = db.prepare('PRAGMA table_info(compliance)').all().map(column => column.name)
if (!complianceColumns.includes('source_project_id')) db.exec("ALTER TABLE compliance ADD COLUMN source_project_id TEXT NOT NULL DEFAULT ''")
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_compliance_source_project ON compliance(source_project_id) WHERE source_project_id != ''")

export const now = () => new Date().toISOString()

export function logActivity(actorId, action, entityType, entityId = '', detail = '') {
  db.prepare(`INSERT INTO activity_log (actor_id, action, entity_type, entity_id, detail, created_at)
    VALUES (?, ?, ?, ?, ?, ?)`).run(actorId ?? null, action, entityType, String(entityId), detail, now())
}

export function nextProposalId() {
  const year = new Date().getFullYear()
  // Reserve numeric suffixes used anywhere in the authoritative workbook, including
  // unlinked compliance IDs 050–100, so local records cannot create false ID variants.
  const ids = db.prepare(`SELECT id FROM proposals UNION ALL
    SELECT source_project_id AS id FROM compliance WHERE source_project_id != ''`).all().map(row => row.id)
  const maximum = ids.reduce((max, id) => Math.max(max, Number(id.match(/(\d+)$/)?.[1] || 0)), 0)
  let sequence = maximum + 1
  let id = `MSU-${year}-${String(sequence).padStart(3, '0')}`
  while (ids.includes(id)) id = `MSU-${year}-${String(++sequence).padStart(3, '0')}`
  return id
}

export function nextResearcherId() {
  const ids = db.prepare('SELECT id FROM researchers').all().map(row => row.id)
  const maximum = ids.reduce((max, id) => Math.max(max, Number(id.match(/(\d+)$/)?.[1] || 0)), 0)
  return `MSU-R-${String(maximum + 1).padStart(3, '0')}`
}

const hadExistingSourceData = db.prepare('SELECT COUNT(*) AS count FROM proposals').get().count > 0 ||
  db.prepare('SELECT COUNT(*) AS count FROM researchers').get().count > 0 ||
  db.prepare('SELECT COUNT(*) AS count FROM compliance').get().count > 0

const initialize = db.transaction(() => {
  const timestamp = now()

  if (db.prepare('SELECT COUNT(*) AS count FROM researchers').get().count === 0) {
    const insert = db.prepare(`INSERT INTO researchers
      (id, name, institution, degree, specialization, citations, h_index, email, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    for (const item of researchers) {
      insert.run(item.id, item.name, item.cmi, item.degree, item.specialization || '',
        Number(item.citations || 0), Number(item.hIndex || 0), item.email || '', timestamp, timestamp)
    }
  }

  if (db.prepare('SELECT COUNT(*) AS count FROM proposals').get().count === 0) {
    const milestoneMap = new Map(milestones.map(item => [item.projectId, item]))
    const insert = db.prepare(`INSERT INTO proposals
      (id, title, abstract, institution, investigator, theme, ethics, status, objective, committee,
       initiative, approved_budget, obligated_budget, disbursed_budget, start_date, target_date, risk_status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    for (const item of snapshotProposals) {
      const milestone = milestoneMap.get(item.id) || {}
      insert.run(item.id, item.title, item.abstract, item.cmi, item.investigator, item.theme,
        item.ethics, item.status, item.objective, item.committee, item.initiative,
        milestone.approved ?? null, milestone.obligated ?? null, milestone.disbursed ?? null,
        milestone.startDate || '', milestone.targetDate || '', milestone.risk || '', timestamp, timestamp)
    }
  }

  if (db.prepare('SELECT COUNT(*) AS count FROM objectives').get().count === 0) {
    const insert = db.prepare(`INSERT INTO objectives (code, name, committee, planned, benchmark, focus, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
    for (const item of objectives) insert.run(item.code, item.name, item.committee, item.planned, item.benchmark, item.focus, timestamp)
  }

  // Insert any missing reference rows even when an older portal already had a partial committee table.
  // INSERT OR IGNORE protects administrator edits to rows that already exist.
  const insertCommittee = db.prepare(`INSERT OR IGNORE INTO committees
    (code, committee, name, planned, benchmark, high_risks, focus, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
  for (const item of committees) {
    insertCommittee.run(item.code, item.committee, item.name, item.planned, item.benchmark, item.highRisks, item.focus, timestamp)
  }

  if (db.prepare('SELECT COUNT(*) AS count FROM compliance').get().count === 0) {
    const insert = db.prepare(`INSERT INTO compliance
      (proposal_id, source_project_id, kra, iso, pchrd_funded, lgu_policy_adopted, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    for (const item of compliance) insert.run(item.linked ? item.projectId : null, item.projectId, item.kra, item.iso, item.pchrdFunded, item.lguPolicyAdopted, timestamp)
  }

  if (db.prepare('SELECT COUNT(*) AS count FROM users').get().count === 0) {
    const insertUser = db.prepare(`INSERT INTO users
      (email, password_hash, name, institution, role, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`)
    const admin = insertUser.run('admin@minsu.edu.ph', bcrypt.hashSync('CMIadmin2026!', 12),
      'CMI System Administrator', 'Mindoro State University', 'admin', timestamp, timestamp)
    const researcher = insertUser.run('researcher@minsu.edu.ph', bcrypt.hashSync('Research2026!', 12),
      'Dr. Elena M. Villanueva', 'Romblon State University', 'researcher', timestamp, timestamp)
    db.prepare("UPDATE researchers SET user_id = ? WHERE id = 'MSU-R-002'")
      .run(researcher.lastInsertRowid)
    db.prepare("UPDATE proposals SET owner_id = ? WHERE id = 'MSU_2026_002'").run(researcher.lastInsertRowid)
    logActivity(admin.lastInsertRowid, 'Initialized system', 'system', 'seed',
      'Created the local administrator and researcher demonstration accounts.')
  }

  if (db.prepare("SELECT COUNT(*) AS count FROM activity_log WHERE action = 'Imported verified source data'").get().count === 0) {
    logActivity(null, 'Imported verified source data', 'system', 'source-snapshot',
      `Loaded ${snapshotProposals.length} proposals, ${researchers.length} researcher records, and ${objectives.length} strategic objectives.`)
  }
  if (db.prepare("SELECT COUNT(*) AS count FROM activity_log WHERE action = 'Completed seven-sheet data coverage'").get().count === 0) {
    logActivity(null, 'Completed seven-sheet data coverage', 'system', 'workbook-seven-sheets',
      `Integrated milestone finances, project risk, ${committees.length} committee benchmarks, workbook analytics, and source coverage.`)
  }
})

initialize()

const applyAuthoritativeSource = db.transaction(() => {
  const key = 'authoritative-source-2026-12-02'
  if (db.prepare('SELECT 1 FROM app_migrations WHERE key = ?').get(key)) return
  const timestamp = now()
  let result = { mode: 'fresh', proposals: snapshotProposals.length, finances: milestones.length, researchers: researchers.length, compliance: compliance.length, preserved: 0 }
  if (hadExistingSourceData) {
    result = { mode: 'upgrade', ...replaceLegacySource(db, {
      legacy: legacyBaseline,
      current: { snapshotProposals, researchers, milestones, compliance },
      timestamp, logActivity,
    }) }
  }
  db.prepare('INSERT INTO app_migrations (key, value, applied_at) VALUES (?, ?, ?)')
    .run(key, JSON.stringify(result), timestamp)
  logActivity(null, 'Replaced authoritative workbook snapshot', 'system', key,
    `${result.mode}: ${result.proposals} proposal records, ${result.finances} populated milestone records, ${result.researchers} researchers, and ${result.compliance} compliance source rows reconciled; ${result.preserved} edited legacy fields preserved.`)
})
applyAuthoritativeSource()

db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now())
