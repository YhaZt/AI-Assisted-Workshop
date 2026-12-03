import bcrypt from 'bcryptjs'
import {
  snapshotProposals,
  researchers as fallbackResearchers,
  objectives as fallbackObjectives,
  committees as fallbackCommittees,
  milestones as fallbackMilestones,
  compliance as fallbackCompliance,
} from '../src/data/portfolio.js'
import { loadPortfolioFromGoogleSheets, loadCredentialsFromGoogleSheets, getSheetId, getSheetUrl, getSheetWriteStatus } from './sheets.js'

export const now = () => new Date().toISOString()

let nextUserId = 1
let nextComplianceId = 1
let nextActivityId = 1

export const store = {
  users: [],
  sessions: [],
  researchers: [],
  proposals: [],
  objectives: [],
  committees: [],
  compliance: [],
  activityLog: [],
  sourceMeta: {
    mode: 'pending',
    sheetId: getSheetId(),
    sheetUrl: getSheetUrl(),
    fetchedAt: null,
    sheetSummary: null,
  },
}

// Compatibility stub matching SQLite mock signature
export const db = {
  prepare: () => ({ get: () => null, all: () => [], run: () => ({ changes: 0 }) }),
  close: () => {},
}

export function logActivity(actorId, action, entityType, entityId = '', detail = '') {
  store.activityLog.push({
    id: nextActivityId++,
    actor_id: actorId ?? null,
    action,
    entity_type: entityType,
    entity_id: String(entityId),
    detail,
    created_at: now(),
  })
}

export function nextProposalId() {
  const year = new Date().getFullYear()
  const ids = [
    ...store.proposals.map(p => p.id),
    ...store.compliance.filter(c => c.source_project_id !== '').map(c => c.source_project_id),
  ]
  const maximum = ids.reduce((max, id) => Math.max(max, Number(id.match(/(\d+)$/)?.[1] || 0)), 0)
  let sequence = maximum + 1
  let id = `MSU-${year}-${String(sequence).padStart(3, '0')}`
  while (ids.includes(id)) id = `MSU-${year}-${String(++sequence).padStart(3, '0')}`
  return id
}

export function nextResearcherId() {
  const ids = store.researchers.map(r => r.id)
  const maximum = ids.reduce((max, id) => Math.max(max, Number(id.match(/(\d+)$/)?.[1] || 0)), 0)
  return `MSU-R-${String(maximum + 1).padStart(3, '0')}`
}

export function nextUserIdValue() {
  return nextUserId++
}

export function nextComplianceIdValue() {
  return nextComplianceId++
}

const hashPasswordIfNeeded = raw => (/^\$2[aby]\$\d+\$/.test(raw) ? raw : bcrypt.hashSync(raw, 10))

function populateStore(dataset, { preserveSessions = false } = {}) {
  const timestamp = now()
  if (!preserveSessions) {
    store.sessions = []
  }
  store.users = []
  store.researchers = []
  store.proposals = []
  store.objectives = []
  store.committees = []
  store.compliance = []
  store.activityLog = []
  nextUserId = 1
  nextComplianceId = 1
  nextActivityId = 1

  for (const item of dataset.researchers) {
    store.researchers.push({
      id: item.id,
      user_id: null,
      name: item.name,
      institution: item.cmi,
      degree: item.degree,
      specialization: item.specialization || '',
      citations: Number(item.citations || 0),
      h_index: Number(item.hIndex || 0),
      email: item.email || '',
      created_at: timestamp,
      updated_at: timestamp,
    })
  }

  const milestoneMap = new Map(dataset.milestones.map(item => [item.projectId, item]))
  for (const item of dataset.proposals) {
    const milestone = milestoneMap.get(item.id) || {}
    store.proposals.push({
      id: item.id,
      owner_id: null,
      title: item.title,
      abstract: item.abstract,
      institution: item.cmi,
      investigator: item.investigator,
      theme: item.theme,
      ethics: item.ethics,
      status: item.status,
      objective: item.objective,
      committee: item.committee,
      initiative: item.initiative,
      approved_budget: milestone.approved ?? null,
      obligated_budget: milestone.obligated ?? null,
      disbursed_budget: milestone.disbursed ?? null,
      start_date: milestone.startDate || '',
      target_date: milestone.targetDate || '',
      risk_status: milestone.risk || '',
      review_notes: '',
      created_at: timestamp,
      updated_at: timestamp,
    })
  }

  for (const item of dataset.objectives) {
    store.objectives.push({
      code: item.code,
      name: item.name,
      committee: item.committee,
      planned: item.planned,
      benchmark: item.benchmark,
      focus: item.focus,
      updated_at: timestamp,
    })
  }

  for (const item of dataset.committees) {
    store.committees.push({
      code: item.code,
      committee: item.committee,
      name: item.name,
      planned: item.planned,
      benchmark: item.benchmark,
      high_risks: item.highRisks,
      focus: item.focus,
      updated_at: timestamp,
    })
  }

  for (const item of dataset.compliance) {
    store.compliance.push({
      id: nextComplianceId++,
      sheet_row: item.sheetRow || null,
      proposal_id: item.linked ? item.projectId : null,
      source_project_id: item.projectId,
      kra: item.kra,
      iso: item.iso,
      pchrd_funded: item.pchrdFunded,
      lgu_policy_adopted: item.lguPolicyAdopted,
      updated_at: timestamp,
    })
  }

  const credentialRows = Array.isArray(dataset.credentials) ? dataset.credentials : []
  for (const cred of credentialRows) {
    if (store.users.some(u => u.email.toLowerCase() === cred.email.toLowerCase())) continue
    const user = {
      id: nextUserId++,
      email: cred.email.toLowerCase(),
      password_hash: hashPasswordIfNeeded(cred.password),
      name: cred.name || cred.email,
      institution: 'Mindoro State University',
      role: cred.role === 'admin' ? 'admin' : 'researcher',
      status: cred.status === 'disabled' ? 'disabled' : 'active',
      created_at: timestamp,
      updated_at: timestamp,
    }
    store.users.push(user)
    if (user.role === 'researcher') {
      const match = store.researchers.find(
        r => (r.email && r.email.toLowerCase() === user.email) || r.name.toLowerCase() === user.name.toLowerCase()
      )
      if (match) {
        match.user_id = user.id
        user.institution = match.institution || user.institution
        for (const p of store.proposals) {
          if (p.investigator.toLowerCase() === match.name.toLowerCase()) p.owner_id = user.id
        }
      }
    }
  }

  let admin = store.users.find(u => u.role === 'admin' && u.status === 'active')
  if (!admin && !store.users.some(u => u.email === 'admin@minsu.edu.ph')) {
    admin = {
      id: nextUserId++,
      email: 'admin@minsu.edu.ph',
      password_hash: bcrypt.hashSync('CMIadmin2026!', 10),
      name: 'CMI System Administrator',
      institution: 'Mindoro State University',
      role: 'admin',
      status: 'active',
      created_at: timestamp,
      updated_at: timestamp,
    }
    store.users.push(admin)
  }

  if (!store.users.some(u => u.email === 'researcher@minsu.edu.ph')) {
    const researcher = {
      id: nextUserId++,
      email: 'researcher@minsu.edu.ph',
      password_hash: bcrypt.hashSync('Research2026!', 10),
      name: 'Dr. Elena M. Villanueva',
      institution: 'Romblon State University',
      role: 'researcher',
      status: 'active',
      created_at: timestamp,
      updated_at: timestamp,
    }
    store.users.push(researcher)
    const linkedResearcher = store.researchers.find(r => r.id === 'MSU-R-002' && !r.user_id)
    if (linkedResearcher) linkedResearcher.user_id = researcher.id
    const linkedProposal = store.proposals.find(p => p.id === 'MSU_2026_002' && !p.owner_id)
    if (linkedProposal) linkedProposal.owner_id = researcher.id
  }

  store.sourceMeta = {
    mode: dataset.mode,
    sheetId: dataset.sheetId || getSheetId(),
    sheetUrl: dataset.sheetUrl || getSheetUrl(),
    fetchedAt: dataset.fetchedAt || timestamp,
    sheetSummary: dataset.sheetSummary || null,
  }

  logActivity(admin?.id ?? null, 'Initialized system', 'system', 'seed',
    dataset.mode === 'google-sheets'
      ? `Connected live 8-sheet Google Sheets database (${store.sourceMeta.sheetId}).`
      : 'Loaded local fallback portfolio snapshot.')
  logActivity(null, 'Imported verified source data', 'system', dataset.mode,
    `Loaded ${store.proposals.length} proposals, ${store.researchers.length} researcher records, ${store.objectives.length} strategic objectives, and ${store.compliance.length} compliance rows.`)
}

export async function syncFromSheets({ preserveSessions = true, accessToken = null } = {}) {
  const sheetId = getSheetId()
  const sheetsData = await loadPortfolioFromGoogleSheets(sheetId, accessToken)
  populateStore({ ...sheetsData, mode: 'google-sheets' }, { preserveSessions })
  return store.sourceMeta
}

export async function syncCredentialsFromSheets(accessToken = null) {
  if (store.sourceMeta.mode !== 'google-sheets') return []
  const creds = await loadCredentialsFromGoogleSheets(store.sourceMeta.sheetId, accessToken)
  const timestamp = now()
  for (const cred of creds) {
    const existing = store.users.find(u => u.email.toLowerCase() === cred.email.toLowerCase())
    if (existing) {
      existing.name = cred.name || existing.name
      existing.role = cred.role
      existing.status = cred.status
      existing.password_hash = hashPasswordIfNeeded(cred.password)
      existing.updated_at = timestamp
      continue
    }
    const user = {
      id: nextUserId++,
      email: cred.email.toLowerCase(),
      password_hash: hashPasswordIfNeeded(cred.password),
      name: cred.name || cred.email,
      institution: 'Mindoro State University',
      role: cred.role === 'admin' ? 'admin' : 'researcher',
      status: cred.status === 'disabled' ? 'disabled' : 'active',
      created_at: timestamp,
      updated_at: timestamp,
    }
    store.users.push(user)
    if (user.role === 'researcher') {
      const match = store.researchers.find(
        r => (r.email && r.email.toLowerCase() === user.email) || r.name.toLowerCase() === user.name.toLowerCase()
      )
      if (match) {
        match.user_id = user.id
        user.institution = match.institution || user.institution
        for (const p of store.proposals) {
          if (p.investigator.toLowerCase() === match.name.toLowerCase()) p.owner_id = user.id
        }
      }
    }
  }
  return creds
}

export async function initStore() {
  const sheetsRequired = process.env.CMI_DB_MODE === 'sheets'
  if (sheetsRequired && !getSheetWriteStatus().ready) {
    throw new Error('[Google Sheets DB] Configure CMI_APPS_SCRIPT_URL and CMI_APPS_SCRIPT_SECRET (or a Google Service Account) before running npm run dev.')
  }

  try {
    const meta = await syncFromSheets({ preserveSessions: false })
    console.log(
      `[Google Sheets DB] Loaded ${store.proposals.length} proposals, ${store.researchers.length} researchers, ` +
      `${store.objectives.length} objectives, ${store.committees.length} committees from sheet ${meta.sheetId}`
    )
    return meta
  } catch (error) {
    if (sheetsRequired) {
      throw new Error(`[Google Sheets DB] Could not load the configured spreadsheet. No local snapshot was loaded: ${error.message}`, { cause: error })
    }
    console.warn(`[Google Sheets DB] Live sheet load failed (${error.message}); using local snapshot fallback.`)
    populateStore({
      mode: 'local-fallback',
      sheetId: getSheetId(),
      sheetUrl: getSheetUrl(),
      fetchedAt: now(),
      proposals: snapshotProposals,
      researchers: fallbackResearchers,
      milestones: fallbackMilestones,
      compliance: fallbackCompliance,
      objectives: fallbackObjectives,
      committees: fallbackCommittees,
      credentials: [],
    })
    return store.sourceMeta
  }
}
