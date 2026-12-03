import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import Database from 'better-sqlite3'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import legacy from '../scripts/legacy-baseline.json' with { type: 'json' }

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cmi-migration-'))
const databasePath = path.join(directory, 'upgrade.db')
const root = path.resolve(import.meta.dirname, '..')
const initialize = () => execFileSync(process.execPath, ['--input-type=module', '--eval', "import { db } from './server/db.js'; db.close()"], {
  cwd: root, env: { ...process.env, CMI_DB_PATH: databasePath }, stdio: 'pipe',
})
const timestamp = '2026-12-02T00:00:00.000Z'

try {
  initialize()
  let db = new Database(databasePath)
  assert.equal(db.prepare('SELECT COUNT(*) count FROM proposals').get().count, 49)
  assert.equal(db.prepare('SELECT COUNT(*) count FROM researchers').get().count, 49)
  assert.equal(db.prepare('SELECT COUNT(*) count FROM objectives').get().count, 9)
  assert.equal(db.prepare('SELECT COUNT(*) count FROM committees').get().count, 5)
  assert.equal(db.prepare('SELECT COUNT(*) count FROM compliance').get().count, 100)
  assert.equal(db.prepare('SELECT COUNT(*) count FROM compliance WHERE proposal_id IS NULL').get().count, 51)
  const totals = db.prepare(`SELECT SUM(approved_budget) approved, SUM(obligated_budget) obligated,
    SUM(disbursed_budget) disbursed, SUM(CASE WHEN risk_status LIKE '%Delayed%' OR risk_status LIKE '%High%' THEN 1 ELSE 0 END) risks,
    SUM(CASE WHEN approved_budget IS NULL OR obligated_budget IS NULL OR disbursed_budget IS NULL THEN 1 ELSE 0 END) missing,
    SUM(CASE WHEN disbursed_budget = 0 THEN 1 ELSE 0 END) reported_zeroes FROM proposals`).get()
  assert.deepEqual(totals, { approved: 35120000, obligated: 23904500, disbursed: 18015000, risks: 14, missing: 0, reported_zeroes: 8 })
  const first = db.prepare("SELECT * FROM proposals WHERE id='MSU-2026-001'").get()
  assert.equal(first.approved_budget, 450000)
  assert.equal(first.obligated_budget, 450000)
  assert.equal(first.disbursed_budget, 440000)
  assert.equal(first.start_date, '2024-02-01')
  assert.equal(first.target_date, '2025-01-31')
  assert.equal(first.risk_status, 'On Track')
  assert.equal(db.prepare("SELECT source_project_id FROM compliance WHERE id=101 OR source_project_id='MSU_2026_100'").get().source_project_id, 'MSU_2026_100')
  assert.equal(db.prepare("SELECT COUNT(*) count FROM compliance WHERE id <= 49 AND lgu_policy_adopted='Yes'").get().count, 10)
  assert.equal(db.prepare("SELECT COUNT(*) count FROM compliance WHERE lgu_policy_adopted='Yes'").get().count, 24)
  console.log('✓ Fresh initialization contains 49 populated projects, 49 researchers, 100 compliance rows, and exact source totals/ranges')

  // Recreate the actual superseded baseline inside the current schema, then add
  // user edits and records that the authoritative upgrade must not overwrite.
  db.exec('DELETE FROM compliance; DELETE FROM proposals; DELETE FROM researchers;')
  const insertProposal = db.prepare(`INSERT INTO proposals
    (id,title,abstract,institution,investigator,theme,ethics,status,objective,committee,initiative,
     approved_budget,obligated_budget,disbursed_budget,start_date,target_date,risk_status,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,NULL,NULL,NULL,'','','',?,?)`)
  for (const item of legacy.snapshotProposals) insertProposal.run(item.id,item.title,item.abstract,item.cmi,item.investigator,
    item.theme,item.ethics,item.status,item.objective,item.committee,item.initiative,timestamp,timestamp)
  const insertResearcher = db.prepare(`INSERT INTO researchers
    (id,name,institution,degree,specialization,citations,h_index,email,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`)
  for (const item of legacy.researchers) insertResearcher.run(item.id,item.name,item.cmi,item.degree,item.specialization,
    Number(item.citations||0),Number(item.hIndex||0),item.email,timestamp,timestamp)
  const old = legacy.compliance[0]
  db.prepare("INSERT INTO compliance (proposal_id,source_project_id,kra,iso,pchrd_funded,lgu_policy_adopted,updated_at) VALUES (NULL,'',?,?,?,?,?)")
    .run(old.kra,old.iso,old.pchrdFunded,old.lguPolicyAdopted,timestamp)

  db.prepare("UPDATE proposals SET title='User-edited legacy title', approved_budget=12345, disbursed_budget=2345 WHERE id='MSU_2026_003'").run()
  db.prepare("UPDATE proposals SET title='User-edited metadata only' WHERE id='MSU_2026_004'").run()
  db.prepare("UPDATE researchers SET specialization='User-preserved specialization' WHERE id='MSU-R-002'").run()
  insertProposal.run('MSU-2026-900','User-created proposal survives source replacement','A user-created record with sufficient abstract detail for migration verification.',
    'Mindoro State University','Local User','Health promotion','In Review','Proposed','SO1: Research Translation & Utilization','RUC','Local initiative',timestamp,timestamp)
  insertResearcher.run('MSU-R-900','Local Researcher','Mindoro State University','Ph.D.','Local specialization',1,1,'local@example.edu',timestamp,timestamp)
  db.prepare("INSERT INTO compliance (proposal_id,source_project_id,kra,iso,pchrd_funded,lgu_policy_adopted,updated_at) VALUES ('MSU_2026_005','','User KRA','User ISO','No','No',?)").run(timestamp)
  db.prepare("UPDATE committees SET benchmark=999999 WHERE code='CMT-RUC'").run()
  db.prepare("DELETE FROM committees WHERE code <> 'CMT-RUC'").run()
  db.prepare("DELETE FROM app_migrations WHERE key='authoritative-source-2026-12-02'").run()
  db.exec('ALTER TABLE proposals DROP COLUMN obligated_budget; ALTER TABLE proposals DROP COLUMN risk_status;')
  db.close()

  initialize()
  db = new Database(databasePath)
  const custom = db.prepare("SELECT title,approved_budget,disbursed_budget,obligated_budget,risk_status FROM proposals WHERE id='MSU_2026_003'").get()
  assert.deepEqual(custom, { title:'User-edited legacy title',approved_budget:12345,disbursed_budget:2345,obligated_budget:null,risk_status:'' })
  const metadataOnly = db.prepare("SELECT title,approved_budget,obligated_budget,disbursed_budget,start_date,risk_status FROM proposals WHERE id='MSU_2026_004'").get()
  assert.deepEqual(metadataOnly,{title:'User-edited metadata only',approved_budget:650000,obligated_budget:650000,disbursed_budget:630000,start_date:'2024-03-15',risk_status:'On Track'})
  assert.equal(db.prepare("SELECT specialization FROM researchers WHERE id='MSU-R-002'").get().specialization,'User-preserved specialization')
  assert.equal(db.prepare("SELECT COUNT(*) count FROM proposals WHERE id='MSU-2026-900'").get().count,1)
  assert.equal(db.prepare("SELECT COUNT(*) count FROM researchers WHERE id='MSU-R-900'").get().count,1)
  assert.equal(db.prepare("SELECT COUNT(*) count FROM proposals").get().count,50)
  assert.equal(db.prepare("SELECT COUNT(*) count FROM researchers").get().count,50)
  assert.equal(db.prepare("SELECT COUNT(*) count FROM compliance").get().count,101)
  assert.equal(db.prepare("SELECT kra FROM compliance WHERE proposal_id='MSU_2026_005' AND source_project_id=''").get().kra,'User KRA')
  assert.equal(db.prepare("SELECT proposal_id FROM compliance WHERE source_project_id='MSU_2026_005'").get().proposal_id,null)
  assert.equal(db.prepare("SELECT benchmark FROM committees WHERE code='CMT-RUC'").get().benchmark,999999)
  assert.equal(db.prepare("SELECT benchmark FROM committees WHERE code='CMT-CBC'").get().benchmark,931000)
  assert.equal(db.prepare('SELECT COUNT(*) count FROM committees').get().count,5)
  const migration = JSON.parse(db.prepare("SELECT value FROM app_migrations WHERE key='authoritative-source-2026-12-02'").get().value)
  assert.equal(migration.mode,'upgrade')
  assert.equal(migration.finances,48) // 49 legacy rows minus the custom financial record
  db.close()
  console.log('✓ Upgrade fills 48 untouched financial rows and preserves custom finances, metadata, users, compliance, and committee edits')

  initialize()
  db = new Database(databasePath,{readonly:true})
  assert.equal(db.prepare('SELECT COUNT(*) count FROM proposals').get().count,50)
  assert.equal(db.prepare('SELECT COUNT(*) count FROM compliance').get().count,101)
  assert.equal(db.prepare("SELECT approved_budget FROM proposals WHERE id='MSU_2026_003'").get().approved_budget,12345)
  db.close()
  console.log('✓ Source migration is one-time and restart-idempotent')
  console.log('\nFresh-install, authoritative-source, preservation, and legacy-schema migration checks passed.\n')
} finally {
  fs.rmSync(directory,{recursive:true,force:true})
}
