import express from 'express'
import bcrypt from 'bcryptjs'
import crypto from 'node:crypto'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { db, now, logActivity, nextProposalId, nextResearcherId } from './db.js'
import { workbookFormulas, workbookSheets, workbookSourceNotes, workbookReconciliation, WORKBOOK_TITLE } from '../src/data/workbook.js'

const app = express()
const port = Number(process.env.PORT || 5174)
const here = path.dirname(fileURLToPath(import.meta.url))
const SESSION_COOKIE = 'cmi_session'
const SESSION_DAYS = 7
const proposalStatuses = ['Draft', 'Proposed', 'Ongoing', 'Completed', 'Terminated']
const ethicsStatuses = ['Cleared', 'In Review', 'Exempted']
const roles = ['admin', 'researcher']

app.disable('x-powered-by')
app.use(express.json({ limit: '150kb' }))
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  next()
})

const asyncRoute = handler => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next)
const text = (value, max = 5000) => String(value ?? '').trim().slice(0, max)
const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback
const fail = (res, status, message, fields) => res.status(status).json({ error: message, fields })
const hashToken = token => crypto.createHash('sha256').update(token).digest('hex')
const publicUser = user => user ? ({
  id: user.id, email: user.email, name: user.name, institution: user.institution,
  role: user.role, status: user.status, createdAt: user.created_at,
}) : null

function validatePassword(password) {
  return typeof password === 'string' && password.length >= 8 && password.length <= 128
    && /[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password)
}

function sessionCookieOptions(includeLifetime = false) {
  // Arena's cross-site preview frame requires CHIPS when third-party cookies are blocked.
  // Keep the stricter Lax policy for ordinary top-level deployments.
  const embedded = process.env.CMI_EMBEDDED_PREVIEW === 'true'
  return {
    httpOnly: true,
    sameSite: embedded ? 'none' : 'lax',
    secure: embedded || process.env.COOKIE_SECURE === 'true',
    ...(embedded ? { partitioned: true } : {}),
    path: '/',
    ...(includeLifetime ? { maxAge: SESSION_DAYS * 86400000 } : {}),
  }
}

function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString('base64url')
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString()
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .run(hashToken(token), userId, expires, now())
  // Also remove a legacy unpartitioned preview cookie before issuing its replacement.
  if (process.env.CMI_EMBEDDED_PREVIEW === 'true') {
    res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'lax', secure: true, path: '/' })
  }
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions(true))
}

function currentUser(req) {
  const token = req.headers.cookie?.split(';').map(part => part.trim())
    .find(part => part.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1)
  if (!token) return null
  let decoded
  try { decoded = decodeURIComponent(token) } catch { return null }
  const session = db.prepare(`SELECT u.*, s.token_hash, s.expires_at FROM sessions s
    JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`).get(hashToken(decoded))
  if (!session) return null
  if (session.expires_at <= now() || session.status !== 'active') {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(session.token_hash)
    return null
  }
  return session
}

function requireAuth(req, res, next) {
  const user = currentUser(req)
  if (!user) return fail(res, 401, 'Please sign in to continue.')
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

app.get('/api/health', (req, res) => res.json({ ok: true, service: 'MinSU CMI API', time: now() }))

app.post('/api/auth/register', authRateLimit, asyncRoute(async (req, res) => {
  const name = text(req.body.name, 120)
  const email = text(req.body.email, 180).toLowerCase()
  const institution = text(req.body.institution, 180)
  if (name.length < 3) return fail(res, 400, 'Enter your full name.', { name: 'Full name is required.' })
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 400, 'Enter a valid email address.', { email: 'Invalid email address.' })
  if (institution.length < 2) return fail(res, 400, 'Select or enter your institution.', { institution: 'Institution is required.' })
  if (!validatePassword(req.body.password)) return fail(res, 400, 'Use at least 8 characters with uppercase, lowercase, and a number.', { password: 'Password does not meet the requirements.' })
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) return fail(res, 409, 'An account with this email already exists.', { email: 'Email is already registered.' })

  const timestamp = now()
  const result = db.transaction(() => {
    const user = db.prepare(`INSERT INTO users (email, password_hash, name, institution, role, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'researcher', 'active', ?, ?)`)
      .run(email, bcrypt.hashSync(req.body.password, 12), name, institution, timestamp, timestamp)
    const researcherId = nextResearcherId()
    db.prepare(`INSERT INTO researchers (id, user_id, name, institution, email, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(researcherId, user.lastInsertRowid, name, institution, email, timestamp, timestamp)
    logActivity(user.lastInsertRowid, 'Registered account', 'user', user.lastInsertRowid, `${name} joined as a researcher.`)
    return user
  })()
  createSession(res, result.lastInsertRowid)
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid)
  res.status(201).json({ user: publicUser(user) })
}))

app.post('/api/auth/login', authRateLimit, asyncRoute(async (req, res) => {
  const email = text(req.body.email, 180).toLowerCase()
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email)
  if (!user || !await bcrypt.compare(String(req.body.password || ''), user.password_hash)) {
    return fail(res, 401, 'The email or password is incorrect.')
  }
  if (user.status !== 'active') return fail(res, 403, 'This account has been disabled. Contact the CMI administrator.')
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id)
  createSession(res, user.id)
  logActivity(user.id, 'Signed in', 'session', user.id, 'Account signed in successfully.')
  res.json({ user: publicUser(user) })
}))

app.get('/api/auth/me', (req, res) => res.json({ user: publicUser(currentUser(req)) }))
app.post('/api/auth/logout', (req, res) => {
  const user = currentUser(req)
  if (user) {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id)
    logActivity(user.id, 'Signed out', 'session', user.id, 'Account signed out.')
  }
  res.clearCookie(SESSION_COOKIE, sessionCookieOptions())
  res.json({ ok: true })
})

app.post('/api/auth/change-password', requireAuth, asyncRoute(async (req, res) => {
  if (!await bcrypt.compare(String(req.body.current_password || ''), req.user.password_hash)) {
    return fail(res, 400, 'Your current password is incorrect.')
  }
  if (!validatePassword(req.body.new_password)) return fail(res, 400, 'Use at least 8 characters with uppercase, lowercase, and a number.')
  if (req.body.current_password === req.body.new_password) return fail(res, 400, 'Choose a new password that differs from the current one.')
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
    .run(bcrypt.hashSync(req.body.new_password, 12), now(), req.user.id)
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.user.id)
  createSession(res, req.user.id)
  logActivity(req.user.id, 'Changed account password', 'user', req.user.id, 'Password updated; previous sessions were signed out.')
  res.json({ ok: true })
}))

app.patch('/api/me/profile', requireAuth, (req, res) => {
  if (req.user.role !== 'researcher') return fail(res, 400, 'Administrator accounts do not have researcher directory profiles.')
  const profile = db.prepare('SELECT * FROM researchers WHERE user_id = ?').get(req.user.id)
  if (!profile) return fail(res, 404, 'Researcher profile not found.')
  db.prepare('UPDATE researchers SET degree = ?, specialization = ?, updated_at = ? WHERE id = ?')
    .run(text(req.body.degree ?? profile.degree, 80), text(req.body.specialization ?? profile.specialization, 300), now(), profile.id)
  logActivity(req.user.id, 'Updated researcher profile', 'researcher', profile.id, 'Updated degree or specialization.')
  res.json({ profile: db.prepare('SELECT * FROM researchers WHERE id = ?').get(profile.id) })
})

app.get('/api/public/overview', (req, res) => {
  const totals = db.prepare(`SELECT COUNT(*) AS proposals,
    COUNT(DISTINCT institution) AS institutions,
    SUM(CASE WHEN status = 'Ongoing' THEN 1 ELSE 0 END) AS ongoing,
    SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed
    FROM proposals WHERE status != 'Draft'`).get()
  const researcherCount = db.prepare('SELECT COUNT(*) AS count FROM researchers').get().count
  const featured = db.prepare(`SELECT id, title, abstract, institution, investigator, theme, status, objective, committee
    FROM proposals WHERE status = 'Completed' ORDER BY updated_at DESC, id LIMIT 6`).all()
  const objectives = db.prepare(`SELECT o.code, o.name, o.committee, o.focus, COUNT(p.id) AS current
    FROM objectives o LEFT JOIN proposals p ON p.objective = o.code || ': ' || o.name AND p.status != 'Draft'
    GROUP BY o.code ORDER BY o.code`).all()
  res.json({ ...totals, researchers: researcherCount, objectives: objectives.length, featured, alignment: objectives })
})

app.get('/api/public/proposals', (req, res) => {
  const search = text(req.query.search, 150)
  const objective = text(req.query.objective, 180)
  const institution = text(req.query.institution, 180)
  const conditions = ["status != 'Draft'"]
  const params = []
  if (search) {
    conditions.push('(title LIKE ? OR abstract LIKE ? OR investigator LIKE ? OR id LIKE ?)')
    const query = `%${search}%`; params.push(query, query, query, query)
  }
  if (objective) { conditions.push('objective = ?'); params.push(objective) }
  if (institution) { conditions.push('institution = ?'); params.push(institution) }
  const proposals = db.prepare(`SELECT id, title, abstract, institution, investigator, theme, status, objective, committee
    FROM proposals WHERE ${conditions.join(' AND ')} ORDER BY updated_at DESC, title LIMIT 100`).all(...params)
  const institutions = db.prepare("SELECT DISTINCT institution FROM proposals WHERE status != 'Draft' ORDER BY institution").all().map(row => row.institution)
  res.json({ proposals, institutions })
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
const highRiskCondition = "(LOWER(p.risk_status) LIKE '%high%' OR LOWER(p.risk_status) LIKE '%delayed%')"

function objectiveAnalytics() {
  return db.prepare(`SELECT o.*, COUNT(p.id) AS current,
    COALESCE(SUM(p.approved_budget), 0) AS approved_budget,
    COALESCE(SUM(p.obligated_budget), 0) AS obligated_budget,
    COALESCE(SUM(p.disbursed_budget), 0) AS disbursed_budget,
    COALESCE(SUM(CASE WHEN ${highRiskCondition} THEN 1 ELSE 0 END), 0) AS actual_high_risks
    FROM objectives o LEFT JOIN proposals p ON p.objective = o.code || ': ' || o.name
    GROUP BY o.code ORDER BY o.code`).all().map(row => ({ ...row, bur: bur(row) }))
}

function committeeAnalytics() {
  return db.prepare(`SELECT c.*, COUNT(p.id) AS current,
    COALESCE(SUM(p.approved_budget), 0) AS approved_budget,
    COALESCE(SUM(p.obligated_budget), 0) AS obligated_budget,
    COALESCE(SUM(p.disbursed_budget), 0) AS disbursed_budget,
    COALESCE(SUM(CASE WHEN ${highRiskCondition} THEN 1 ELSE 0 END), 0) AS actual_high_risks
    FROM committees c LEFT JOIN proposals p ON p.committee = c.committee
    GROUP BY c.code ORDER BY c.code`).all().map(row => ({ ...row, bur: bur(row) }))
}

function workbookKpis() {
  const values = db.prepare(`SELECT COUNT(*) AS total,
    SUM(CASE WHEN id != '' AND objective != '' THEN 1 ELSE 0 END) AS linked_proposals,
    COALESCE(SUM(approved_budget), 0) AS approved_budget,
    COALESCE(SUM(obligated_budget), 0) AS obligated_budget,
    COALESCE(SUM(disbursed_budget), 0) AS disbursed_budget,
    COALESCE(SUM(CASE WHEN ${highRiskCondition} THEN 1 ELSE 0 END), 0) AS high_delayed_risks,
    SUM(CASE WHEN ethics = 'Cleared' THEN 1 ELSE 0 END) AS ethics_cleared FROM proposals p`).get()
  // Calc!B8 and the dashboard lookup deliberately reproduce the workbook's E2:E50
  // range (49 data rows). The full-table count is exposed separately, never hidden.
  const lgu = db.prepare("SELECT COUNT(*) AS count FROM (SELECT lgu_policy_adopted FROM compliance ORDER BY id LIMIT 49) WHERE lgu_policy_adopted IN ('Yes', 'Adopted')").get().count
  const lguAll = db.prepare("SELECT COUNT(*) AS count FROM compliance WHERE lgu_policy_adopted IN ('Yes', 'Adopted')").get().count
  return {
    linked_proposals: values.linked_proposals || 0,
    approved_budget: values.approved_budget,
    obligated_budget: values.obligated_budget,
    disbursed_budget: values.disbursed_budget,
    overall_bur: bur(values),
    high_delayed_risks: values.high_delayed_risks || 0,
    ethics_cleared_pct: values.total ? (values.ethics_cleared || 0) / values.total : 0,
    lgu_policy_adopted_count: lgu,
    lgu_policy_adopted_all_count: lguAll,
    lgu_kpi_source_range: 'First 49 compliance data rows (E2:E50)',
  }
}

function workbookMetadata() {
  return { title: WORKBOOK_TITLE, kpis: workbookKpis(), sheets: workbookSheets,
    formulas: workbookFormulas, sourceNotes: workbookSourceNotes, reconciliation: workbookReconciliation }
}

function proposalById(id) {
  return withProposalCalculations(db.prepare(`SELECT p.*, u.name AS owner_name, u.email AS owner_email,
    c.kra, c.iso, c.pchrd_funded, c.lgu_policy_adopted
    FROM proposals p LEFT JOIN users u ON u.id = p.owner_id
    LEFT JOIN compliance c ON c.proposal_id = p.id WHERE p.id = ?`).get(id))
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
  const objective = db.prepare('SELECT * FROM objectives WHERE code || \': \' || name = ?').get(input.objective)
  if (!objective) return 'Select a valid strategic objective.'
  if (input.approved_budget !== null && input.approved_budget < 0) return 'Approved budget cannot be negative.'
  if (input.obligated_budget !== null && input.obligated_budget < 0) return 'Obligated amount cannot be negative.'
  if (input.disbursed_budget !== null && input.disbursed_budget < 0) return 'Disbursed amount cannot be negative.'
  return null
}

app.get('/api/meta', requireAuth, (req, res) => {
  const objectives = db.prepare('SELECT * FROM objectives ORDER BY code').all()
  const institutions = db.prepare("SELECT DISTINCT institution FROM researchers WHERE institution != '' ORDER BY institution").all().map(row => row.institution)
  const themes = ['Disease management', 'Educational Management', 'Health informatics and digital health', 'Health promotion', 'Health security, emergency, and disaster risk management', 'Health systems strengthening towards UHC', 'Health technology and innovation', 'Health of vulnerable populations', 'Mental health', 'Nutrition and food security']
  const committees = db.prepare('SELECT committee, name FROM committees ORDER BY committee').all()
  res.json({ objectives, institutions, themes, committees, statuses: proposalStatuses, ethicsStatuses })
})

app.get('/api/proposals', requireAuth, (req, res) => {
  const conditions = []
  const params = []
  if (req.user.role !== 'admin') { conditions.push('p.owner_id = ?'); params.push(req.user.id) }
  const search = text(req.query.search, 150)
  if (search) {
    conditions.push('(p.title LIKE ? OR p.id LIKE ? OR p.investigator LIKE ? OR p.institution LIKE ?)')
    const query = `%${search}%`; params.push(query, query, query, query)
  }
  for (const [query, column] of [['status', 'status'], ['objective', 'objective'], ['committee', 'committee'], ['ethics', 'ethics'], ['risk_status', 'risk_status']]) {
    const value = text(req.query[query], 220)
    if (value) { conditions.push(`p.${column} = ?`); params.push(value) }
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  const proposals = db.prepare(`SELECT p.*, u.name AS owner_name, u.email AS owner_email,
    c.kra, c.iso, c.pchrd_funded, c.lgu_policy_adopted FROM proposals p
    LEFT JOIN users u ON u.id = p.owner_id LEFT JOIN compliance c ON c.proposal_id = p.id
    ${where} ORDER BY p.updated_at DESC, p.id LIMIT 500`).all(...params)
  res.json({ proposals: proposals.map(withProposalCalculations) })
})

app.get('/api/proposals/:id', requireAuth, (req, res) => {
  const proposal = proposalById(req.params.id)
  if (!proposal) return fail(res, 404, 'Proposal not found.')
  if (req.user.role !== 'admin' && proposal.owner_id !== req.user.id) return fail(res, 403, 'You can only view your own proposals.')
  res.json({ proposal })
})

app.post('/api/proposals', requireAuth, (req, res) => {
  const input = proposalInput(req.body)
  const error = validateProposal(input)
  if (error) return fail(res, 400, error)
  const status = req.user.role === 'admin' && proposalStatuses.includes(req.body.status) ? req.body.status : (req.body.status === 'Draft' ? 'Draft' : 'Proposed')
  if (status !== 'Draft' && input.abstract.length < 30) return fail(res, 400, 'Provide an abstract of at least 30 characters before submitting.')
  const objective = db.prepare('SELECT * FROM objectives WHERE code || \': \' || name = ?').get(input.objective)
  input.committee = objective.committee
  const id = nextProposalId()
  const timestamp = now()
  const ownerId = req.user.role === 'researcher' ? req.user.id : null
  if (req.user.role !== 'admin') Object.assign(input, {
    approved_budget: null, obligated_budget: null, disbursed_budget: null, risk_status: '', review_notes: '',
  })
  db.prepare(`INSERT INTO proposals (id, owner_id, title, abstract, institution, investigator, theme, ethics, status,
    objective, committee, initiative, approved_budget, obligated_budget, disbursed_budget, start_date, target_date, risk_status, review_notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, ownerId, input.title, input.abstract, input.institution, input.investigator, input.theme,
      input.ethics, status, input.objective, input.committee, input.initiative, input.approved_budget,
      input.obligated_budget, input.disbursed_budget, input.start_date, input.target_date, input.risk_status,
      input.review_notes, timestamp, timestamp)
  logActivity(req.user.id, status === 'Draft' ? 'Saved proposal draft' : 'Submitted proposal', 'proposal', id, input.title)
  res.status(201).json({ proposal: proposalById(id) })
})

app.patch('/api/proposals/:id', requireAuth, (req, res) => {
  const current = db.prepare('SELECT * FROM proposals WHERE id = ?').get(req.params.id)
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
  const objective = db.prepare('SELECT * FROM objectives WHERE code || \': \' || name = ?').get(input.objective)
  input.committee = objective.committee
  db.prepare(`UPDATE proposals SET title=?, abstract=?, institution=?, investigator=?, theme=?, ethics=?, status=?,
    objective=?, committee=?, initiative=?, approved_budget=?, obligated_budget=?, disbursed_budget=?, start_date=?, target_date=?, risk_status=?, review_notes=?, updated_at=? WHERE id=?`)
    .run(input.title, input.abstract, input.institution, input.investigator, input.theme, input.ethics, status,
      input.objective, input.committee, input.initiative, input.approved_budget, input.obligated_budget, input.disbursed_budget,
      input.start_date, input.target_date, input.risk_status, input.review_notes, now(), current.id)
  const action = status !== current.status ? `Changed status to ${status}` : (status === 'Draft' ? 'Updated proposal draft' : 'Updated proposal')
  logActivity(req.user.id, action, 'proposal', current.id, input.title)
  res.json({ proposal: proposalById(current.id) })
})

app.delete('/api/proposals/:id', requireAuth, (req, res) => {
  const proposal = db.prepare('SELECT * FROM proposals WHERE id = ?').get(req.params.id)
  if (!proposal) return fail(res, 404, 'Proposal not found.')
  if (req.user.role !== 'admin' && (proposal.owner_id !== req.user.id || proposal.status !== 'Draft')) {
    return fail(res, 403, 'Only your own draft proposals can be deleted.')
  }
  db.prepare('DELETE FROM proposals WHERE id = ?').run(proposal.id)
  logActivity(req.user.id, 'Deleted proposal', 'proposal', proposal.id, proposal.title)
  res.json({ ok: true })
})

app.get('/api/me/overview', requireAuth, (req, res) => {
  if (req.user.role === 'admin') return fail(res, 400, 'Use the administrator overview endpoint.')
  const proposals = db.prepare('SELECT * FROM proposals WHERE owner_id = ? ORDER BY updated_at DESC').all(req.user.id).map(withProposalCalculations)
  const profile = db.prepare('SELECT * FROM researchers WHERE user_id = ?').get(req.user.id)
  const activity = db.prepare('SELECT * FROM activity_log WHERE actor_id = ? ORDER BY created_at DESC LIMIT 8').all(req.user.id)
  res.json({ proposals, profile, activity })
})

app.get('/api/admin/overview', requireAuth, requireAdmin, (req, res) => {
  const totals = db.prepare(`SELECT COUNT(*) AS proposals, COUNT(DISTINCT institution) AS institutions,
    SUM(CASE WHEN status = 'Proposed' THEN 1 ELSE 0 END) AS awaiting_review,
    SUM(CASE WHEN status = 'Ongoing' THEN 1 ELSE 0 END) AS ongoing,
    SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed,
    SUM(CASE WHEN status = 'Draft' THEN 1 ELSE 0 END) AS drafts,
    COALESCE(SUM(approved_budget), 0) AS approved_budget,
    COALESCE(SUM(obligated_budget), 0) AS obligated_budget,
    COALESCE(SUM(disbursed_budget), 0) AS disbursed_budget,
    COALESCE(SUM(CASE WHEN ${highRiskCondition} THEN 1 ELSE 0 END), 0) AS high_delayed_risks FROM proposals p`).get()
  const statusCounts = db.prepare('SELECT status, COUNT(*) AS count FROM proposals GROUP BY status').all()
  const ethicsCounts = db.prepare('SELECT ethics, COUNT(*) AS count FROM proposals GROUP BY ethics').all()
  const alignment = objectiveAnalytics()
  const institutions = db.prepare(`SELECT institution, COUNT(*) AS count FROM proposals
    GROUP BY institution ORDER BY count DESC, institution LIMIT 7`).all()
  const recentProposals = db.prepare(`SELECT p.*, u.name AS owner_name FROM proposals p LEFT JOIN users u ON u.id = p.owner_id
    ORDER BY p.updated_at DESC, p.id LIMIT 6`).all()
  const activity = db.prepare(`SELECT a.*, u.name AS actor_name FROM activity_log a LEFT JOIN users u ON u.id = a.actor_id
    ORDER BY a.created_at DESC, a.id DESC LIMIT 8`).all()
  const userCounts = db.prepare(`SELECT COUNT(*) AS total, SUM(CASE WHEN role = 'researcher' THEN 1 ELSE 0 END) AS researchers,
    SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active FROM users`).get()
  const researcherCount = db.prepare('SELECT COUNT(*) AS count FROM researchers').get().count
  const compliance = db.prepare(`SELECT COUNT(*) AS total,
    SUM(CASE WHEN pchrd_funded = 'Yes' THEN 1 ELSE 0 END) AS pchrd,
    SUM(CASE WHEN lgu_policy_adopted = 'Yes' THEN 1 ELSE 0 END) AS lgu FROM compliance`).get()
  res.json({ totals, statusCounts, ethicsCounts, alignment, institutions, recentProposals, activity,
    users: userCounts, researchers: researcherCount, compliance,
    workbook: { ...workbookMetadata(), committees: committeeAnalytics() } })
})

app.get('/api/admin/plan', requireAuth, requireAdmin, (req, res) => {
  res.json({
    alignment: objectiveAnalytics(), committees: committeeAnalytics(),
    workbook: workbookMetadata(),
  })
})

app.get('/api/admin/researchers', requireAuth, requireAdmin, (req, res) => {
  const researchers = db.prepare(`SELECT r.*, u.email AS account_email, u.status AS account_status,
    (SELECT COUNT(*) FROM proposals p WHERE p.investigator = r.name) AS proposal_count
    FROM researchers r LEFT JOIN users u ON u.id = r.user_id ORDER BY r.name`).all()
  res.json({ researchers })
})

app.post('/api/admin/researchers', requireAuth, requireAdmin, (req, res) => {
  const name = text(req.body.name, 140)
  const institution = text(req.body.institution, 180)
  if (name.length < 3 || !institution) return fail(res, 400, 'Researcher name and institution are required.')
  const id = nextResearcherId()
  const timestamp = now()
  db.prepare(`INSERT INTO researchers (id, name, institution, degree, specialization, citations, h_index, email, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, name, institution, text(req.body.degree, 80),
    text(req.body.specialization, 300), number(req.body.citations), number(req.body.h_index), text(req.body.email, 180), timestamp, timestamp)
  logActivity(req.user.id, 'Added researcher', 'researcher', id, name)
  res.status(201).json({ researcher: db.prepare('SELECT * FROM researchers WHERE id = ?').get(id) })
})

app.patch('/api/admin/researchers/:id', requireAuth, requireAdmin, (req, res) => {
  const current = db.prepare('SELECT * FROM researchers WHERE id = ?').get(req.params.id)
  if (!current) return fail(res, 404, 'Researcher record not found.')
  const name = text(req.body.name ?? current.name, 140)
  const institution = text(req.body.institution ?? current.institution, 180)
  if (name.length < 3 || !institution) return fail(res, 400, 'Researcher name and institution are required.')
  db.prepare(`UPDATE researchers SET name=?, institution=?, degree=?, specialization=?, citations=?, h_index=?, email=?, updated_at=? WHERE id=?`)
    .run(name, institution, text(req.body.degree ?? current.degree, 80), text(req.body.specialization ?? current.specialization, 300),
      number(req.body.citations ?? current.citations), number(req.body.h_index ?? current.h_index),
      text(req.body.email ?? current.email, 180), now(), current.id)
  logActivity(req.user.id, 'Updated researcher', 'researcher', current.id, name)
  res.json({ researcher: db.prepare('SELECT * FROM researchers WHERE id = ?').get(current.id) })
})

app.get('/api/admin/compliance', requireAuth, requireAdmin, (req, res) => {
  const records = db.prepare(`SELECT c.*, p.title, p.investigator, p.institution FROM compliance c
    LEFT JOIN proposals p ON p.id = c.proposal_id ORDER BY c.updated_at DESC, c.id`).all()
  const proposals = db.prepare('SELECT id, title FROM proposals ORDER BY title').all()
  res.json({ records, proposals, workbook: { kpis: workbookKpis() } })
})

app.post('/api/admin/compliance', requireAuth, requireAdmin, (req, res) => {
  const proposalId = text(req.body.proposal_id, 60) || null
  if (proposalId && !db.prepare('SELECT id FROM proposals WHERE id = ?').get(proposalId)) return fail(res, 400, 'Select a valid proposal.')
  if (proposalId && db.prepare('SELECT id FROM compliance WHERE proposal_id = ?').get(proposalId)) return fail(res, 409, 'This proposal already has a compliance record.')
  const result = db.prepare(`INSERT INTO compliance (proposal_id, source_project_id, kra, iso, pchrd_funded, lgu_policy_adopted, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(proposalId, proposalId || '', text(req.body.kra, 100), text(req.body.iso, 180),
    req.body.pchrd_funded === 'Yes' ? 'Yes' : 'No', req.body.lgu_policy_adopted === 'Yes' ? 'Yes' : 'No', now())
  logActivity(req.user.id, 'Added compliance record', 'compliance', result.lastInsertRowid, proposalId || 'Unlinked record')
  res.status(201).json({ record: db.prepare('SELECT * FROM compliance WHERE id = ?').get(result.lastInsertRowid) })
})

app.patch('/api/admin/compliance/:id', requireAuth, requireAdmin, (req, res) => {
  const current = db.prepare('SELECT * FROM compliance WHERE id = ?').get(req.params.id)
  if (!current) return fail(res, 404, 'Compliance record not found.')
  const proposalId = text(req.body.proposal_id ?? current.proposal_id, 60) || null
  if (proposalId && !db.prepare('SELECT id FROM proposals WHERE id = ?').get(proposalId)) return fail(res, 400, 'Select a valid proposal.')
  const duplicate = proposalId ? db.prepare('SELECT id FROM compliance WHERE proposal_id = ? AND id != ?').get(proposalId, current.id) : null
  if (duplicate) return fail(res, 409, 'This proposal already has a compliance record.')
  db.prepare(`UPDATE compliance SET proposal_id=?, kra=?, iso=?, pchrd_funded=?, lgu_policy_adopted=?, updated_at=? WHERE id=?`)
    .run(proposalId, text(req.body.kra ?? current.kra, 100), text(req.body.iso ?? current.iso, 180),
      (req.body.pchrd_funded ?? current.pchrd_funded) === 'Yes' ? 'Yes' : 'No',
      (req.body.lgu_policy_adopted ?? current.lgu_policy_adopted) === 'Yes' ? 'Yes' : 'No', now(), current.id)
  logActivity(req.user.id, 'Updated compliance record', 'compliance', current.id, proposalId || 'Unlinked record')
  res.json({ record: db.prepare('SELECT * FROM compliance WHERE id = ?').get(current.id) })
})

app.patch('/api/admin/objectives/:code', requireAuth, requireAdmin, (req, res) => {
  const current = db.prepare('SELECT * FROM objectives WHERE code = ?').get(req.params.code)
  if (!current) return fail(res, 404, 'Strategic objective not found.')
  const name = text(req.body.name ?? current.name, 180)
  const committee = text(req.body.committee ?? current.committee, 100)
  if (!name || !committee) return fail(res, 400, 'Objective name and committee are required.')
  const timestamp = now()
  db.transaction(() => {
    db.prepare('UPDATE objectives SET name=?, committee=?, planned=?, benchmark=?, focus=?, updated_at=? WHERE code=?')
      .run(name, committee, Math.max(0, number(req.body.planned ?? current.planned)),
        Math.max(0, number(req.body.benchmark ?? current.benchmark)), text(req.body.focus ?? current.focus, 500), timestamp, current.code)
    db.prepare('UPDATE proposals SET objective = ?, committee = ?, updated_at = ? WHERE objective = ?')
      .run(`${current.code}: ${name}`, committee, timestamp, `${current.code}: ${current.name}`)
  })()
  logActivity(req.user.id, 'Updated strategic objective', 'objective', current.code, name)
  res.json({ objective: db.prepare('SELECT * FROM objectives WHERE code = ?').get(current.code) })
})

app.patch('/api/admin/committees/:code', requireAuth, requireAdmin, (req, res) => {
  const current = db.prepare('SELECT * FROM committees WHERE code = ?').get(req.params.code)
  if (!current) return fail(res, 404, 'Committee benchmark not found.')
  const name = text(req.body.name ?? current.name, 180)
  if (!name) return fail(res, 400, 'Committee name is required.')
  db.prepare(`UPDATE committees SET name=?, planned=?, benchmark=?, high_risks=?, focus=?, updated_at=? WHERE code=?`)
    .run(name, Math.max(0, number(req.body.planned ?? current.planned)),
      Math.max(0, number(req.body.benchmark ?? current.benchmark)),
      Math.max(0, number(req.body.high_risks ?? current.high_risks)),
      text(req.body.focus ?? current.focus, 500), now(), current.code)
  logActivity(req.user.id, 'Updated committee benchmark', 'committee', current.code, name)
  res.json({ committee: committeeAnalytics().find(item => item.code === current.code) })
})

app.get('/api/admin/users', requireAuth, requireAdmin, (req, res) => {
  const users = db.prepare(`SELECT u.id, u.email, u.name, u.institution, u.role, u.status, u.created_at, u.updated_at,
    (SELECT COUNT(*) FROM proposals p WHERE p.owner_id = u.id) AS proposal_count
    FROM users u ORDER BY u.created_at DESC, u.name`).all()
  res.json({ users })
})

app.post('/api/admin/users', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const name = text(req.body.name, 120)
  const email = text(req.body.email, 180).toLowerCase()
  const institution = text(req.body.institution, 180)
  const role = roles.includes(req.body.role) ? req.body.role : 'researcher'
  if (name.length < 3 || !institution || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 400, 'Enter a valid name, email, and institution.')
  if (!validatePassword(req.body.password)) return fail(res, 400, 'Use at least 8 characters with uppercase, lowercase, and a number.')
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) return fail(res, 409, 'An account with this email already exists.')
  const timestamp = now()
  const result = db.transaction(() => {
    const user = db.prepare(`INSERT INTO users (email, password_hash, name, institution, role, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`).run(email, bcrypt.hashSync(req.body.password, 12), name, institution, role, timestamp, timestamp)
    if (role === 'researcher') db.prepare(`INSERT INTO researchers (id, user_id, name, institution, email, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(nextResearcherId(), user.lastInsertRowid, name, institution, email, timestamp, timestamp)
    logActivity(req.user.id, 'Created user account', 'user', user.lastInsertRowid, `${name} · ${role}`)
    return user
  })()
  res.status(201).json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid)) })
}))

app.patch('/api/admin/users/:id', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const current = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id)
  if (!current) return fail(res, 404, 'User account not found.')
  const role = roles.includes(req.body.role) ? req.body.role : current.role
  const status = ['active', 'disabled'].includes(req.body.status) ? req.body.status : current.status
  if (current.id === req.user.id && (role !== 'admin' || status !== 'active')) return fail(res, 400, 'You cannot demote or disable your own administrator account.')
  if (current.role === 'admin' && (role !== 'admin' || status !== 'active')) {
    const activeAdmins = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND status = 'active'").get().count
    if (activeAdmins <= 1) return fail(res, 400, 'The system must retain at least one active administrator.')
  }
  const name = text(req.body.name ?? current.name, 120)
  const institution = text(req.body.institution ?? current.institution, 180)
  if (name.length < 3 || !institution) return fail(res, 400, 'Name and institution are required.')
  if (req.body.password && !validatePassword(req.body.password)) return fail(res, 400, 'The new password does not meet the requirements.')
  const passwordHash = req.body.password ? bcrypt.hashSync(req.body.password, 12) : current.password_hash
  db.transaction(() => {
    db.prepare('UPDATE users SET name=?, institution=?, role=?, status=?, password_hash=?, updated_at=? WHERE id=?')
      .run(name, institution, role, status, passwordHash, now(), current.id)
    const linkedProfile = db.prepare('SELECT * FROM researchers WHERE user_id = ?').get(current.id)
    if (role === 'researcher') {
      const profile = linkedProfile || db.prepare('SELECT * FROM researchers WHERE email = ? AND user_id IS NULL').get(current.email)
      if (profile) {
        db.prepare('UPDATE researchers SET user_id = ?, name = ?, institution = ?, email = ?, updated_at = ? WHERE id = ?')
          .run(current.id, name, institution, current.email, now(), profile.id)
      } else {
        db.prepare(`INSERT INTO researchers (id, user_id, name, institution, email, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)`).run(nextResearcherId(), current.id, name, institution, current.email, now(), now())
      }
    } else if (linkedProfile) {
      db.prepare('UPDATE researchers SET user_id = NULL, name = ?, institution = ?, updated_at = ? WHERE id = ?')
        .run(name, institution, now(), linkedProfile.id)
    }
  })()
  if (status === 'disabled' || req.body.password) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(current.id)
  logActivity(req.user.id, 'Updated user account', 'user', current.id, `${name} · ${role} · ${status}`)
  res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(current.id)) })
}))

app.get('/api/admin/activity', requireAuth, requireAdmin, (req, res) => {
  const activity = db.prepare(`SELECT a.*, u.name AS actor_name, u.email AS actor_email FROM activity_log a
    LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.created_at DESC, a.id DESC LIMIT 250`).all()
  res.json({ activity })
})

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
  if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return fail(res, 409, 'That record already exists.')
  fail(res, 500, 'The server could not complete the request. Please try again.')
})

app.listen(port, '0.0.0.0', () => console.log(`MinSU CMI API listening on http://0.0.0.0:${port}`))
