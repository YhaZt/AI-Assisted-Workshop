import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

const root = process.cwd()
const port = 5184
const base = `http://127.0.0.1:${port}/api`
const database = path.join(root, 'qa', `api-test-${process.pid}.db`)
const server = spawn(process.execPath, ['server/index.js'], {
  cwd: root,
  env: { ...process.env, PORT: String(port), CMI_DB_PATH: database },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let serverErrors = ''
server.stderr.on('data', chunk => { serverErrors += chunk })

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt++) {
    try { if ((await fetch(`${base}/health`)).ok) return } catch { /* starting */ }
    await new Promise(resolve => setTimeout(resolve, 150))
  }
  throw new Error(`Test API did not start. ${serverErrors}`)
}

async function request(pathname, { method = 'GET', body, cookie, expected } = {}) {
  const response = await fetch(`${base}${pathname}`, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await response.json()
  if (expected !== undefined) assert.equal(response.status, expected, `${method} ${pathname}: ${JSON.stringify(data)}`)
  return { response, data, cookie: response.headers.get('set-cookie')?.split(';')[0] }
}

const credentials = { email: 'qa.researcher@minsu.edu.ph', password: 'ResearchQA2026!' }
let researcherCookie
let proposalId

try {
  await waitForServer()
  const publicOverview = (await request('/public/overview', { expected: 200 })).data
  assert.equal(publicOverview.proposals, 49)
  assert.equal(publicOverview.researchers, 49)
  assert.equal(publicOverview.objectives, 9)
  console.log('✓ Public overview exposes verified aggregate and portfolio data')

  await request('/admin/overview', { expected: 401 })
  await request('/auth/register', { method: 'POST', body: { name: 'QA Researcher', email: credentials.email, institution: 'Mindoro State University', password: 'weak' }, expected: 400 })
  const registered = await request('/auth/register', { method: 'POST', body: { name: 'QA Researcher', email: credentials.email, institution: 'Mindoro State University', password: credentials.password }, expected: 201 })
  researcherCookie = registered.cookie
  assert.equal(registered.data.user.role, 'researcher')
  assert.ok(researcherCookie)
  assert.equal('password_hash' in registered.data.user, false)
  await request('/auth/register', { method: 'POST', body: { name: 'QA Researcher', email: credentials.email, institution: 'Mindoro State University', password: credentials.password }, expected: 409 })
  console.log('✓ Registration validates passwords, hashes credentials, and restricts the new account to researcher')

  await request('/admin/overview', { cookie: researcherCookie, expected: 403 })
  const draft = await request('/proposals', { method: 'POST', cookie: researcherCookie, expected: 201, body: {
    title: 'Isolated API workflow verification proposal',
    abstract: 'This isolated quality-assurance record verifies persistent proposal submission, ownership, administrative review, and audit logging.',
    institution: 'Mindoro State University', investigator: 'QA Researcher', theme: 'Health technology and innovation',
    objective: 'SO1: Research Translation & Utilization', status: 'Draft', ethics: 'In Review',
  } })
  proposalId = draft.data.proposal.id
  assert.equal(draft.data.proposal.status, 'Draft')
  assert.equal(draft.data.proposal.committee, 'RUC')
  assert.equal((await request('/public/overview', { expected: 200 })).data.proposals, 49)
  const submitted = await request(`/proposals/${proposalId}`, { method: 'PATCH', cookie: researcherCookie, expected: 200, body: { ...draft.data.proposal, status: 'Proposed' } })
  assert.equal(submitted.data.proposal.status, 'Proposed')
  assert.equal((await request('/public/overview', { expected: 200 })).data.proposals, 50)
  const attemptedFinancialEdit = await request(`/proposals/${proposalId}`, { method: 'PATCH', cookie: researcherCookie, expected: 200, body: {
    ...submitted.data.proposal, approved_budget: 999999, obligated_budget: 999999, disbursed_budget: 999999,
    risk_status: 'High', review_notes: 'Unauthorized administrative values',
  } })
  assert.equal(attemptedFinancialEdit.data.proposal.approved_budget, null)
  assert.equal(attemptedFinancialEdit.data.proposal.obligated_budget, null)
  assert.equal(attemptedFinancialEdit.data.proposal.disbursed_budget, null)
  assert.equal(attemptedFinancialEdit.data.proposal.risk_status, '')
  assert.equal(attemptedFinancialEdit.data.proposal.review_notes, '')
  console.log('✓ Researcher draft and submission persist with ownership and correct committee assignment; administrative finance fields remain server-protected')

  const second = await request('/auth/register', { method: 'POST', body: { name: 'Second QA Researcher', email: 'second.qa@minsu.edu.ph', institution: 'Romblon State University', password: 'SecondQA2026!' }, expected: 201 })
  await request(`/proposals/${proposalId}`, { cookie: second.cookie, expected: 403 })
  await request('/proposals', { cookie: second.cookie, expected: 200 }).then(result => assert.equal(result.data.proposals.length, 0))
  console.log('✓ Researchers cannot access another researcher’s proposal or admin endpoints')

  const admin = await request('/auth/login', { method: 'POST', body: { email: 'admin@minsu.edu.ph', password: 'CMIadmin2026!' }, expected: 200 })
  const adminCookie = admin.cookie
  assert.equal(admin.data.user.role, 'admin')
  const reviewed = await request(`/proposals/${proposalId}`, { method: 'PATCH', cookie: adminCookie, expected: 200, body: {
    ...submitted.data.proposal, status: 'Ongoing', approved_budget: 120000, obligated_budget: 60000,
    disbursed_budget: 30000, start_date: '2026-01-01', target_date: '2026-12-31',
    risk_status: 'High / Delayed', review_notes: 'Approved for isolated QA verification.',
  } })
  assert.equal(reviewed.data.proposal.status, 'Ongoing')
  assert.equal(reviewed.data.proposal.approved_budget, 120000)
  assert.equal(reviewed.data.proposal.obligated_budget, 60000)
  assert.equal(reviewed.data.proposal.disbursement_rate, 0.25)
  assert.equal(reviewed.data.proposal.risk_status, 'High / Delayed')
  assert.ok(reviewed.data.proposal.days_elapsed > 300)
  await request(`/proposals/${proposalId}`, { method: 'PATCH', cookie: researcherCookie, expected: 403, body: { title: 'Unauthorized implementation edit' } })
  const adminOverview = (await request('/admin/overview', { cookie: adminCookie, expected: 200 })).data
  assert.equal(adminOverview.totals.proposals, 50)
  assert.equal(adminOverview.totals.approved_budget, 35240000)
  assert.equal(adminOverview.totals.obligated_budget, 23964500)
  assert.equal(adminOverview.totals.disbursed_budget, 18045000)
  assert.equal(adminOverview.workbook.kpis.linked_proposals, 50)
  assert.equal(adminOverview.workbook.kpis.overall_bur, 18045000 / 35240000)
  assert.equal(adminOverview.workbook.kpis.high_delayed_risks, 15)
  assert.equal(adminOverview.workbook.kpis.ethics_cleared_pct, 40 / 50)
  assert.equal(adminOverview.workbook.kpis.lgu_policy_adopted_count, 10)
  assert.equal(adminOverview.workbook.kpis.lgu_policy_adopted_all_count, 24)
  assert.equal(adminOverview.researchers, 51) // 49 source profiles + two registered QA researchers
  assert.equal(adminOverview.compliance.total, 100)
  assert.equal(adminOverview.compliance.lgu, 24)
  assert.equal(adminOverview.workbook.sheets.length, 7)
  assert.equal(adminOverview.workbook.committees.length, 5)
  assert.equal(adminOverview.workbook.committees.reduce((sum, item) => sum + item.benchmark, 0), 4551000)
  assert.equal(adminOverview.workbook.committees.reduce((sum, item) => sum + item.high_risks, 0), 17)
  assert.equal(adminOverview.workbook.committees.find(item => item.committee === 'RUC').actual_high_risks, 4)
  assert.equal(adminOverview.workbook.committees.reduce((sum, item) => sum + item.approved_budget, 0), 35240000)
  assert.equal(adminOverview.workbook.committees.reduce((sum, item) => sum + item.disbursed_budget, 0), 18045000)
  assert.equal(adminOverview.alignment.reduce((sum, item) => sum + item.approved_budget, 0), 35240000)
  assert.equal(adminOverview.workbook.reconciliation.sourceCommitteeTotal.approved, 44650000)
  assert.equal(adminOverview.workbook.reconciliation.sourceObjectiveTotal.disbursed, 14864000)
  console.log('✓ Admin review and all workbook KPI, committee, BUR, risk, and implementation-stage calculations work')

  await request('/admin/compliance', { method: 'POST', cookie: adminCookie, expected: 201, body: { proposal_id: proposalId, kra: 'KRA 3', iso: '', pchrd_funded: 'Yes', lgu_policy_adopted: 'No' } })
  await request('/admin/compliance', { method: 'POST', cookie: adminCookie, expected: 409, body: { proposal_id: proposalId, kra: 'KRA 3', pchrd_funded: 'No', lgu_policy_adopted: 'No' } })
  const complianceRecords = (await request('/admin/compliance', { cookie: adminCookie, expected: 200 })).data
  assert.equal(complianceRecords.records.length, 101)
  assert.equal(complianceRecords.records.filter(item => item.proposal_id).length, 50)
  assert.equal(complianceRecords.records.filter(item => !item.proposal_id).length, 51)
  assert.ok(complianceRecords.records.some(item => item.source_project_id === 'MSU_2026_100' && !item.proposal_id))
  assert.equal(complianceRecords.workbook.kpis.lgu_policy_adopted_count, 10)
  assert.equal(complianceRecords.workbook.kpis.lgu_policy_adopted_all_count, 24)
  const newResearcher = await request('/admin/researchers', { method: 'POST', cookie: adminCookie, expected: 201, body: { name: 'Directory QA Record', institution: 'Mindoro State University', degree: 'Ph.D.', citations: 4, h_index: 2 } })
  await request(`/admin/researchers/${newResearcher.data.researcher.id}`, { method: 'PATCH', cookie: adminCookie, expected: 200, body: { specialization: 'QA verified specialization' } })
  console.log('✓ Compliance uniqueness and researcher directory CRUD are enforced')

  const renamed = await request('/admin/objectives/SO1', { method: 'PATCH', cookie: adminCookie, expected: 200, body: { name: 'Research Translation & Utilization QA' } })
  assert.equal(renamed.data.objective.name, 'Research Translation & Utilization QA')
  const linked = (await request(`/proposals/${proposalId}`, { cookie: adminCookie, expected: 200 })).data.proposal
  assert.equal(linked.objective, 'SO1: Research Translation & Utilization QA')
  await request('/admin/objectives/SO1', { method: 'PATCH', cookie: adminCookie, expected: 200, body: { name: 'Research Translation & Utilization' } })
  const plan = (await request('/admin/plan', { cookie: adminCookie, expected: 200 })).data
  assert.equal(plan.alignment.length, 9)
  assert.equal(plan.committees.length, 5)
  assert.equal(plan.workbook.formulas.length, 14)
  assert.ok(plan.workbook.formulas.some(formula => formula.name === 'Per-project disbursement rate'))
  assert.deepEqual(plan.workbook.sheets.map(sheet => sheet.name), [
    'MHRDC_Alignment_Dashboard', 'tbl_Proposals_Masterlist', 'tbl_Milestones_Budget',
    'tbl_Researchers_Directory', 'tbl_Compliance_SUC_ISO', 'ref_MHRDC_Operational_Plan', 'Calc_MHRDC_Analytics',
  ])
  assert.equal(plan.committees.find(item => item.code === 'CMT-CBC').benchmark, 931000)
  assert.equal(plan.committees.find(item => item.code === 'CMT-REC').high_risks, 6)
  await request('/admin/committees/CMT-CBC', { method: 'PATCH', cookie: adminCookie, expected: 200, body: { planned: 4, benchmark: 931000, high_risks: 2 } })
  console.log('✓ Seven-sheet coverage, all 14 operational-plan rows, and committee benchmark editing work')

  await request('/me/profile', { method: 'PATCH', cookie: researcherCookie, expected: 200, body: { degree: 'Ph.D.', specialization: 'Regional innovation systems' } })
  await request('/auth/change-password', { method: 'POST', cookie: researcherCookie, expected: 400, body: { current_password: 'wrong', new_password: 'NewResearchQA2026!' } })
  const changed = await request('/auth/change-password', { method: 'POST', cookie: researcherCookie, expected: 200, body: { current_password: credentials.password, new_password: 'NewResearchQA2026!' } })
  researcherCookie = changed.cookie
  await request('/auth/login', { method: 'POST', body: { email: credentials.email, password: credentials.password }, expected: 401 })
  await request('/auth/login', { method: 'POST', body: { email: credentials.email, password: 'NewResearchQA2026!' }, expected: 200 })
  console.log('✓ Researcher profile and secure current-password verification work')

  const users = (await request('/admin/users', { cookie: adminCookie, expected: 200 })).data.users
  const secondUser = users.find(user => user.email === 'second.qa@minsu.edu.ph')
  assert.equal('password_hash' in secondUser, false)
  await request(`/admin/users/${secondUser.id}`, { method: 'PATCH', cookie: adminCookie, expected: 200, body: { status: 'disabled' } })
  assert.equal((await request('/auth/me', { cookie: second.cookie, expected: 200 })).data.user, null)
  await request('/auth/login', { method: 'POST', body: { email: 'second.qa@minsu.edu.ph', password: 'SecondQA2026!' }, expected: 403 })
  await request(`/admin/users/${admin.data.user.id}`, { method: 'PATCH', cookie: adminCookie, expected: 400, body: { status: 'disabled' } })
  console.log('✓ User administration disables sessions and protects the active administrator')

  const activity = (await request('/admin/activity', { cookie: adminCookie, expected: 200 })).data.activity
  assert.ok(activity.some(item => item.action === 'Changed status to Ongoing'))
  assert.ok(activity.some(item => item.action === 'Registered account'))
  assert.ok(activity.some(item => item.action === 'Changed account password'))
  await request('/auth/logout', { method: 'POST', cookie: adminCookie, expected: 200 })
  assert.equal((await request('/auth/me', { cookie: adminCookie, expected: 200 })).data.user, null)
  console.log('✓ Server-generated audit activity and logout/session revocation work')
  console.log('\nAll isolated full-stack API checks passed.')
} finally {
  server.kill('SIGTERM')
  await new Promise(resolve => server.once('exit', resolve))
  for (const suffix of ['', '-wal', '-shm']) await fs.rm(`${database}${suffix}`, { force: true })
}
