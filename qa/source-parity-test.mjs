import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import source from '../src/data/source-snapshot.json' with { type: 'json' }
import { snapshotProposals, milestones, researchers, compliance, objectives, committees } from '../src/data/portfolio.js'
import { workbookReconciliation, workbookFormulas } from '../src/data/workbook.js'

const directory = fs.mkdtempSync(path.join(os.tmpdir(),'cmi-source-parity-'))
process.env.CMI_DB_PATH = path.join(directory,'source.db')
const { db } = await import('../server/db.js')
const money = value => Number(String(value).replace(/[^0-9.-]/g,''))
const rate = value => String(value).endsWith('%') ? Number(String(value).replace('%',''))/100 : Number(value)
const closeRate = (actual,expected) => assert.ok(Math.abs(actual-expected)<0.00051,`${actual} != ${expected}`)

try {
  const proposalColumns = ['title','abstract','institution','investigator','theme','ethics','status','objective','committee','initiative']
  const proposalKeys = ['title','abstract','cmi','investigator','theme','ethics','status','objective','committee','initiative']
  for (const item of snapshotProposals) {
    const row = db.prepare('SELECT * FROM proposals WHERE id=?').get(item.id)
    assert.ok(row,`Missing ${item.id}`)
    proposalColumns.forEach((column,index) => assert.equal(row[column],item[proposalKeys[index]],`${item.id} ${column}`))
  }
  console.log('✓ All 49 × 11 proposal-masterlist fields match the replacement source')

  for (const item of milestones) {
    const row = db.prepare('SELECT * FROM proposals WHERE id=?').get(item.projectId)
    assert.ok(row,`Missing milestone ${item.projectId}`)
    assert.equal(row.approved_budget,item.approved)
    assert.equal(row.obligated_budget,item.obligated)
    assert.equal(row.disbursed_budget,item.disbursed)
    assert.equal(row.start_date,item.startDate)
    assert.equal(row.target_date,item.targetDate)
    assert.equal(row.risk_status,item.risk)
    closeRate(row.approved_budget ? row.disbursed_budget/row.approved_budget : 0,item.rate)
  }
  console.log('✓ All 49 milestone inputs and rounded BUR formulas match; zeroes and dates remain populated')

  for (const item of researchers) {
    const row = db.prepare('SELECT * FROM researchers WHERE id=?').get(item.id)
    assert.ok(row,`Missing researcher ${item.id}`)
    assert.deepEqual([row.name,row.institution,row.degree,row.specialization,row.citations,row.h_index,row.email],
      [item.name,item.cmi,item.degree,item.specialization,Number(item.citations||0),Number(item.hIndex||0),item.email])
  }
  console.log('✓ All 49 × 8 researcher-directory fields match')

  const complianceRows = db.prepare('SELECT * FROM compliance ORDER BY id').all()
  assert.equal(complianceRows.length,100)
  complianceRows.forEach((row,index) => {
    const item = compliance[index]
    assert.equal(row.source_project_id,item.projectId)
    assert.equal(row.proposal_id,item.linked ? item.projectId : null)
    assert.deepEqual([row.kra,row.iso,row.pchrd_funded,row.lgu_policy_adopted],[item.kra,item.iso,item.pchrdFunded,item.lguPolicyAdopted])
  })
  console.log('✓ All 100 compliance rows, exact source IDs, and 49/51 link decisions match')

  for (const item of objectives) {
    const row = db.prepare('SELECT * FROM objectives WHERE code=?').get(item.code)
    assert.deepEqual([row.name,row.committee,row.planned,row.benchmark,row.focus],[item.name,item.committee,item.planned,item.benchmark,item.focus])
  }
  for (const item of committees) {
    const row = db.prepare('SELECT * FROM committees WHERE code=?').get(item.code)
    assert.deepEqual([row.committee,row.planned,row.benchmark,row.high_risks,row.focus],[item.committee,item.planned,item.benchmark,item.highRisks,item.focus])
  }
  console.log('✓ Nine objective and five committee operational-plan rows match')

  const proposalMap = new Map(snapshotProposals.map(item=>[item.id,item]))
  const milestoneMap = new Map(milestones.map(item=>[item.projectId,item]))
  const complianceMap = new Map(compliance.map(item=>[item.projectId,item]))
  const dashboardRows = source.sheets.MHRDC_Alignment_Dashboard.slice(1)
  assert.equal(dashboardRows.length,49)
  for (const row of dashboardRows) {
    const [id,title,cmi,investigator,ethics,status,objective,committee,initiative] = row.slice(1,10)
    const p = proposalMap.get(id), m = milestoneMap.get(id), c = complianceMap.get(id)
    assert.deepEqual([title,cmi,investigator,ethics,status,objective,committee,initiative],
      [p.title,p.cmi,p.investigator,p.ethics,p.status,p.objective,p.committee,p.initiative])
    assert.equal(money(row[10]),m.approved)
    assert.equal(money(row[11]),m.disbursed)
    closeRate(rate(row[12]),m.rate)
    assert.equal(row[13],m.risk)
    assert.equal(row[14],c.lguPolicyAdopted)
  }
  console.log('✓ All 49 dashboard explorer joins match their proposal, milestone, and first-range LGU sources')

  const headline = db.prepare(`SELECT COUNT(*) total,
    SUM(CASE WHEN id!='' AND objective!='' THEN 1 ELSE 0 END) linked,
    SUM(approved_budget) approved,SUM(obligated_budget) obligated,SUM(disbursed_budget) disbursed,
    SUM(CASE WHEN risk_status LIKE '%High%' OR risk_status LIKE '%Delayed%' THEN 1 ELSE 0 END) risks,
    SUM(CASE WHEN ethics='Cleared' THEN 1 ELSE 0 END) ethics FROM proposals`).get()
  assert.deepEqual([headline.linked,headline.approved,headline.obligated,headline.disbursed,headline.risks,headline.ethics],
    [49,35120000,23904500,18015000,14,40])
  closeRate(headline.disbursed/headline.approved,workbookReconciliation.sourceHeadline.bur)
  assert.equal(db.prepare("SELECT COUNT(*) n FROM (SELECT lgu_policy_adopted FROM compliance ORDER BY id LIMIT 49) WHERE lgu_policy_adopted IN ('Yes','Adopted')").get().n,10)
  assert.equal(db.prepare("SELECT COUNT(*) n FROM compliance WHERE lgu_policy_adopted IN ('Yes','Adopted')").get().n,24)
  console.log('✓ Seven headline KPIs and both LGU ranges reconcile exactly')

  const checkGroups = (field,sourceItems,query) => {
    const rows = db.prepare(query).all()
    for (const item of sourceItems) {
      const expectedIds = snapshotProposals.filter(p=>p[field]===(field==='committee'?item.committee:`${item.code}: ${item.name}`)).map(p=>p.id)
      const expected = expectedIds.map(id=>milestoneMap.get(id))
      const row = rows.find(value=>value.code===item.code)
      assert.equal(row.current,expected.length)
      assert.equal(row.approved_budget,expected.reduce((sum,value)=>sum+value.approved,0))
      assert.equal(row.disbursed_budget,expected.reduce((sum,value)=>sum+value.disbursed,0))
      assert.equal(row.actual_high_risks,expected.filter(value=>/High|Delayed/.test(value.risk)).length)
    }
    return rows
  }
  const committeeRows = checkGroups('committee',committees,`SELECT code,COUNT(p.id) current,COALESCE(SUM(p.approved_budget),0) approved_budget,
    COALESCE(SUM(p.disbursed_budget),0) disbursed_budget,COALESCE(SUM(CASE WHEN p.risk_status LIKE '%High%' OR p.risk_status LIKE '%Delayed%' THEN 1 ELSE 0 END),0) actual_high_risks
    FROM committees c LEFT JOIN proposals p ON p.committee=c.committee GROUP BY c.code`)
  const objectiveRows = checkGroups('objective',objectives,`SELECT code,COUNT(p.id) current,COALESCE(SUM(p.approved_budget),0) approved_budget,
    COALESCE(SUM(p.disbursed_budget),0) disbursed_budget,COALESCE(SUM(CASE WHEN p.risk_status LIKE '%High%' OR p.risk_status LIKE '%Delayed%' THEN 1 ELSE 0 END),0) actual_high_risks
    FROM objectives o LEFT JOIN proposals p ON p.objective=o.code||': '||o.name GROUP BY o.code`)
  assert.equal(committeeRows.reduce((sum,row)=>sum+row.approved_budget,0),35120000)
  assert.equal(committeeRows.reduce((sum,row)=>sum+row.disbursed_budget,0),18015000)
  assert.equal(objectiveRows.reduce((sum,row)=>sum+row.approved_budget,0),35120000)
  assert.equal(objectiveRows.reduce((sum,row)=>sum+row.disbursed_budget,0),18015000)
  assert.notEqual(workbookReconciliation.sourceCommitteeTotal.approved,headline.approved)
  assert.notEqual(workbookReconciliation.sourceObjectiveTotal.disbursed,headline.disbursed)
  console.log('✓ Every committee/objective group uses raw joins and reconciles to headline actuals')

  assert.equal(workbookFormulas.length,14)
  assert.ok(source.formulas.tbl_Milestones_Budget.A2)
  assert.ok(source.formulas.tbl_Milestones_Budget.E2)
  assert.ok(source.formulas.tbl_Milestones_Budget.H2)
  assert.ok(source.formulas.Calc_MHRDC_Analytics.B8.includes('$E$2:$E$50'))
  assert.ok(source.formulas.MHRDC_Alignment_Dashboard.B15.includes('FILTER'))
  assert.deepEqual(source.sourceExport.chartCounts.MHRDC_Alignment_Dashboard,2)
  console.log('✓ Formula evidence, range anomalies, and both dashboard chart sources are retained')
  console.log('\nAll seven sheets passed row-by-row source-parity and reconciliation checks.\n')
} finally {
  db.close()
  fs.rmSync(directory,{recursive:true,force:true})
}
