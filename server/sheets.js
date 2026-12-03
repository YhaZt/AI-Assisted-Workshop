import { google } from 'googleapis'

export const DEFAULT_SHEET_ID = '1d2mVic7DJCnKqMYugRhUHk1h0EW4FxiSUMz1rM2C-aI'
const SHEETS_SCOPE = ['https://www.googleapis.com/auth/spreadsheets']

export function getSheetId() {
  return process.env.CMI_SHEET_ID || DEFAULT_SHEET_ID
}

export function getSheetUrl(sheetId = getSheetId()) {
  return `https://docs.google.com/spreadsheets/d/${sheetId}/edit?usp=sharing`
}

let cachedServiceAuth = null
let cachedServiceEmail = ''
let cachedServiceChecked = false

function parseServiceAccountCredentials() {
  const rawJson = String(process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '').trim()
  if (rawJson) {
    try {
      const decoded = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf8')
      const parsed = JSON.parse(decoded)
      if (parsed.client_email && parsed.private_key) {
        return {
          client_email: parsed.client_email,
          private_key: String(parsed.private_key).replace(/\\n/g, '\n'),
        }
      }
    } catch (err) {
      console.warn('[Google Sheets SDK] Invalid GOOGLE_SERVICE_ACCOUNT_JSON:', err.message)
    }
  }

  const clientEmail = String(
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || process.env.GOOGLE_CLIENT_EMAIL || ''
  ).trim()
  const privateKey = String(
    process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || process.env.GOOGLE_PRIVATE_KEY || ''
  ).trim()
  if (clientEmail && privateKey) {
    return {
      client_email: clientEmail,
      private_key: privateKey.replace(/\\n/g, '\n'),
    }
  }
  return null
}

function getServiceAccountAuth() {
  if (cachedServiceChecked) return cachedServiceAuth
  cachedServiceChecked = true

  const creds = parseServiceAccountCredentials()
  if (creds) {
    cachedServiceEmail = creds.client_email
    cachedServiceAuth = new google.auth.JWT({
      email: creds.client_email,
      key: creds.private_key,
      scopes: SHEETS_SCOPE,
    })
    return cachedServiceAuth
  }

  const keyFile = String(process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim()
  if (keyFile) {
    cachedServiceAuth = new google.auth.GoogleAuth({
      keyFile,
      scopes: SHEETS_SCOPE,
    })
    return cachedServiceAuth
  }

  return null
}

function getAppsScriptConfig() {
  const url = String(process.env.CMI_APPS_SCRIPT_URL || '').trim()
  const secret = String(process.env.CMI_APPS_SCRIPT_SECRET || '').trim()
  if (!url || !secret) return null
  return {
    url,
    secret,
  }
}

export function getSheetWriteStatus(accessToken = null) {
  const sa = getServiceAccountAuth()
  if (sa) {
    return {
      mode: 'service-account',
      ready: true,
      ...(cachedServiceEmail ? { serviceAccountEmail: cachedServiceEmail } : {}),
    }
  }
  const appsScript = getAppsScriptConfig()
  if (appsScript) {
    return { mode: 'apps-script', ready: true }
  }
  if (accessToken) {
    return { mode: 'oauth', ready: true }
  }
  return { mode: 'oauth-required', ready: false }
}

function getSheetsApiClient(accessToken = null) {
  const sa = getServiceAccountAuth()
  if (sa) {
    return google.sheets({ version: 'v4', auth: sa })
  }
  if (accessToken) {
    const oauth2 = new google.auth.OAuth2()
    oauth2.setCredentials({ access_token: accessToken })
    return google.sheets({ version: 'v4', auth: oauth2 })
  }
  return null
}

// RFC-4180 CSV parser supporting quoted multiline fields and escaped quotes.
export function parseCsv(input) {
  const text = String(input || '').replace(/^\uFEFF/, '')
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    const next = text[i + 1]

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        field += ch
      }
      continue
    }

    if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\r' && next === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      i++
    } else if (ch === '\n' || ch === '\r') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }

  return rows.filter(r => r.some(cell => String(cell).trim() !== ''))
}

const cleanCell = value => {
  const s = String(value ?? '').trim()
  return /^#(REF!|N\/A|VALUE!|NAME\?|DIV\/0!|ERROR!)$/i.test(s) ? '' : s
}

const money = value => {
  const s = cleanCell(value)
  if (!s) return null
  const num = Number(s.replace(/[^0-9.-]/g, ''))
  return Number.isFinite(num) ? num : null
}

const percent = value => {
  const s = cleanCell(value)
  if (!s) return null
  const num = Number(s.replace('%', '').trim())
  return Number.isFinite(num) ? num / 100 : null
}

const integer = value => {
  const s = cleanCell(value)
  if (!s) return 0
  const num = Number(s.replace(/,/g, ''))
  return Number.isFinite(num) ? Math.trunc(num) : 0
}

async function fetchSheetCsv(sheetId, sheetName) {
  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}`
  const response = await fetch(url, {
    redirect: 'follow',
    headers: { Accept: 'text/csv,text/plain,*/*' },
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) {
    throw new Error(`Failed to fetch sheet "${sheetName}" (HTTP ${response.status})`)
  }
  const contentType = response.headers.get('content-type') || ''
  const text = await response.text()
  if (contentType.includes('text/html') || text.trimStart().startsWith('<!DOCTYPE') || text.trimStart().startsWith('<html')) {
    throw new Error(`Sheet "${sheetName}" returned HTML instead of CSV. Check sharing permissions.`)
  }
  return parseCsv(text)
}

async function fetchSheetValuesApi(sheetId, range, accessToken) {
  const client = getSheetsApiClient(accessToken)
  if (!client) throw new Error('No Google Sheets API credentials available.')
  const res = await client.spreadsheets.values.get({
    spreadsheetId: sheetId,
    range,
    valueRenderOption: 'FORMATTED_VALUE',
  })
  return (res.data.values || []).filter(r => r.some(cell => String(cell ?? '').trim() !== ''))
}

async function readSheetRows(sheetId, sheetName, accessToken) {
  if (shouldUseAppsScript(accessToken)) {
    const data = await callAppsScript({ action: 'read', sheetId, tabName: sheetName })
    if (!Array.isArray(data?.rows)) throw new Error(`Apps Script returned no rows for sheet "${sheetName}".`)
    return data.rows.filter(row => row.some(cell => String(cell ?? '').trim() !== ''))
  }
  const client = getSheetsApiClient(accessToken)
  if (client) {
    try {
      return await fetchSheetValuesApi(sheetId, `'${sheetName}'!A:Z`, accessToken)
    } catch {
      // Fall back to public CSV export if token lacks read or expired
    }
  }
  return fetchSheetCsv(sheetId, sheetName)
}

const committeeNames = {
  RUC: 'Research Utilization Committee',
  CBC: 'Capacity Building Committee',
  REC: 'Research Ethics Committee',
  'RDMC-TRB': 'Research & Development Committee',
  'Management Committee': 'Management Committee',
}

function parseCredentials(credentialRows) {
  return credentialRows.slice(1)
    .map((row, idx) => {
      const rawState = cleanCell(row[4]).toLowerCase()
      const status = ['disabled', 'no', 'false', '0', 'inactive'].includes(rawState) ? 'disabled' : 'active'
      return {
        sheetRow: idx + 2,
        name: cleanCell(row[0]),
        email: cleanCell(row[1]).toLowerCase(),
        password: String(row[2] ?? '').trim(),
        role: cleanCell(row[3]).toLowerCase() === 'admin' ? 'admin' : 'researcher',
        status,
      }
    })
    .filter(u => u.email && u.password)
}

async function readCredentialsRows(sheetId, accessToken = null) {
  try {
    return await readSheetRows(sheetId, 'Credentials', accessToken)
  } catch {
    return readSheetRows(sheetId, 'credentials', accessToken)
  }
}

export async function loadCredentialsFromGoogleSheets(sheetId = getSheetId(), accessToken = null) {
  const rows = await readCredentialsRows(sheetId, accessToken)
  return parseCredentials(rows)
}

export async function loadPortfolioFromGoogleSheets(sheetId = getSheetId(), accessToken = null) {
  const [
    dashboardRows,
    proposalRows,
    milestoneRows,
    researcherRows,
    complianceRows,
    planRows,
    analyticsRows,
    credentialRows,
  ] = await Promise.all([
    readSheetRows(sheetId, 'MHRDC_Alignment_Dashboard', accessToken).catch(() => []),
    readSheetRows(sheetId, 'tbl_Proposals_Masterlist', accessToken),
    readSheetRows(sheetId, 'tbl_Milestones_Budget', accessToken),
    readSheetRows(sheetId, 'tbl_Researchers_Directory', accessToken),
    readSheetRows(sheetId, 'tbl_Compliance_SUC_ISO', accessToken),
    readSheetRows(sheetId, 'ref_MHRDC_Operational_Plan', accessToken),
    readSheetRows(sheetId, 'Calc_MHRDC_Analytics', accessToken).catch(() => []),
    readCredentialsRows(sheetId, accessToken).catch(() => []),
  ])

  const proposals = proposalRows.slice(1)
    .map(row => ({
      id: cleanCell(row[0]),
      title: cleanCell(row[1]),
      abstract: cleanCell(row[2]),
      cmi: cleanCell(row[3]),
      investigator: cleanCell(row[4]),
      theme: cleanCell(row[5]),
      ethics: cleanCell(row[6]) || 'In Review',
      status: cleanCell(row[7]) || 'Proposed',
      objective: cleanCell(row[8]),
      committee: cleanCell(row[9]),
      initiative: cleanCell(row[10]),
    }))
    .filter(p => p.id && p.title)

  const researchers = researcherRows.slice(1)
    .map(row => ({
      id: cleanCell(row[0]),
      name: cleanCell(row[1]),
      cmi: cleanCell(row[2]),
      degree: cleanCell(row[3]),
      specialization: cleanCell(row[4]),
      citations: integer(row[5]),
      hIndex: integer(row[6]),
      email: cleanCell(row[7]),
    }))
    .filter(r => r.id && r.name)

  const milestones = milestoneRows.slice(1)
    .map(row => ({
      projectId: cleanCell(row[0]),
      approved: money(row[1]),
      obligated: money(row[2]),
      disbursed: money(row[3]),
      rate: percent(row[4]),
      startDate: cleanCell(row[5]),
      targetDate: cleanCell(row[6]),
      daysElapsed: integer(row[7]),
      risk: cleanCell(row[8]),
    }))
    .filter(m => m.projectId)

  const proposalIds = new Set(proposals.map(p => p.id))
  const compliance = complianceRows.slice(1)
    .map((row, idx) => ({
      sheetRow: idx + 2,
      projectId: cleanCell(row[0]),
      kra: cleanCell(row[1]),
      iso: cleanCell(row[2]),
      pchrdFunded: cleanCell(row[3]) === 'Yes' ? 'Yes' : 'No',
      lguPolicyAdopted: cleanCell(row[4]) === 'Yes' ? 'Yes' : 'No',
    }))
    .filter(c => c.projectId || c.kra || c.iso)
    .map(c => ({ ...c, linked: Boolean(c.projectId && proposalIds.has(c.projectId)) }))

  const planBody = planRows.slice(1)
  const objectives = planBody
    .filter(row => /^SO\d+$/.test(cleanCell(row[0])))
    .map(row => {
      const code = cleanCell(row[0])
      const rawName = cleanCell(row[1])
      return {
        code,
        name: rawName.replace(/^SO\d+:\s*/, ''),
        committee: cleanCell(row[2]),
        planned: integer(row[3]),
        benchmark: money(row[4]) ?? 0,
        focus: cleanCell(row[5]),
      }
    })

  const committees = planBody
    .filter(row => /^CMT-/.test(cleanCell(row[0])))
    .map(row => {
      const code = cleanCell(row[0])
      const committee = cleanCell(row[2])
      const focus = cleanCell(row[5])
      return {
        code,
        committee,
        name: committeeNames[committee] || cleanCell(row[1]).replace(/^Committee Benchmark:\s*/, ''),
        planned: integer(row[3]),
        benchmark: money(row[4]) ?? 0,
        highRisks: Number(focus.match(/(\d+)\s+High\s+Risks?/i)?.[1] || 0),
        focus,
      }
    })

  const credentials = parseCredentials(credentialRows)

  const sheetSummary = {
    dashboardRows: dashboardRows.length,
    analyticsRows: analyticsRows.length,
    proposalsCount: proposals.length,
    milestonesCount: milestones.length,
    researchersCount: researchers.length,
    complianceCount: compliance.length,
    planRowsCount: objectives.length + committees.length,
    credentialsCount: credentials.length,
  }

  return {
    sheetId,
    sheetUrl: getSheetUrl(sheetId),
    fetchedAt: new Date().toISOString(),
    proposals,
    researchers,
    milestones,
    compliance,
    objectives,
    committees,
    credentials,
    sheetSummary,
  }
}

// ---------- Google Sheets API v4 Write Helpers via googleapis SDK / Apps Script ----------

async function callAppsScript(payload) {
  const cfg = getAppsScriptConfig()
  if (!cfg) return null
  const response = await fetch(cfg.url, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, secret: cfg.secret }),
    signal: AbortSignal.timeout(20000),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok || data.ok !== true || data.error) {
    const err = new Error(data.error || `Apps Script write failed (HTTP ${response.status})`)
    err.status = response.status >= 400 ? response.status : 502
    throw err
  }
  return data
}

function wrapSheetsError(error) {
  const rawStatus = error?.response?.status ?? error?.status ?? error?.code
  const status = Number.isInteger(Number(rawStatus)) ? Number(rawStatus) : undefined
  const msg = error?.errors?.[0]?.message || error?.response?.data?.error?.message || error?.message || 'Google Sheets write failed.'
  const err = new Error(msg)
  if (status && status >= 400 && status < 600) err.status = status
  return err
}

function requireSheetsClient(accessToken) {
  const client = getSheetsApiClient(accessToken)
  if (!client) {
    const err = new Error('Google Sheets write credentials are missing. Connect with Google or configure a Service Account.')
    err.status = 401
    throw err
  }
  return client
}

async function getSpreadsheetTabs(sheetId, accessToken) {
  try {
    const client = requireSheetsClient(accessToken)
    const res = await client.spreadsheets.get({
      spreadsheetId: sheetId,
      fields: 'sheets.properties',
    })
    const map = new Map()
    for (const s of res.data.sheets || []) {
      map.set(s.properties.title, s.properties.sheetId)
    }
    return map
  } catch (error) {
    throw wrapSheetsError(error)
  }
}

async function getColumnValues(sheetId, sheetName, columnLetter, accessToken) {
  try {
    const client = requireSheetsClient(accessToken)
    const res = await client.spreadsheets.values.get({
      spreadsheetId: sheetId,
      range: `'${sheetName}'!${columnLetter}:${columnLetter}`,
    })
    return res.data.values || []
  } catch (error) {
    throw wrapSheetsError(error)
  }
}

async function findRowNumber(sheetId, sheetName, columnLetter, matchValue, accessToken) {
  const values = await getColumnValues(sheetId, sheetName, columnLetter, accessToken)
  const target = String(matchValue ?? '').trim().toLowerCase()
  for (let i = 1; i < values.length; i++) {
    const cell = String(values[i]?.[0] ?? '').trim().toLowerCase()
    if (cell === target) return i + 1 // 1-based row number
  }
  return null
}

async function appendRow(sheetId, sheetName, rowValues, accessToken) {
  try {
    const client = requireSheetsClient(accessToken)
    const res = await client.spreadsheets.values.append({
      spreadsheetId: sheetId,
      range: `'${sheetName}'!A1`,
      valueInputOption: 'USER_ENTERED',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: [rowValues] },
    })
    return res.data
  } catch (error) {
    throw wrapSheetsError(error)
  }
}

async function updateRowRange(sheetId, sheetName, rowNumber, endCol, rowValues, accessToken) {
  try {
    const client = requireSheetsClient(accessToken)
    const res = await client.spreadsheets.values.update({
      spreadsheetId: sheetId,
      range: `'${sheetName}'!A${rowNumber}:${endCol}${rowNumber}`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [rowValues] },
    })
    return res.data
  } catch (error) {
    throw wrapSheetsError(error)
  }
}

async function deleteRowAt(sheetId, sheetName, rowNumber, accessToken) {
  const tabs = await getSpreadsheetTabs(sheetId, accessToken)
  const tabId = tabs.get(sheetName)
  if (tabId === undefined) throw new Error(`Tab "${sheetName}" not found in spreadsheet.`)
  try {
    const client = requireSheetsClient(accessToken)
    const res = await client.spreadsheets.batchUpdate({
      spreadsheetId: sheetId,
      requestBody: {
        requests: [{
          deleteDimension: {
            range: {
              sheetId: tabId,
              dimension: 'ROWS',
              startIndex: rowNumber - 1,
              endIndex: rowNumber,
            },
          },
        }],
      },
    })
    return res.data
  } catch (error) {
    throw wrapSheetsError(error)
  }
}

const toProposalRow = p => [
  p.id, p.title, p.abstract, p.institution, p.investigator,
  p.theme, p.ethics, p.status, p.objective, p.committee, p.initiative,
]

const toMilestoneRow = (p, rowNumber) => [
  p.id,
  p.approved_budget ?? '',
  p.obligated_budget ?? '',
  p.disbursed_budget ?? '',
  rowNumber ? `=IF(OR(B${rowNumber}="",B${rowNumber}=0), "", IFERROR(D${rowNumber}/B${rowNumber}, ""))` : '',
  p.start_date || '',
  p.target_date || '',
  rowNumber ? `=IF(F${rowNumber}="", "", IFERROR(MAX(0, TODAY()-F${rowNumber}), ""))` : '',
  p.risk_status || '',
]

const toResearcherRow = r => [
  r.id, r.name, r.institution, r.degree || '', r.specialization || '',
  Number(r.citations || 0), Number(r.h_index || 0), r.email || '',
]

const toComplianceRow = c => [
  c.proposal_id || c.source_project_id || '',
  c.kra || '',
  c.iso || '',
  c.pchrd_funded === 'Yes' ? 'Yes' : 'No',
  c.lgu_policy_adopted === 'Yes' ? 'Yes' : 'No',
]

const toPlanRow = (code, label, committee, planned, benchmark, focus) => [
  code, label, committee, Number(planned || 0), Number(benchmark || 0), focus || '',
]

const toCredentialRow = u => [
  u.name, u.email, u.password_hash, u.role, u.status === 'active' ? 'yes' : 'no',
]

const shouldUseAppsScript = accessToken => !getServiceAccountAuth() && !accessToken && Boolean(getAppsScriptConfig())

export async function sheetUpsertProposal(proposal, accessToken, sheetId = getSheetId()) {
  if (shouldUseAppsScript(accessToken)) {
    await callAppsScript({
      action: 'upsert', sheetId, tabName: 'tbl_Proposals_Masterlist',
      matchCol: 1, matchValue: proposal.id, rowValues: toProposalRow(proposal),
    })
    await callAppsScript({
      action: 'upsert', sheetId, tabName: 'tbl_Milestones_Budget',
      matchCol: 1, matchValue: proposal.id, rowValues: toMilestoneRow(proposal, null), milestoneFormula: true,
    })
    return
  }

  const existingRow = await findRowNumber(sheetId, 'tbl_Proposals_Masterlist', 'A', proposal.id, accessToken)
  if (existingRow) {
    await updateRowRange(sheetId, 'tbl_Proposals_Masterlist', existingRow, 'K', toProposalRow(proposal), accessToken)
  } else {
    await appendRow(sheetId, 'tbl_Proposals_Masterlist', toProposalRow(proposal), accessToken)
  }

  const milestoneRow = await findRowNumber(sheetId, 'tbl_Milestones_Budget', 'A', proposal.id, accessToken)
  if (milestoneRow) {
    await updateRowRange(sheetId, 'tbl_Milestones_Budget', milestoneRow, 'I', toMilestoneRow(proposal, milestoneRow), accessToken)
  } else {
    const colA = await getColumnValues(sheetId, 'tbl_Milestones_Budget', 'A', accessToken)
    const nextRow = colA.length + 1
    await appendRow(sheetId, 'tbl_Milestones_Budget', toMilestoneRow(proposal, nextRow), accessToken)
  }
}

export async function sheetDeleteProposal(proposalId, accessToken, sheetId = getSheetId()) {
  if (shouldUseAppsScript(accessToken)) {
    await callAppsScript({ action: 'delete', sheetId, tabName: 'tbl_Proposals_Masterlist', matchCol: 1, matchValue: proposalId })
    await callAppsScript({ action: 'delete', sheetId, tabName: 'tbl_Milestones_Budget', matchCol: 1, matchValue: proposalId })
    return
  }
  const propRow = await findRowNumber(sheetId, 'tbl_Proposals_Masterlist', 'A', proposalId, accessToken)
  if (propRow) await deleteRowAt(sheetId, 'tbl_Proposals_Masterlist', propRow, accessToken)
  const msRow = await findRowNumber(sheetId, 'tbl_Milestones_Budget', 'A', proposalId, accessToken)
  if (msRow) await deleteRowAt(sheetId, 'tbl_Milestones_Budget', msRow, accessToken)
}

export async function sheetUpsertResearcher(researcher, accessToken, sheetId = getSheetId()) {
  if (shouldUseAppsScript(accessToken)) {
    await callAppsScript({
      action: 'upsert', sheetId, tabName: 'tbl_Researchers_Directory',
      matchCol: 1, matchValue: researcher.id, rowValues: toResearcherRow(researcher),
    })
    return
  }
  const rowNum = await findRowNumber(sheetId, 'tbl_Researchers_Directory', 'A', researcher.id, accessToken)
  if (rowNum) {
    await updateRowRange(sheetId, 'tbl_Researchers_Directory', rowNum, 'H', toResearcherRow(researcher), accessToken)
  } else {
    await appendRow(sheetId, 'tbl_Researchers_Directory', toResearcherRow(researcher), accessToken)
  }
}

export async function sheetDeleteResearcher(researcherId, accessToken, sheetId = getSheetId()) {
  if (shouldUseAppsScript(accessToken)) {
    await callAppsScript({ action: 'delete', sheetId, tabName: 'tbl_Researchers_Directory', matchCol: 1, matchValue: researcherId })
    return
  }
  const rowNum = await findRowNumber(sheetId, 'tbl_Researchers_Directory', 'A', researcherId, accessToken)
  if (rowNum) await deleteRowAt(sheetId, 'tbl_Researchers_Directory', rowNum, accessToken)
}

export async function sheetUpsertCompliance(record, accessToken, sheetId = getSheetId()) {
  if (shouldUseAppsScript(accessToken)) {
    const key = record.source_project_id || record.proposal_id || ''
    const res = await callAppsScript({
      action: 'upsert', sheetId, tabName: 'tbl_Compliance_SUC_ISO',
      matchCol: 1, matchValue: key, rowNumber: record.sheet_row || null, rowValues: toComplianceRow(record),
    })
    return res?.rowNumber || record.sheet_row || null
  }
  let rowNum = null
  const key = record.source_project_id || record.proposal_id
  if (key) {
    rowNum = await findRowNumber(sheetId, 'tbl_Compliance_SUC_ISO', 'A', key, accessToken)
  }
  if (!rowNum && record.sheet_row) {
    rowNum = record.sheet_row
  }
  if (rowNum) {
    await updateRowRange(sheetId, 'tbl_Compliance_SUC_ISO', rowNum, 'E', toComplianceRow(record), accessToken)
    return rowNum
  }
  const colB = await getColumnValues(sheetId, 'tbl_Compliance_SUC_ISO', 'B', accessToken)
  await appendRow(sheetId, 'tbl_Compliance_SUC_ISO', toComplianceRow(record), accessToken)
  return colB.length + 1
}

export async function sheetDeleteCompliance(record, accessToken, sheetId = getSheetId()) {
  if (shouldUseAppsScript(accessToken)) {
    const key = record.source_project_id || record.proposal_id || ''
    await callAppsScript({
      action: 'delete', sheetId, tabName: 'tbl_Compliance_SUC_ISO',
      matchCol: 1, matchValue: key, rowNumber: record.sheet_row || null,
    })
    return
  }
  let rowNum = null
  const key = record.source_project_id || record.proposal_id
  if (key) {
    rowNum = await findRowNumber(sheetId, 'tbl_Compliance_SUC_ISO', 'A', key, accessToken)
  }
  if (!rowNum && record.sheet_row) rowNum = record.sheet_row
  if (rowNum) await deleteRowAt(sheetId, 'tbl_Compliance_SUC_ISO', rowNum, accessToken)
}

export async function sheetUpdatePlanRow(code, label, committee, planned, benchmark, focus, accessToken, sheetId = getSheetId()) {
  const values = toPlanRow(code, label, committee, planned, benchmark, focus)
  if (shouldUseAppsScript(accessToken)) {
    await callAppsScript({
      action: 'upsert', sheetId, tabName: 'ref_MHRDC_Operational_Plan',
      matchCol: 1, matchValue: code, rowValues: values,
    })
    return
  }
  const rowNum = await findRowNumber(sheetId, 'ref_MHRDC_Operational_Plan', 'A', code, accessToken)
  if (rowNum) {
    await updateRowRange(sheetId, 'ref_MHRDC_Operational_Plan', rowNum, 'F', values, accessToken)
  } else {
    await appendRow(sheetId, 'ref_MHRDC_Operational_Plan', values, accessToken)
  }
}

async function resolveCredentialsTab(sheetId, accessToken) {
  const tabs = await getSpreadsheetTabs(sheetId, accessToken)
  if (tabs.has('Credentials')) return 'Credentials'
  if (tabs.has('credentials')) return 'credentials'
  return 'Credentials'
}

export async function sheetUpsertCredential(user, accessToken, sheetId = getSheetId()) {
  if (shouldUseAppsScript(accessToken)) {
    await callAppsScript({
      action: 'upsert', sheetId, tabName: 'Credentials',
      matchCol: 2, matchValue: user.email, rowValues: toCredentialRow(user),
    })
    return
  }
  const tabName = await resolveCredentialsTab(sheetId, accessToken)
  const rowNum = await findRowNumber(sheetId, tabName, 'B', user.email, accessToken)
  if (rowNum) {
    await updateRowRange(sheetId, tabName, rowNum, 'E', toCredentialRow(user), accessToken)
  } else {
    await appendRow(sheetId, tabName, toCredentialRow(user), accessToken)
  }
}

export async function sheetDeleteCredential(email, accessToken, sheetId = getSheetId()) {
  if (shouldUseAppsScript(accessToken)) {
    await callAppsScript({ action: 'delete', sheetId, tabName: 'Credentials', matchCol: 2, matchValue: email })
    return
  }
  const tabName = await resolveCredentialsTab(sheetId, accessToken)
  const rowNum = await findRowNumber(sheetId, tabName, 'B', email, accessToken)
  if (rowNum) await deleteRowAt(sheetId, tabName, rowNum, accessToken)
}
