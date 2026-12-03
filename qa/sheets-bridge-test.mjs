import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import vm from 'node:vm'

const source = await fs.readFile(new URL('../google-sheets-bridge.gs', import.meta.url), 'utf8')
const sheets = new Map([
  ['tbl_Proposals_Masterlist', new FakeSheet([['id', 'title'], ['MSU-2026-001', 'Original title']])],
  ['tbl_Milestones_Budget', new FakeSheet([['id', 'approved', 'obligated', 'disbursed', 'rate', 'start', 'target', 'days', 'risk']])],
])
const context = vm.createContext({
  ContentService: {
    MimeType: { JSON: 'application/json' },
    createTextOutput(content) {
      return { content, setMimeType() { return this } }
    },
  },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'test-secret' }) },
  SpreadsheetApp: {
    openById(id) {
      assert.equal(id, '1d2mVic7DJCnKqMYugRhUHk1h0EW4FxiSUMz1rM2C-aI')
      return { getSheetByName: name => sheets.get(name) || null }
    },
  },
})
vm.runInContext(source, context)

function post(payload) {
  const contents = JSON.stringify({ ...payload, secret: payload.secret ?? 'test-secret' })
  const result = vm.runInContext(
    `doPost({ postData: { contents: ${JSON.stringify(contents)} } })`,
    context,
  )
  return JSON.parse(result.content)
}

assert.equal(post({ action: 'read', sheetId: '1d2mVic7DJCnKqMYugRhUHk1h0EW4FxiSUMz1rM2C-aI', tabName: 'tbl_Proposals_Masterlist' }).rows.length, 2)
assert.equal(post({ action: 'read', sheetId: 'wrong', tabName: 'tbl_Proposals_Masterlist' }).ok, false)
assert.equal(post({ action: 'read', sheetId: '1d2mVic7DJCnKqMYugRhUHk1h0EW4FxiSUMz1rM2C-aI', tabName: 'tbl_Proposals_Masterlist', secret: 'wrong' }).ok, false)

const proposal = { sheetId: '1d2mVic7DJCnKqMYugRhUHk1h0EW4FxiSUMz1rM2C-aI', tabName: 'tbl_Proposals_Masterlist', matchCol: 1, matchValue: 'MSU-2026-001' }
assert.equal(post({ action: 'upsert', ...proposal, rowValues: ['MSU-2026-001', 'Updated title'] }).rowNumber, 2)
assert.equal(sheets.get(proposal.tabName).rows[1][1], 'Updated title')

const milestoneTab = 'tbl_Milestones_Budget'
const milestoneResult = post({
  action: 'upsert',
  sheetId: proposal.sheetId,
  tabName: milestoneTab,
  matchCol: 1,
  matchValue: 'MSU-2026-002',
  rowValues: ['MSU-2026-002', 100, 50, 25, '', '2026-01-01', '', '', ''],
  milestoneFormula: true,
})
assert.equal(milestoneResult.rowNumber, 2)
assert.match(sheets.get(milestoneTab).formulas.get('2:5'), /D2\/B2/)
assert.equal(post({ action: 'delete', ...proposal }).rowNumber, 2)
assert.equal(sheets.get(proposal.tabName).rows.length, 1)

console.log('Google Sheets Apps Script bridge checks passed.')

function FakeSheet(rows) {
  this.rows = rows.map(row => [...row])
  this.formulas = new Map()
  this.getLastRow = () => {
    for (let index = this.rows.length - 1; index >= 0; index--) {
      if (this.rows[index].some(value => String(value ?? '') !== '')) return index + 1
    }
    return 0
  }
  this.getDataRange = () => this.getRange(1, 1, this.getLastRow(), Math.max(...this.rows.map(row => row.length), 1))
  this.getRange = (row, column, rowCount = 1, columnCount = 1) => ({
    getDisplayValues: () => Array.from({ length: rowCount }, (_, rowOffset) =>
      Array.from({ length: columnCount }, (_, columnOffset) =>
        this.rows[row - 1 + rowOffset]?.[column - 1 + columnOffset] ?? '',
      ),
    ),
    setValues: values => values.forEach((valuesRow, rowOffset) => {
      const target = this.rows[row - 1 + rowOffset] || []
      valuesRow.forEach((value, columnOffset) => { target[column - 1 + columnOffset] = value })
      this.rows[row - 1 + rowOffset] = target
    }),
    setFormula: formula => this.formulas.set(`${row}:${column}`, formula),
  })
  this.deleteRow = row => this.rows.splice(row - 1, 1)
}
