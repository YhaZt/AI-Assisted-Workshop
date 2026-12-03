const SPREADSHEET_ID = '1d2mVic7DJCnKqMYugRhUHk1h0EW4FxiSUMz1rM2C-aI'
const ALLOWED_TABS = new Set([
  'tbl_Proposals_Masterlist',
  'tbl_Milestones_Budget',
  'tbl_Researchers_Directory',
  'tbl_Compliance_SUC_ISO',
  'ref_MHRDC_Operational_Plan',
  'MHRDC_Alignment_Dashboard',
  'Calc_MHRDC_Analytics',
  'Credentials',
  'credentials',
])

function jsonResponse(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON)
}

function doPost(event) {
  try {
    const payload = JSON.parse(event.postData.contents)
    const expectedSecret = PropertiesService.getScriptProperties().getProperty('CMI_APPS_SCRIPT_SECRET')
    if (!expectedSecret || payload.secret !== expectedSecret) {
      return jsonResponse({ ok: false, error: 'Invalid bridge secret.' })
    }
    if (payload.sheetId !== SPREADSHEET_ID) {
      return jsonResponse({ ok: false, error: 'Spreadsheet is not allowed.' })
    }
    if (!ALLOWED_TABS.has(payload.tabName)) {
      return jsonResponse({ ok: false, error: 'Sheet tab is not allowed.' })
    }
    if (!['read', 'upsert', 'delete'].includes(payload.action)) {
      return jsonResponse({ ok: false, error: 'Unsupported action.' })
    }

    const lock = LockService.getScriptLock()
    lock.waitLock(20000)
    try {
      return jsonResponse(applyOperation(payload))
    } finally {
      lock.releaseLock()
    }
  } catch (error) {
    return jsonResponse({ ok: false, error: String(error.message || error) })
  }
}

function applyOperation(payload) {
  const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID)
  let sheet = spreadsheet.getSheetByName(payload.tabName)
  if (!sheet && payload.tabName === 'Credentials') {
    sheet = spreadsheet.getSheetByName('credentials')
  }
  if (!sheet && payload.tabName === 'credentials') {
    sheet = spreadsheet.getSheetByName('Credentials')
  }
  if (!sheet) throw new Error('Sheet tab "' + payload.tabName + '" was not found.')
  if (payload.action === 'read') {
    return { ok: true, rows: sheet.getDataRange().getDisplayValues() }
  }

  const matchColumn = Number(payload.matchCol)
  if (!Number.isInteger(matchColumn) || matchColumn < 1 || matchColumn > 20) {
    throw new Error('Invalid match column.')
  }
  const matchValue = String(payload.matchValue ?? '').trim().toLowerCase()
  const requestedRow = Number(payload.rowNumber)
  if (payload.rowNumber != null && (!Number.isInteger(requestedRow) || requestedRow < 2)) {
    throw new Error('Invalid target row.')
  }

  const lastRow = sheet.getLastRow()
  let rowNumber = null
  if (matchValue && lastRow > 1) {
    const values = sheet.getRange(2, matchColumn, lastRow - 1, 1).getDisplayValues()
    const index = values.findIndex(row => String(row[0] ?? '').trim().toLowerCase() === matchValue)
    if (index >= 0) rowNumber = index + 2
  }
  if (!rowNumber && requestedRow) rowNumber = requestedRow

  if (payload.action === 'delete') {
    if (rowNumber && rowNumber <= lastRow) sheet.deleteRow(rowNumber)
    return { ok: true, rowNumber }
  }

  if (!Array.isArray(payload.rowValues) || payload.rowValues.length < 1 || payload.rowValues.length > 20) {
    throw new Error('Invalid row values.')
  }
  if (!rowNumber) rowNumber = Math.max(2, lastRow + 1)
  sheet.getRange(rowNumber, 1, 1, payload.rowValues.length).setValues([payload.rowValues])

  if (payload.milestoneFormula) {
    sheet.getRange(rowNumber, 5).setFormula(
      '=IF(OR(B' + rowNumber + '="",B' + rowNumber + '=0),"",IFERROR(D' + rowNumber + '/B' + rowNumber + ',""))'
    )
    sheet.getRange(rowNumber, 8).setFormula(
      '=IF(F' + rowNumber + '="","",IFERROR(MAX(0,TODAY()-F' + rowNumber + '),""))'
    )
  }

  return { ok: true, rowNumber }
}