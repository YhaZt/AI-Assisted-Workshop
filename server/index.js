import express from 'express'
import bcrypt from 'bcryptjs'
import crypto from 'node:crypto'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  store, now, logActivity, nextProposalId, nextResearcherId,
  nextUserIdValue, nextComplianceIdValue, initStore, syncFromSheets, syncCredentialsFromSheets,
} from './db.js'
import {
  sheetUpsertProposal, sheetDeleteProposal,
  sheetUpsertResearcher, sheetDeleteResearcher,
  sheetUpsertCompliance, sheetDeleteCompliance,
  sheetUpdatePlanRow,
  sheetUpsertCredential, sheetDeleteCredential,
  getSheetWriteStatus,
} from './sheets.js'
import { workbookFormulas, workbookSheets, workbookSourceNotes, workbookReconciliation, WORKBOOK_TITLE } from '../src/data/workbook.js'

const app = express()
const port = Number(process.env.PORT || 3000)
const here = path.dirname(fileURLToPath(import.meta.url))
const SESSION_COOKIE = 'cmi_session'
const SESSION_DAYS = 7
const proposalStatuses = ['Draft', 'Proposed', 'Ongoing', 'Completed', 'Terminated']
const ethicsStatuses = ['Cleared', 'In Review', 'Exempted']
const roles = ['admin', 'researcher']

app.disable('x-powered-by')
app.set('trust proxy', true)
app.use(express.json({ limit: '150kb' }))
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  next()
})

const asyncRoute = handler => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next)
const text = (value, max = 5000) => String(value ?? '').trim().slice(0, max)
const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback
const fail = (res, status, message, fields, code) => res.status(status).json({ error: message, fields, ...(code ? { code } : {}) })
const hashToken = token => crypto.createHash('sha256').update(token).digest('hex')
const googleToken = req => {
  const header = req.headers['x-google-access-token']
  if (typeof header === 'string' && header.trim()) return header.trim()
  const auth = req.headers.authorization
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) return auth.slice(7).trim()
  return null
}
const publicUser = user => user ? ({
  id: user.id, email: user.email, name: user.name, institution: user.institution,
  role: user.role, status: user.status, createdAt: user.created_at,
}) : null

function validatePassword(password) {
  return typeof password === 'string' && password.length >= 8 && password.length <= 128
    && /[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password)
}

function sessionCookieOptions(req, includeLifetime = false) {
  const embedded = process.env.CMI_EMBEDDED_PREVIEW === 'true'
    || req?.secure
    || req?.headers?.['x-forwarded-proto'] === 'https'
  return {
    httpOnly: true,
    sameSite: embedded ? 'none' : 'lax',
    secure: embedded || process.env.COOKIE_SECURE === 'true',
    ...(embedded ? { partitioned: true } : {}),
    path: '/',
    ...(includeLifetime ? { maxAge: SESSION_DAYS * 86400000 } : {}),
  }
}

function createSession(req, res, userId) {
  const token = crypto.randomBytes(32).toString('base64url')
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString()
  store.sessions.push({
    token_hash: hashToken(token),
    user_id: userId,
    expires_at: expires,
    created_at: now(),
  })
  if (process.env.CMI_EMBEDDED_PREVIEW === 'true') {
    res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'lax', secure: true, path: '/' })
  }
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions(req, true))
}

function removeSessionsForUser(userId) {
  store.sessions = store.sessions.filter(s => s.user_id !== userId)
}

function currentUser(req) {
  const token = req.headers.cookie?.split(';').map(part => part.trim())
    .find(part => part.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1)
  if (!token) return null
  let decoded
  try { decoded = decodeURIComponent(token) } catch { return null }
  const tokenHash = hashToken(decoded)
  const session = store.sessions.find(s => s.token_hash === tokenHash)
  if (!session) return null
  const user = store.users.find(u => u.id === session.user_id)
  if (!user || session.expires_at <= now() || user.status !== 'active') {
    store.sessions = store.sessions.filter(s => s.token_hash !== tokenHash)
    return null
  }
  return user
}

function requireAuth(req, res, next) {
  const user = currentUser(req)
  if (!user) return fail(res, 401, 'Please sign in to continue.', undefined, 'PORTAL_UNAUTHORIZED')
  req.user = user
  next()
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return fail(res, 403, 'Administrator access is required for this action.')
  next()
}

const authAttempts = new Map()
function authRateLimit(req, res, next) {
  const key = req.ip || req.socket.remoteAddress || 'local'
  const timestamp = Date.now()
  const recent = (authAttempts.get(key) || []).filter(time => timestamp - time < 15 * 60 * 1000)
  if (recent.length >= 40) return fail(res, 429, 'Too many account attempts. Please wait a few minutes and try again.')
  recent.push(timestamp)
  authAttempts.set(key, recent)
  next()
}

async function runSheetOp(req, op) {
  const token = googleToken(req)
  const status = getSheetWriteStatus(token)
  const sheetsRequired = process.env.CMI_DB_MODE === 'sheets'
  if (!status.ready) {
    if (sheetsRequired) {
      const err = new Error('Google Sheets write access is not configured. Set up the Apps Script bridge or a Google Service Account before saving.')
      err.status = 428
      err.code = 'GOOGLE_SHEETS_WRITE_NOT_CONFIGURED'
      throw err
    }
    return {
      sheetSynced: false,
      sheetWriteMode: status.mode,
      sheetReason: 'Google Sheets write access is not connected. Sign in with Google or configure a Service Account on the server.',
    }
  }
  try {
    await op(token)
  } catch (error) {
    if (error?.status === 401) {
      error.code = 'GOOGLE_TOKEN_EXPIRED'
      error.message = 'Your Google Sheets authorization expired. Please sign in with Google again to save changes.'
    } else if (error?.status === 403) {
      error.code = 'GOOGLE_PERMISSION_DENIED'
      error.message = 'Google Sheets denied write access. Make sure you signed in with a Google account that has Editor permission on the spreadsheet and approved Sheets access.'
    }
    throw error
  }
  return { sheetSynced: true, sheetWriteMode: status.mode }
}

app.get('/api/health', (req, res) => res.json({
  ok: true,
  service: 'MinSU CMI API',
  source: store.sourceMeta,
  sheetWrite: getSheetWriteStatus(googleToken(req)),
  time: now(),
}))

app.post('/api/auth/register', authRateLimit, asyncRoute(async (req, res) => {
  const name = text(req.body.name, 120)
  const email = text(req.body.email, 180).toLowerCase()
  const institution = text(req.body.institution, 180)
  if (name.length < 3) return fail(res, 400, 'Enter your full name.', { name: 'Full name is required.' })
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 400, 'Enter a valid email address.', { email: 'Invalid email address.' })
  if (institution.length < 2) return fail(res, 400, 'Select or enter your institution.', { institution: 'Institution is required.' })
  if (!validatePassword(req.body.password)) return fail(res, 400, 'Use at least 8 characters with uppercase, lowercase, and a number.', { password: 'Password does not meet the requirements.' })

  const token = googleToken(req)
  try { await syncCredentialsFromSheets(token) } catch { /* Ignore offline refresh */ }
  if (store.users.some(u => u.email.toLowerCase() === email)) return fail(res, 409, 'An account with this email already exists.', { email: 'Email is already registered.' })

  const timestamp = now()
  const user = {
    id: nextUserIdValue(),
    email,
    password_hash: bcrypt.hashSync(req.body.password, 10),
    name,
    institution,
    role: 'researcher',
    status: 'active',
    created_at: timestamp,
    updated_at: timestamp,
  }
  const researcher = {
    id: nextResearcherId(),
    user_id: user.id,
    name,
    institution,
    degree: '',
    specialization: '',
    citations: 0,
    h_index: 0,
    email,
    created_at: timestamp,
    updated_at: timestamp,
  }

  const syncResult = await runSheetOp(req, async accessToken => {
    await sheetUpsertCredential(user, accessToken)
    await sheetUpsertResearcher(researcher, accessToken)
  })

  store.users.push(user)
  store.researchers.push(researcher)
  logActivity(user.id, 'Registered account', 'user', user.id, `${name} joined as a researcher.`)
  createSession(req, res, user.id)
  res.status(201).json({ user: publicUser(user), ...syncResult })
}))

app.post('/api/auth/login', authRateLimit, asyncRoute(async (req, res) => {
  const email = text(req.body.email, 180).toLowerCase()
  const password = String(req.body.password || '')
  const token = googleToken(req)
  let user = store.users.find(u => u.email.toLowerCase() === email)
  if (!user || !await bcrypt.compare(password, user.password_hash)) {
    try { await syncCredentialsFromSheets(token) } catch { /* Keep cached users if sheet refresh fails. */ }
    user = store.users.find(u => u.email.toLowerCase() === email)
  }
  if (!user || !await bcrypt.compare(password, user.password_hash)) {
    return fail(res, 401, 'The email or password is incorrect.')
  }
  if (user.status !== 'active') return fail(res, 403, 'This account has been disabled. Contact the CMI administrator.')
  removeSessionsForUser(user.id)
  createSession(req, res, user.id)
  logActivity(user.id, 'Signed in', 'session', user.id, 'Account signed in successfully.')
  res.json({ user: publicUser(user) })
}))

app.get('/api/auth/me', (req, res) => res.json({
  user: publicUser(currentUser(req)),
  sheetWrite: getSheetWriteStatus(googleToken(req)),
}))
app.post('/api/auth/logout', (req, res) => {
  const user = currentUser(req)
  if (user) {
    removeSessionsForUser(user.id)
    logActivity(user.id, 'Signed out', 'session', user.id, 'Account signed out.')
  }
  res.clearCookie(SESSION_COOKIE, sessionCookieOptions(req))
  res.json({ ok: true })
})

app.post('/api/auth/change-password', requireAuth, asyncRoute(async (req, res) => {
  if (!await bcrypt.compare(String(req.body.current_password || ''), req.user.password_hash)) {
    return fail(res, 400, 'Your current password is incorrect.')
  }
  if (!validatePassword(req.body.new_password)) return fail(res, 400, 'Use at least 8 characters with uppercase, lowercase, and a number.')
  if (req.body.current_password === req.body.new_password) return fail(res, 400, 'Choose a new password that differs from the current one.')
  const updatedUser = {
    ...req.user,
    password_hash: bcrypt.hashSync(req.body.new_password, 10),
    updated_at: now(),
  }
  const syncResult = await runSheetOp(req, accessToken => sheetUpsertCredential(updatedUser, accessToken))
  Object.assign(req.user, updatedUser)
  removeSessionsForUser(req.user.id)
  createSession(req, res, req.user.id)
  logActivity(req.user.id, 'Changed account password', 'user', req.user.id, 'Password updated; previous sessions were signed out.')
  res.json({ ok: true, ...syncResult })
}))

app.patch('/api/me/profile', requireAuth, asyncRoute(async (req, res) => {
  if (req.user.role !== 'researcher') return fail(res, 400, 'Administrator accounts do not have researcher directory profiles.')
  const profile = store.researchers.find(r => r.user_id === req.user.id)
  if (!profile) return fail(res, 404, 'Researcher profile not found.')
  const updated = {
    ...profile,
    degree: text(req.body.degree ?? profile.degree, 80),
    specialization: text(req.body.specialization ?? profile.specialization, 300),
    updated_at: now(),
  }
  const syncResult = await runSheetOp(req, accessToken => sheetUpsertResearcher(updated, accessToken))
  Object.assign(profile, updated)
  logActivity(req.user.id, 'Updated researcher profile', 'researcher', profile.id, 'Updated degree or specialization.')
  res.json({ profile: { ...profile }, ...syncResult })
}))

app.get('/api/public/overview', (req, res) => {
  const visible = store.proposals.filter(p => p.status !== 'Draft')
  const totals = {
    proposals: visible.length,
    institutions: new Set(visible.map(p => p.institution)).size,
    ongoing: visible.filter(p => p.status === 'Ongoing').length,
    completed: visible.filter(p => p.status === 'Completed').length,
  }
  const researcherCount = store.researchers.length
  const featured = visible
    .filter(p => p.status === 'Completed')
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at) || a.id.localeCompare(b.id))
    .slice(0, 6)
    .map(({ id, title, abstract, institution, investigator, theme, status, objective, committee }) => ({
      id, title, abstract, institution, investigator, theme, status, objective, committee,
    }))
  const alignment = [...store.objectives]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map(o => ({
      code: o.code,
      name: o.name,
      committee: o.committee,
      focus: o.focus,
      current: visible.filter(p => p.objective === `${o.code}: ${o.name}`).length,
    }))
  res.json({ ...totals, researchers: researcherCount, objectives: alignment.length, featured, alignment })
})

app.get('/api/public/proposals', (req, res) => {
  const search = text(req.query.search, 150).toLowerCase()
  const objective = text(req.query.objective, 180)
  const institution = text(req.query.institution, 180)
  const visible = store.proposals.filter(p => p.status !== 'Draft')
  const filtered = visible
    .filter(p => {
      if (search) {
        const hay = `${p.title} ${p.abstract} ${p.investigator} ${p.id}`.toLowerCase()
        if (!hay.includes(search)) return false
      }
      if (objective && p.objective !== objective) return false
      if (institution && p.institution !== institution) return false
      return true
    })
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at) || a.title.localeCompare(b.title))
    .slice(0, 100)
    .map(({ id, title, abstract, institution: inst, investigator, theme, status, objective: obj, committee }) => ({
      id, title, abstract, institution: inst, investigator, theme, status, objective: obj, committee,
    }))
  const institutions = [...new Set(visible.map(p => p.institution))].sort((a, b) => a.localeCompare(b))
  res.json({ proposals: filtered, institutions })
})

function manilaTimestamp() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).filter(part => part.type !== 'literal').map(part => [part.type, part.value]))
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day))
}

function withProposalCalculations(proposal) {
  if (!proposal) return proposal
  const approved = Number(proposal.approved_budget || 0)
  const disbursementRate = approved > 0 && proposal.disbursed_budget !== null
    ? Number(proposal.disbursed_budget) / approved : null
  let daysElapsed = null
  if (/^\d{4}-\d{2}-\d{2}$/.test(proposal.start_date || '')) {
    const start = Date.parse(`${proposal.start_date}T00:00:00Z`)
    if (Number.isFinite(start)) daysElapsed = Math.max(0, Math.floor((manilaTimestamp() - start) / 86400000))
  }
  return { ...proposal, disbursement_rate: disbursementRate, days_elapsed: daysElapsed }
}

const bur = row => Number(row.approved_budget || 0) > 0 ? Number(row.disbursed_budget || 0) / Number(row.approved_budget) : 0
const isHighRisk = p => {
  const r = String(p.risk_status || '').toLowerCase()
  return r.includes('high') || r.includes('delayed')
}

function summarizeGroup(items) {
  const approved_budget = items.reduce((s, p) => s + Number(p.approved_budget || 0), 0)
  const obligated_budget = items.reduce((s, p) => s + Number(p.obligated_budget || 0), 0)
  const disbursed_budget = items.reduce((s, p) => s + Number(p.disbursed_budget || 0), 0)
  const actual_high_risks = items.reduce((s, p) => s + (isHighRisk(p) ? 1 : 0), 0)
  return { current: items.length, approved_budget, obligated_budget, disbursed_budget, actual_high_risks }
}

function objectiveAnalytics() {
  return [...store.objectives]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map(o => {
      const matched = store.proposals.filter(p => p.objective === `${o.code}: ${o.name}`)
      const agg = summarizeGroup(matched)
      return { ...o, ...agg, bur: bur(agg) }
    })
}

function committeeAnalytics() {
  return [...store.committees]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map(c => {
      const matched = store.proposals.filter(p => p.committee === c.committee)
      const agg = summarizeGroup(matched)
      return { ...c, ...agg, bur: bur(agg) }
    })
}

function workbookKpis() {
  const all = store.proposals
  const total = all.length
  const linked_proposals = all.filter(p => p.id !== '' && p.objective !== '').length
  const approved_budget = all.reduce((s, p) => s + Number(p.approved_budget || 0), 0)
  const obligated_budget = all.reduce((s, p) => s + Number(p.obligated_budget || 0), 0)
  const disbursed_budget = all.reduce((s, p) => s + Number(p.disbursed_budget || 0), 0)
  const high_delayed_risks = all.reduce((s, p) => s + (isHighRisk(p) ? 1 : 0), 0)
  const ethics_cleared = all.filter(p => p.ethics === 'Cleared').length

  const sortedCompliance = [...store.compliance].sort((a, b) => a.id - b.id)
  const lgu = sortedCompliance.slice(0, 49).filter(c => ['Yes', 'Adopted'].includes(c.lgu_policy_adopted)).length
  const lguAll = sortedCompliance.filter(c => ['Yes', 'Adopted'].includes(c.lgu_policy_adopted)).length

  return {
    linked_proposals,
    approved_budget,
    obligated_budget,
    disbursed_budget,
    overall_bur: bur({ approved_budget, disbursed_budget }),
    high_delayed_risks,
    ethics_cleared_pct: total ? ethics_cleared / total : 0,
    lgu_policy_adopted_count: lgu,
    lgu_policy_adopted_all_count: lguAll,
    lgu_kpi_source_range: 'First 49 compliance data rows (E2:E50)',
  }
}

function liveWorkbookSheets() {
  const base = workbookSheets.map(sheet => {
    if (sheet.name === 'tbl_Proposals_Masterlist') {
      return { ...sheet, records: `${store.proposals.length} proposal records · 11 fields` }
    }
    if (sheet.name === 'tbl_Milestones_Budget') {
      return { ...sheet, records: `${store.proposals.length} project milestone rows · 9 fields` }
    }
    if (sheet.name === 'tbl_Researchers_Directory') {
      return { ...sheet, records: `${store.researchers.length} researcher records · 8 fields` }
    }
    if (sheet.name === 'tbl_Compliance_SUC_ISO') {
      return { ...sheet, records: `${store.compliance.length} compliance records · 5 fields` }
    }
    if (sheet.name === 'ref_MHRDC_Operational_Plan') {
      return { ...sheet, records: `${store.objectives.length + store.committees.length} reference rows · 6 fields` }
    }
    if (sheet.name === 'Calc_MHRDC_Analytics') {
      return { ...sheet, records: `7 KPIs · ${store.committees.length} committees · ${store.objectives.length} objectives` }
    }
    return sheet
  })
  base.push({
    index: 8,
    name: 'Credentials',
    area: 'Authentication & Users',
    records: `${store.users.length} portal account records · 5 fields`,
    coverage: 'Full name, email, password hash, role (admin/researcher), and active/disabled (is_active) status synchronized with login, registration, and user management.',
  })
  return base
}

function workbookMetadata() {
  return {
    title: WORKBOOK_TITLE, kpis: workbookKpis(), sheets: liveWorkbookSheets(),
    formulas: workbookFormulas, sourceNotes: workbookSourceNotes, reconciliation: workbookReconciliation,
    sourceMeta: store.sourceMeta,
  }
}

function enrichProposal(p) {
  const owner = p.owner_id ? store.users.find(u => u.id === p.owner_id) : null
  const comp = store.compliance.find(c => c.proposal_id === p.id)
  return withProposalCalculations({
    ...p,
    owner_name: owner?.name ?? null,
    owner_email: owner?.email ?? null,
    kra: comp?.kra ?? null,
    iso: comp?.iso ?? null,
    pchrd_funded: comp?.pchrd_funded ?? null,
    lgu_policy_adopted: comp?.lgu_policy_adopted ?? null,
  })
}

function proposalById(id) {
  const p = store.proposals.find(item => item.id === id)
  return p ? enrichProposal(p) : null
}

function proposalInput(body) {
  return {
    title: text(body.title, 500), abstract: text(body.abstract, 12000),
    institution: text(body.institution, 180), investigator: text(body.investigator, 140),
    theme: text(body.theme, 220), ethics: ethicsStatuses.includes(body.ethics) ? body.ethics : 'In Review',
    objective: text(body.objective, 220), committee: text(body.committee, 100),
    initiative: text(body.initiative, 500), start_date: text(body.start_date, 10),
    target_date: text(body.target_date, 10), review_notes: text(body.review_notes, 5000),
    approved_budget: body.approved_budget === '' || body.approved_budget === null || body.approved_budget === undefined ? null : number(body.approved_budget),
    obligated_budget: body.obligated_budget === '' || body.obligated_budget === null || body.obligated_budget === undefined ? null : number(body.obligated_budget),
    disbursed_budget: body.disbursed_budget === '' || body.disbursed_budget === null || body.disbursed_budget === undefined ? null : number(body.disbursed_budget),
    risk_status: text(body.risk_status, 120),
  }
}

function validateProposal(input) {
  if (input.title.length < 8) return 'Enter a descriptive proposal title of at least 8 characters.'
  if (!input.institution || !input.investigator) return 'Institution and principal investigator are required.'
  const objective = store.objectives.find(o => `${o.code}: ${o.name}` === input.objective)
  if (!objective) return 'Select a valid strategic objective.'
  if (input.approved_budget !== null && input.approved_budget < 0) return 'Approved budget cannot be negative.'
  if (input.obligated_budget !== null && input.obligated_budget < 0) return 'Obligated amount cannot be negative.'
  if (input.disbursed_budget !== null && input.disbursed_budget < 0) return 'Disbursed amount cannot be negative.'
  return null
}

app.get('/api/meta', requireAuth, (req, res) => {
  const objectives = [...store.objectives].sort((a, b) => a.code.localeCompare(b.code))
  const institutions = [...new Set(store.researchers.map(r => r.institution).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  const themes = ['Disease management', 'Educational Management', 'Health informatics and digital health', 'Health promotion', 'Health security, emergency, and disaster risk management', 'Health systems strengthening towards UHC', 'Health technology and innovation', 'Health of vulnerable populations', 'Mental health', 'Nutrition and food security']
  const committees = [...store.committees]
    .sort((a, b) => a.committee.localeCompare(b.committee))
    .map(c => ({ committee: c.committee, name: c.name }))
  res.json({ objectives, institutions, themes, committees, statuses: proposalStatuses, ethicsStatuses })
})

app.get('/api/proposals', requireAuth, (req, res) => {
  const search = text(req.query.search, 150).toLowerCase()
  const filters = ['status', 'objective', 'committee', 'ethics', 'risk_status']
    .map(key => [key, text(req.query[key], 220)])
    .filter(([, val]) => Boolean(val))

  const matched = store.proposals
    .filter(p => {
      if (req.user.role !== 'admin' && p.owner_id !== req.user.id) return false
      if (search) {
        const hay = `${p.title} ${p.id} ${p.investigator} ${p.institution}`.toLowerCase()
        if (!hay.includes(search)) return false
      }
      for (const [col, val] of filters) {
        if (p[col] !== val) return false
      }
      return true
    })
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at) || a.id.localeCompare(b.id))
    .slice(0, 500)
    .map(enrichProposal)
  res.json({ proposals: matched })
})

app.get('/api/proposals/:id', requireAuth, (req, res) => {
  const proposal = proposalById(req.params.id)
  if (!proposal) return fail(res, 404, 'Proposal not found.')
  if (req.user.role !== 'admin' && proposal.owner_id !== req.user.id) return fail(res, 403, 'You can only view your own proposals.')
  res.json({ proposal })
})

app.post('/api/proposals', requireAuth, asyncRoute(async (req, res) => {
  const input = proposalInput(req.body)
  const error = validateProposal(input)
  if (error) return fail(res, 400, error)
  const status = req.user.role === 'admin' && proposalStatuses.includes(req.body.status) ? req.body.status : (req.body.status === 'Draft' ? 'Draft' : 'Proposed')
  if (status !== 'Draft' && input.abstract.length < 30) return fail(res, 400, 'Provide an abstract of at least 30 characters before submitting.')
  const objective = store.objectives.find(o => `${o.code}: ${o.name}` === input.objective)
  input.committee = objective.committee
  const id = nextProposalId()
  const timestamp = now()
  const ownerId = req.user.role === 'researcher' ? req.user.id : null
  if (req.user.role !== 'admin') Object.assign(input, {
    approved_budget: null, obligated_budget: null, disbursed_budget: null, risk_status: '', review_notes: '',
  })
  const created = {
    id,
    owner_id: ownerId,
    ...input,
    status,
    created_at: timestamp,
    updated_at: timestamp,
  }
  const syncResult = await runSheetOp(req, accessToken => sheetUpsertProposal(created, accessToken))
  store.proposals.push(created)
  logActivity(req.user.id, status === 'Draft' ? 'Saved proposal draft' : 'Submitted proposal', 'proposal', id, input.title)
  res.status(201).json({ proposal: proposalById(id), ...syncResult })
}))

app.patch('/api/proposals/:id', requireAuth, asyncRoute(async (req, res) => {
  const current = store.proposals.find(p => p.id === req.params.id)
  if (!current) return fail(res, 404, 'Proposal not found.')
  if (req.user.role !== 'admin' && current.owner_id !== req.user.id) return fail(res, 403, 'You can only edit your own proposals.')
  if (req.user.role !== 'admin' && !['Draft', 'Proposed'].includes(current.status)) {
    return fail(res, 403, 'This proposal is already under implementation or completed. Contact the administrator for changes.')
  }
  const input = proposalInput({ ...current, ...req.body })
  if (req.user.role !== 'admin') Object.assign(input, {
    approved_budget: current.approved_budget, obligated_budget: current.obligated_budget,
    disbursed_budget: current.disbursed_budget, risk_status: current.risk_status, review_notes: current.review_notes,
  })
  const error = validateProposal(input)
  if (error) return fail(res, 400, error)
  let status = current.status
  if (req.user.role === 'admin' && proposalStatuses.includes(req.body.status)) status = req.body.status
  if (req.user.role === 'researcher' && req.body.status === 'Proposed') status = 'Proposed'
  if (req.user.role === 'researcher' && req.body.status === 'Draft') status = 'Draft'
  if (status !== 'Draft' && input.abstract.length < 30) return fail(res, 400, 'Provide an abstract of at least 30 characters before submitting.')
  const objective = store.objectives.find(o => `${o.code}: ${o.name}` === input.objective)
  input.committee = objective.committee
  const updated = {
    ...current,
    ...input,
    status,
    updated_at: now(),
  }
  const syncResult = await runSheetOp(req, accessToken => sheetUpsertProposal(updated, accessToken))
  const prevStatus = current.status
  Object.assign(current, updated)
  const action = status !== prevStatus ? `Changed status to ${status}` : (status === 'Draft' ? 'Updated proposal draft' : 'Updated proposal')
  logActivity(req.user.id, action, 'proposal', current.id, input.title)
  res.json({ proposal: proposalById(current.id), ...syncResult })
}))

app.delete('/api/proposals/:id', requireAuth, asyncRoute(async (req, res) => {
  const index = store.proposals.findIndex(p => p.id === req.params.id)
  if (index === -1) return fail(res, 404, 'Proposal not found.')
  const proposal = store.proposals[index]
  if (req.user.role !== 'admin' && (proposal.owner_id !== req.user.id || proposal.status !== 'Draft')) {
    return fail(res, 403, 'Only your own draft proposals can be deleted.')
  }
  const syncResult = await runSheetOp(req, accessToken => sheetDeleteProposal(proposal.id, accessToken))
  store.proposals.splice(index, 1)
  for (const c of store.compliance) {
    if (c.proposal_id === proposal.id) c.proposal_id = null
  }
  logActivity(req.user.id, 'Deleted proposal', 'proposal', proposal.id, proposal.title)
  res.json({ ok: true, ...syncResult })
}))

app.get('/api/me/overview', requireAuth, (req, res) => {
  if (req.user.role === 'admin') return fail(res, 400, 'Use the administrator overview endpoint.')
  const proposals = store.proposals
    .filter(p => p.owner_id === req.user.id)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .map(withProposalCalculations)
  const profile = store.researchers.find(r => r.user_id === req.user.id) || null
  const activity = store.activityLog
    .filter(a => a.actor_id === req.user.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 8)
  res.json({ proposals, profile, activity })
})

app.get('/api/admin/overview', requireAuth, requireAdmin, (req, res) => {
  const all = store.proposals
  const totals = {
    proposals: all.length,
    institutions: new Set(all.map(p => p.institution)).size,
    awaiting_review: all.filter(p => p.status === 'Proposed').length,
    ongoing: all.filter(p => p.status === 'Ongoing').length,
    completed: all.filter(p => p.status === 'Completed').length,
    drafts: all.filter(p => p.status === 'Draft').length,
    approved_budget: all.reduce((s, p) => s + Number(p.approved_budget || 0), 0),
    obligated_budget: all.reduce((s, p) => s + Number(p.obligated_budget || 0), 0),
    disbursed_budget: all.reduce((s, p) => s + Number(p.disbursed_budget || 0), 0),
    high_delayed_risks: all.reduce((s, p) => s + (isHighRisk(p) ? 1 : 0), 0),
  }

  const countBy = (arr, key) => {
    const map = new Map()
    for (const item of arr) map.set(item[key], (map.get(item[key]) || 0) + 1)
    return [...map.entries()].map(([k, count]) => ({ [key]: k, count }))
  }

  const statusCounts = countBy(all, 'status')
  const ethicsCounts = countBy(all, 'ethics')
  const alignment = objectiveAnalytics()
  const institutions = countBy(all, 'institution')
    .sort((a, b) => b.count - a.count || a.institution.localeCompare(b.institution))
    .slice(0, 7)
  const recentProposals = [...all]
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at) || a.id.localeCompare(b.id))
    .slice(0, 6)
    .map(p => {
      const owner = p.owner_id ? store.users.find(u => u.id === p.owner_id) : null
      return { ...p, owner_name: owner?.name ?? null }
    })
  const activity = [...store.activityLog]
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
    .slice(0, 8)
    .map(a => {
      const actor = a.actor_id ? store.users.find(u => u.id === a.actor_id) : null
      return { ...a, actor_name: actor?.name ?? null }
    })
  const userCounts = {
    total: store.users.length,
    researchers: store.users.filter(u => u.role === 'researcher').length,
    active: store.users.filter(u => u.status === 'active').length,
  }
  const researcherCount = store.researchers.length
  const compliance = {
    total: store.compliance.length,
    pchrd: store.compliance.filter(c => c.pchrd_funded === 'Yes').length,
    lgu: store.compliance.filter(c => c.lgu_policy_adopted === 'Yes').length,
  }
  res.json({
    totals, statusCounts, ethicsCounts, alignment, institutions, recentProposals, activity,
    users: userCounts, researchers: researcherCount, compliance,
    workbook: { ...workbookMetadata(), committees: committeeAnalytics() },
  })
})

app.get('/api/admin/plan', requireAuth, requireAdmin, (req, res) => {
  res.json({
    alignment: objectiveAnalytics(), committees: committeeAnalytics(),
    workbook: workbookMetadata(),
  })
})

app.get('/api/admin/researchers', requireAuth, requireAdmin, (req, res) => {
  const researchers = [...store.researchers]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(r => {
      const u = r.user_id ? store.users.find(user => user.id === r.user_id) : null
      return {
        ...r,
        account_email: u?.email ?? null,
        account_status: u?.status ?? null,
        proposal_count: store.proposals.filter(p => p.investigator === r.name).length,
      }
    })
  res.json({ researchers })
})

app.post('/api/admin/researchers', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const name = text(req.body.name, 140)
  const institution = text(req.body.institution, 180)
  if (name.length < 3 || !institution) return fail(res, 400, 'Researcher name and institution are required.')
  const id = nextResearcherId()
  const timestamp = now()
  const researcher = {
    id,
    user_id: null,
    name,
    institution,
    degree: text(req.body.degree, 80),
    specialization: text(req.body.specialization, 300),
    citations: number(req.body.citations),
    h_index: number(req.body.h_index),
    email: text(req.body.email, 180),
    created_at: timestamp,
    updated_at: timestamp,
  }
  const syncResult = await runSheetOp(req, accessToken => sheetUpsertResearcher(researcher, accessToken))
  store.researchers.push(researcher)
  logActivity(req.user.id, 'Added researcher', 'researcher', id, name)
  res.status(201).json({ researcher: { ...researcher }, ...syncResult })
}))

app.patch('/api/admin/researchers/:id', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const current = store.researchers.find(r => r.id === req.params.id)
  if (!current) return fail(res, 404, 'Researcher record not found.')
  const name = text(req.body.name ?? current.name, 140)
  const institution = text(req.body.institution ?? current.institution, 180)
  if (name.length < 3 || !institution) return fail(res, 400, 'Researcher name and institution are required.')
  const updated = {
    ...current,
    name,
    institution,
    degree: text(req.body.degree ?? current.degree, 80),
    specialization: text(req.body.specialization ?? current.specialization, 300),
    citations: number(req.body.citations ?? current.citations),
    h_index: number(req.body.h_index ?? current.h_index),
    email: text(req.body.email ?? current.email, 180),
    updated_at: now(),
  }
  const syncResult = await runSheetOp(req, accessToken => sheetUpsertResearcher(updated, accessToken))
  Object.assign(current, updated)
  logActivity(req.user.id, 'Updated researcher', 'researcher', current.id, name)
  res.json({ researcher: { ...current }, ...syncResult })
}))

app.delete('/api/admin/researchers/:id', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const index = store.researchers.findIndex(r => r.id === req.params.id)
  if (index === -1) return fail(res, 404, 'Researcher record not found.')
  const current = store.researchers[index]
  const syncResult = await runSheetOp(req, accessToken => sheetDeleteResearcher(current.id, accessToken))
  store.researchers.splice(index, 1)
  logActivity(req.user.id, 'Deleted researcher', 'researcher', current.id, current.name)
  res.json({ ok: true, ...syncResult })
}))

app.get('/api/admin/compliance', requireAuth, requireAdmin, (req, res) => {
  const records = [...store.compliance]
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at) || a.id - b.id)
    .map(c => {
      const p = c.proposal_id ? store.proposals.find(item => item.id === c.proposal_id) : null
      return {
        ...c,
        title: p?.title ?? null,
        investigator: p?.investigator ?? null,
        institution: p?.institution ?? null,
      }
    })
  const proposals = [...store.proposals]
    .sort((a, b) => a.title.localeCompare(b.title))
    .map(({ id, title }) => ({ id, title }))
  res.json({ records, proposals, workbook: { kpis: workbookKpis() } })
})

app.post('/api/admin/compliance', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const proposalId = text(req.body.proposal_id, 60) || null
  if (proposalId && !store.proposals.some(p => p.id === proposalId)) return fail(res, 400, 'Select a valid proposal.')
  if (proposalId && store.compliance.some(c => c.proposal_id === proposalId)) return fail(res, 409, 'This proposal already has a compliance record.')
  const record = {
    id: nextComplianceIdValue(),
    sheet_row: null,
    proposal_id: proposalId,
    source_project_id: proposalId || '',
    kra: text(req.body.kra, 100),
    iso: text(req.body.iso, 180),
    pchrd_funded: req.body.pchrd_funded === 'Yes' ? 'Yes' : 'No',
    lgu_policy_adopted: req.body.lgu_policy_adopted === 'Yes' ? 'Yes' : 'No',
    updated_at: now(),
  }
  const syncResult = await runSheetOp(req, async accessToken => {
    record.sheet_row = await sheetUpsertCompliance(record, accessToken)
  })
  store.compliance.push(record)
  logActivity(req.user.id, 'Added compliance record', 'compliance', record.id, proposalId || 'Unlinked record')
  res.status(201).json({ record: { ...record }, ...syncResult })
}))

app.patch('/api/admin/compliance/:id', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const current = store.compliance.find(c => c.id === Number(req.params.id))
  if (!current) return fail(res, 404, 'Compliance record not found.')
  const proposalId = text(req.body.proposal_id ?? current.proposal_id, 60) || null
  if (proposalId && !store.proposals.some(p => p.id === proposalId)) return fail(res, 400, 'Select a valid proposal.')
  const duplicate = proposalId && store.compliance.some(c => c.proposal_id === proposalId && c.id !== current.id)
  if (duplicate) return fail(res, 409, 'This proposal already has a compliance record.')
  const updated = {
    ...current,
    proposal_id: proposalId,
    source_project_id: proposalId || current.source_project_id || '',
    kra: text(req.body.kra ?? current.kra, 100),
    iso: text(req.body.iso ?? current.iso, 180),
    pchrd_funded: (req.body.pchrd_funded ?? current.pchrd_funded) === 'Yes' ? 'Yes' : 'No',
    lgu_policy_adopted: (req.body.lgu_policy_adopted ?? current.lgu_policy_adopted) === 'Yes' ? 'Yes' : 'No',
    updated_at: now(),
  }
  const syncResult = await runSheetOp(req, async accessToken => {
    updated.sheet_row = await sheetUpsertCompliance(updated, accessToken)
  })
  Object.assign(current, updated)
  logActivity(req.user.id, 'Updated compliance record', 'compliance', current.id, proposalId || 'Unlinked record')
  res.json({ record: { ...current }, ...syncResult })
}))

app.delete('/api/admin/compliance/:id', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const index = store.compliance.findIndex(c => c.id === Number(req.params.id))
  if (index === -1) return fail(res, 404, 'Compliance record not found.')
  const current = store.compliance[index]
  const syncResult = await runSheetOp(req, accessToken => sheetDeleteCompliance(current, accessToken))
  store.compliance.splice(index, 1)
  logActivity(req.user.id, 'Deleted compliance record', 'compliance', current.id, current.proposal_id || current.kra || 'Compliance record')
  res.json({ ok: true, ...syncResult })
}))

app.patch('/api/admin/objectives/:code', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const current = store.objectives.find(o => o.code === req.params.code)
  if (!current) return fail(res, 404, 'Strategic objective not found.')
  const name = text(req.body.name ?? current.name, 180)
  const committee = text(req.body.committee ?? current.committee, 100)
  if (!name || !committee) return fail(res, 400, 'Objective name and committee are required.')
  const timestamp = now()
  const oldLabel = `${current.code}: ${current.name}`
  const newLabel = `${current.code}: ${name}`
  const updated = {
    ...current,
    name,
    committee,
    planned: Math.max(0, number(req.body.planned ?? current.planned)),
    benchmark: Math.max(0, number(req.body.benchmark ?? current.benchmark)),
    focus: text(req.body.focus ?? current.focus, 500),
    updated_at: timestamp,
  }
  const affectedProposals = store.proposals
    .filter(p => p.objective === oldLabel)
    .map(p => ({ ...p, objective: newLabel, committee, updated_at: timestamp }))

  const syncResult = await runSheetOp(req, async accessToken => {
    await sheetUpdatePlanRow(updated.code, newLabel, updated.committee, updated.planned, updated.benchmark, updated.focus, accessToken)
    for (const p of affectedProposals) {
      await sheetUpsertProposal(p, accessToken)
    }
  })

  Object.assign(current, updated)
  for (const p of store.proposals) {
    if (p.objective === oldLabel) {
      p.objective = newLabel
      p.committee = committee
      p.updated_at = timestamp
    }
  }
  logActivity(req.user.id, 'Updated strategic objective', 'objective', current.code, name)
  res.json({ objective: { ...current }, ...syncResult })
}))

app.patch('/api/admin/committees/:code', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const current = store.committees.find(c => c.code === req.params.code)
  if (!current) return fail(res, 404, 'Committee benchmark not found.')
  const name = text(req.body.name ?? current.name, 180)
  if (!name) return fail(res, 400, 'Committee name is required.')
  const updated = {
    ...current,
    name,
    planned: Math.max(0, number(req.body.planned ?? current.planned)),
    benchmark: Math.max(0, number(req.body.benchmark ?? current.benchmark)),
    high_risks: Math.max(0, number(req.body.high_risks ?? current.high_risks)),
    focus: text(req.body.focus ?? current.focus, 500),
    updated_at: now(),
  }
  const syncResult = await runSheetOp(req, accessToken =>
    sheetUpdatePlanRow(updated.code, `Committee Benchmark: ${updated.committee}`, updated.committee, updated.planned, updated.benchmark, updated.focus, accessToken)
  )
  Object.assign(current, updated)
  logActivity(req.user.id, 'Updated committee benchmark', 'committee', current.code, name)
  res.json({ committee: committeeAnalytics().find(item => item.code === current.code), ...syncResult })
}))

app.get('/api/admin/users', requireAuth, requireAdmin, (req, res) => {
  const users = [...store.users]
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.name.localeCompare(b.name))
    .map(u => ({
      id: u.id, email: u.email, name: u.name, institution: u.institution,
      role: u.role, status: u.status, created_at: u.created_at, updated_at: u.updated_at,
      proposal_count: store.proposals.filter(p => p.owner_id === u.id).length,
    }))
  res.json({ users })
})

app.post('/api/admin/users', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const name = text(req.body.name, 120)
  const email = text(req.body.email, 180).toLowerCase()
  const institution = text(req.body.institution, 180)
  const role = roles.includes(req.body.role) ? req.body.role : 'researcher'
  if (name.length < 3 || !institution || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 400, 'Enter a valid name, email, and institution.')
  if (!validatePassword(req.body.password)) return fail(res, 400, 'Use at least 8 characters with uppercase, lowercase, and a number.')
  if (store.users.some(u => u.email.toLowerCase() === email)) return fail(res, 409, 'An account with this email already exists.')
  const timestamp = now()
  const user = {
    id: nextUserIdValue(),
    email,
    password_hash: bcrypt.hashSync(req.body.password, 10),
    name,
    institution,
    role,
    status: 'active',
    created_at: timestamp,
    updated_at: timestamp,
  }
  const researcher = role === 'researcher' ? {
    id: nextResearcherId(),
    user_id: user.id,
    name,
    institution,
    degree: '',
    specialization: '',
    citations: 0,
    h_index: 0,
    email,
    created_at: timestamp,
    updated_at: timestamp,
  } : null

  const syncResult = await runSheetOp(req, async accessToken => {
    await sheetUpsertCredential(user, accessToken)
    if (researcher) await sheetUpsertResearcher(researcher, accessToken)
  })

  store.users.push(user)
  if (researcher) store.researchers.push(researcher)
  logActivity(req.user.id, 'Created user account', 'user', user.id, `${name} · ${role}`)
  res.status(201).json({ user: publicUser(user), ...syncResult })
}))

app.patch('/api/admin/users/:id', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const current = store.users.find(u => u.id === Number(req.params.id))
  if (!current) return fail(res, 404, 'User account not found.')
  const role = roles.includes(req.body.role) ? req.body.role : current.role
  const status = ['active', 'disabled'].includes(req.body.status) ? req.body.status : current.status
  if (current.id === req.user.id && (role !== 'admin' || status !== 'active')) return fail(res, 400, 'You cannot demote or disable your own administrator account.')
  if (current.role === 'admin' && (role !== 'admin' || status !== 'active')) {
    const activeAdmins = store.users.filter(u => u.role === 'admin' && u.status === 'active').length
    if (activeAdmins <= 1) return fail(res, 400, 'The system must retain at least one active administrator.')
  }
  const name = text(req.body.name ?? current.name, 120)
  const institution = text(req.body.institution ?? current.institution, 180)
  if (name.length < 3 || !institution) return fail(res, 400, 'Name and institution are required.')
  if (req.body.password && !validatePassword(req.body.password)) return fail(res, 400, 'The new password does not meet the requirements.')
  const passwordHash = req.body.password ? bcrypt.hashSync(req.body.password, 10) : current.password_hash
  const timestamp = now()
  const updatedUser = {
    ...current,
    name, institution, role, status, password_hash: passwordHash, updated_at: timestamp,
  }

  const syncResult = await runSheetOp(req, accessToken => sheetUpsertCredential(updatedUser, accessToken))

  Object.assign(current, updatedUser)
  const linkedProfile = store.researchers.find(r => r.user_id === current.id)
  if (role === 'researcher') {
    const profile = linkedProfile || store.researchers.find(r => r.email === current.email && r.user_id === null)
    if (profile) {
      Object.assign(profile, {
        user_id: current.id, name, institution, email: current.email, updated_at: timestamp,
      })
    } else {
      store.researchers.push({
        id: nextResearcherId(), user_id: current.id, name, institution,
        degree: '', specialization: '', citations: 0, h_index: 0,
        email: current.email, created_at: timestamp, updated_at: timestamp,
      })
    }
  } else if (linkedProfile) {
    Object.assign(linkedProfile, { user_id: null, name, institution, updated_at: timestamp })
  }
  if (status === 'disabled' || req.body.password) removeSessionsForUser(current.id)
  logActivity(req.user.id, 'Updated user account', 'user', current.id, `${name} · ${role} · ${status}`)
  res.json({ user: publicUser(current), ...syncResult })
}))

app.delete('/api/admin/users/:id', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const index = store.users.findIndex(u => u.id === Number(req.params.id))
  if (index === -1) return fail(res, 404, 'User account not found.')
  const current = store.users[index]
  if (current.id === req.user.id) return fail(res, 400, 'You cannot delete your own administrator account.')
  if (current.role === 'admin' && current.status === 'active') {
    const activeAdmins = store.users.filter(u => u.role === 'admin' && u.status === 'active').length
    if (activeAdmins <= 1) return fail(res, 400, 'The system must retain at least one active administrator.')
  }
  const syncResult = await runSheetOp(req, accessToken => sheetDeleteCredential(current.email, accessToken))
  store.users.splice(index, 1)
  removeSessionsForUser(current.id)
  for (const r of store.researchers) {
    if (r.user_id === current.id) r.user_id = null
  }
  logActivity(req.user.id, 'Deleted user account', 'user', current.id, current.email)
  res.json({ ok: true, ...syncResult })
}))

app.get('/api/admin/activity', requireAuth, requireAdmin, (req, res) => {
  const activity = [...store.activityLog]
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
    .slice(0, 250)
    .map(a => {
      const actor = a.actor_id ? store.users.find(u => u.id === a.actor_id) : null
      return { ...a, actor_name: actor?.name ?? null, actor_email: actor?.email ?? null }
    })
  res.json({ activity })
})

app.post('/api/admin/sync-sheets', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const meta = await syncFromSheets({ preserveSessions: true, accessToken: googleToken(req) })
  logActivity(req.user.id, 'Synced Google Sheets database', 'system', meta.sheetId, `Reloaded ${store.proposals.length} proposals, ${store.researchers.length} researchers, ${store.compliance.length} compliance rows, and ${store.users.length} accounts from all 8 sheets.`)
  res.json({ ok: true, source: meta, counts: { proposals: store.proposals.length, researchers: store.researchers.length, compliance: store.compliance.length, users: store.users.length } })
}))

app.use('/api', (req, res) => fail(res, 404, 'API endpoint not found.'))

const dist = path.resolve(here, '../dist')
if (fs.existsSync(dist)) {
  app.use(express.static(dist))
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next()
    res.sendFile(path.join(dist, 'index.html'))
  })
}

app.use((error, req, res, next) => {
  console.error(error)
  if (res.headersSent) return next(error)
  if (error.type === 'entity.parse.failed') return fail(res, 400, 'The request body contains invalid JSON.')
  if (error.status && error.status >= 400 && error.status < 500) {
    return fail(res, error.status, error.message, undefined, error.code)
  }
  fail(res, 500, error.message || 'The server could not complete the request. Please try again.')
})

await initStore()
app.listen(port, '0.0.0.0', () => console.log(`MinSU CMI API listening on http://0.0.0.0:${port}`))
