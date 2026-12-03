// One-time, non-destructive replacement of the superseded blank-financial seed.
// Only rows that still exactly match the legacy seed are replaced. Financial values
// are upgraded independently only when every legacy financial field is untouched.
const text = value => String(value ?? '').trim().replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim()
const same = (a, b) => text(a) === text(b)
const numeric = value => value === null || value === undefined || value === '' ? null : Number(value)
const sameNumber = (a, b) => numeric(a) === numeric(b)
const canonical = id => String(id).replace(/^MSU[-_]/, 'MSU_')

export function replaceLegacySource(db, { legacy, current, timestamp, logActivity }) {
  const result = { proposals: 0, finances: 0, researchers: 0, compliance: 0, preserved: 0 }
  const newProposals = new Map(current.snapshotProposals.map(item => [canonical(item.id), item]))
  const newMilestones = new Map(current.milestones.map(item => [canonical(item.projectId), item]))
  const newResearchers = new Map(current.researchers.map(item => [item.id, item]))
  const proposalFields = {
    title: 'title', abstract: 'abstract', cmi: 'institution', investigator: 'investigator',
    theme: 'theme', ethics: 'ethics', status: 'status', objective: 'objective',
    committee: 'committee', initiative: 'initiative',
  }

  const updateFinance = db.prepare(`UPDATE proposals SET approved_budget=?, obligated_budget=?,
    disbursed_budget=?, start_date=?, target_date=?, risk_status=?, updated_at=? WHERE id=?`)
  const updateProposal = db.prepare(`UPDATE proposals SET title=?, abstract=?, institution=?,
    investigator=?, theme=?, ethics=?, status=?, objective=?, committee=?, initiative=?, updated_at=? WHERE id=?`)

  for (const old of legacy.snapshotProposals) {
    const row = db.prepare('SELECT * FROM proposals WHERE id = ?').get(old.id)
    if (!row) continue // Respect deliberate deletion of a former seed record.
    const next = newProposals.get(canonical(old.id))
    const milestone = newMilestones.get(canonical(old.id))
    if (!next || !milestone) continue
    const untouchedMetadata = Object.entries(proposalFields).every(([key, column]) => same(row[column], old[key]))
    const untouchedFinancials = sameNumber(row.approved_budget, null) && sameNumber(row.obligated_budget, null) &&
      sameNumber(row.disbursed_budget, null) && same(row.start_date, '') && same(row.target_date, '') && same(row.risk_status, '')
    if (untouchedMetadata) {
      updateProposal.run(next.title, next.abstract, next.cmi, next.investigator, next.theme, next.ethics,
        next.status, next.objective, next.committee, next.initiative, timestamp, row.id)
      result.proposals++
    } else result.preserved++
    if (untouchedFinancials) {
      updateFinance.run(milestone.approved, milestone.obligated, milestone.disbursed, milestone.startDate,
        milestone.targetDate, milestone.risk, timestamp, row.id)
      result.finances++
    } else if (!untouchedMetadata) result.preserved++
  }

  const updateResearcher = db.prepare(`UPDATE researchers SET name=?, institution=?, degree=?,
    specialization=?, citations=?, h_index=?, email=?, updated_at=? WHERE id=?`)
  for (const old of legacy.researchers) {
    const row = db.prepare('SELECT * FROM researchers WHERE id = ?').get(old.id)
    const next = newResearchers.get(old.id)
    if (!row || !next) continue
    // Older initialization replaced R-002's source email with the demo login. Treat
    // that known system mutation as part of the legacy seed, not a researcher edit.
    const legacyEmailMatch = same(row.email, old.email) ||
      (old.id === 'MSU-R-002' && row.email === 'researcher@minsu.edu.ph')
    const untouched = same(row.name, old.name) && same(row.institution, old.cmi) && same(row.degree, old.degree) &&
      same(row.specialization, old.specialization) && sameNumber(row.citations, old.citations || 0) &&
      sameNumber(row.h_index, old.hIndex || 0) && legacyEmailMatch
    if (!untouched) { result.preserved++; continue }
    updateResearcher.run(next.name, next.cmi, next.degree, next.specialization || '', Number(next.citations || 0),
      Number(next.hIndex || 0), next.email || '', timestamp, old.id)
    result.researchers++
  }

  const insertResearcher = db.prepare(`INSERT INTO researchers
    (id, name, institution, degree, specialization, citations, h_index, email, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  for (const item of current.researchers) {
    if (db.prepare('SELECT 1 FROM researchers WHERE id = ?').get(item.id)) continue
    insertResearcher.run(item.id, item.name, item.cmi, item.degree, item.specialization || '',
      Number(item.citations || 0), Number(item.hIndex || 0), item.email || '', timestamp, timestamp)
    result.researchers++
  }

  // Remove only the exact unlinked placeholder from the previous workbook.
  const oldPlaceholder = legacy.compliance[0]
  if (oldPlaceholder) {
    db.prepare(`DELETE FROM compliance WHERE proposal_id IS NULL AND source_project_id='' AND kra=?
      AND iso=? AND pchrd_funded=? AND lgu_policy_adopted=?`).run(oldPlaceholder.kra, oldPlaceholder.iso,
      oldPlaceholder.pchrdFunded, oldPlaceholder.lguPolicyAdopted)
  }
  const insertCompliance = db.prepare(`INSERT INTO compliance
    (proposal_id, source_project_id, kra, iso, pchrd_funded, lgu_policy_adopted, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
  for (const item of current.compliance) {
    if (db.prepare('SELECT 1 FROM compliance WHERE source_project_id = ?').get(item.projectId)) continue
    const proposal = db.prepare('SELECT id FROM proposals WHERE id = ?').get(item.projectId)
    // Never displace a user-created compliance record. If it already owns this
    // proposal link, retain the source row as unlinked but keep its exact source ID.
    const occupied = proposal && db.prepare('SELECT 1 FROM compliance WHERE proposal_id = ?').get(proposal.id)
    const proposalId = proposal && !occupied ? proposal.id : null
    insertCompliance.run(proposalId, item.projectId, item.kra, item.iso, item.pchrdFunded, item.lguPolicyAdopted, timestamp)
    result.compliance++
  }
  return result
}
