// Rebuilds the local, read-only workbook snapshot adapter from the audited JSON export.
// The JSON and source-workbook/*.csv files remain the exact formatted-value evidence.
import fs from 'node:fs'

const source = JSON.parse(fs.readFileSync(new URL('../src/data/source-snapshot.json', import.meta.url), 'utf8'))
const output = `// Generated from the authoritative Google Sheets value snapshot by scripts/build-portfolio-data.mjs.
// Do not hand-edit records here; update the audited source snapshot and rebuild instead.
import sourceSnapshot from './source-snapshot.json' with { type: 'json' }

export const SOURCE_URL = 'https://docs.google.com/spreadsheets/d/${source.id}/edit?gid=2002#gid=2002'
export const SNAPSHOT_DATE = '02 Dec 2026'
export { sourceSnapshot }

const rows = name => sourceSnapshot.sheets[name].slice(1).filter(row => row.some(cell => String(cell).trim() !== ''))
const money = value => value === '' || value == null ? null : Number(String(value).replace(/[^0-9.-]/g, ''))
const percent = value => value === '' || value == null ? null : Number(String(value).replace('%', '')) / 100

export const proposalFields = ['id', 'title', 'abstract', 'cmi', 'investigator', 'theme', 'ethics', 'status', 'objective', 'committee', 'initiative']
export const snapshotProposals = rows('tbl_Proposals_Masterlist').map(row =>
  Object.fromEntries(proposalFields.map((key, index) => [key, row[index] || ''])))

export const researchers = rows('tbl_Researchers_Directory').map(row => ({
  id: row[0], name: row[1], cmi: row[2], degree: row[3], specialization: row[4],
  citations: row[5], hIndex: row[6], email: row[7],
}))

export const milestones = rows('tbl_Milestones_Budget').map(row => ({
  projectId: row[0], approved: money(row[1]), obligated: money(row[2]), disbursed: money(row[3]),
  rate: percent(row[4]), startDate: row[5], targetDate: row[6],
  daysElapsed: Number(String(row[7]).replace(/,/g, '')) || 0, risk: row[8],
}))

const committeeNames = {
  RUC: 'Research Utilization Committee', CBC: 'Capacity Building Committee',
  REC: 'Research Ethics Committee', 'RDMC-TRB': 'Research & Development Committee',
  'Management Committee': 'Management Committee',
}
const planRows = rows('ref_MHRDC_Operational_Plan')
export const objectives = planRows.filter(row => /^SO\\d+$/.test(row[0])).map(row => ({
  code: row[0], name: row[1].replace(/^SO\\d+: /, ''), committee: row[2],
  planned: Number(row[3]), benchmark: money(row[4]), focus: row[5],
}))
export const committees = planRows.filter(row => /^CMT-/.test(row[0])).map(row => ({
  code: row[0], committee: row[2], name: committeeNames[row[2]] || row[1].replace(/^Committee Benchmark: /, ''),
  planned: Number(row[3]), benchmark: money(row[4]),
  highRisks: Number(row[5].match(/(\\d+) High Risks?/)?.[1] || 0), focus: row[5],
}))

const proposalIds = new Set(snapshotProposals.map(item => item.id))
export const compliance = rows('tbl_Compliance_SUC_ISO').map(row => ({
  projectId: row[0], linked: proposalIds.has(row[0]), kra: row[1], iso: row[2],
  pchrdFunded: row[3], lguPolicyAdopted: row[4],
}))
`
fs.writeFileSync(new URL('../src/data/portfolio.js', import.meta.url), output)
console.log(`Generated ${output.length.toLocaleString()} bytes from ${source.title}`)
