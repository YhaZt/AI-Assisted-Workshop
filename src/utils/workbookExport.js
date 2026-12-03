import { ANALYTICS, DASHBOARD, MILESTONES, OPERATIONAL_PLAN, PROPOSALS, sheetConfig, sheetNames } from '../data/workbook.js'
import { parseCsv } from './csv.js'

export function columnName(index) {
  let value = index + 1
  let name = ''
  while (value > 0) {
    const remainder = (value - 1) % 26
    name = String.fromCharCode(65 + remainder) + name
    value = Math.floor((value - 1) / 26)
  }
  return name
}

export function cellAddress(row, column) {
  return `${columnName(column)}${row + 1}`
}

export function parseCellAddress(address) {
  const match = /^\$?([A-Z]+)\$?(\d+)$/i.exec(address.trim())
  if (!match) return null
  let column = 0
  for (const character of match[1].toUpperCase()) column = column * 26 + character.charCodeAt(0) - 64
  return { row: Number(match[2]) - 1, column: column - 1 }
}

function rawError(value) {
  return value && typeof value === 'object' && 'value' in value ? value.value : value
}

export function isCurrencyCell(sheetName, row, column) {
  if (row === 0) return false
  if (sheetName === MILESTONES) return column >= 1 && column <= 3
  if (sheetName === OPERATIONAL_PLAN) return column === 4
  if (sheetName === DASHBOARD) return row >= 14 && (column === 10 || column === 11)
  if (sheetName === ANALYTICS) return (column === 1 && (row === 2 || row === 3)) || ((column === 5 || column === 6 || column === 9) && row > 0 && row !== 9)
  return false
}

export function isPercentCell(sheetName, row, column) {
  if (row === 0) return false
  if (sheetName === MILESTONES) return column === 4
  if (sheetName === DASHBOARD) return row >= 14 && column === 12
  if (sheetName === ANALYTICS) return (column === 1 && (row === 4 || row === 6)) || (column === 7 && row > 0 && row !== 9)
  return false
}

export function isDateCell(sheetName, _row, column) {
  return sheetName === MILESTONES && (column === 5 || column === 6)
}

export function formatCell(sheetName, row, column, input) {
  const value = rawError(input)
  if (value === null || value === undefined || value === '') return ''
  if (typeof value === 'object' && value.value) return String(value.value)
  if (isCurrencyCell(sheetName, row, column) && Number.isFinite(Number(value))) {
    return `₱${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }
  if (isPercentCell(sheetName, row, column) && Number.isFinite(Number(value))) {
    return `${(Number(value) * 100).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
  }
  if (isDateCell(sheetName, row, column) && typeof value === 'number') {
    const date = new Date(Date.UTC(1899, 11, 30) + value * 86400000)
    return date.toISOString().slice(0, 10)
  }
  return String(value)
}

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function exportActiveCsv(engine, sheetName) {
  const sheetId = engine.getSheetId(sheetName)
  const values = engine.getSheetValues(sheetId)
  const config = sheetConfig[sheetName]
  const content = values.slice(0, config.rows).map((row, rowIndex) =>
    Array.from({ length: config.columns }, (_, column) => csvCell(formatCell(sheetName, rowIndex, column, row[column]))).join(','),
  ).join('\r\n')
  downloadBlob(new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8' }), `${sheetName}.csv`)
}

function exportCell(engine, sheetName, serialized, calculated, row, column) {
  const header = row === 0 || (sheetName === ANALYTICS && row === 9) || (sheetName === DASHBOARD && row === 13)
  const base = header ? { fontWeight: 'bold', textColor: '#FFFFFF', backgroundColor: '#256388', alignVertical: 'center', wrap: true } : { alignVertical: 'center' }
  if (typeof serialized === 'string' && serialized.startsWith('=')) {
    const cell = { ...base, type: 'Formula', value: serialized.slice(1) }
    if (isCurrencyCell(sheetName, row, column)) cell.format = '₱#,##0.00'
    if (isPercentCell(sheetName, row, column)) cell.format = '0.0%'
    return cell
  }
  const value = rawError(serialized)
  if (value === null || value === undefined || value === '') return header ? { ...base, value: '' } : null
  const cell = { ...base, value }
  if (typeof value === 'number') cell.type = Number
  else if (typeof value === 'boolean') cell.type = Boolean
  else cell.type = String
  if (isCurrencyCell(sheetName, row, column)) cell.format = '₱#,##0.00'
  if (isPercentCell(sheetName, row, column)) cell.format = '0.0%'
  return cell
}

export async function exportWorkbookXlsx(engine) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const sheets = sheetNames.map(sheetName => {
    const sheetId = engine.getSheetId(sheetName)
    const serialized = engine.getSheetSerialized(sheetId)
    const calculated = engine.getSheetValues(sheetId)
    const config = sheetConfig[sheetName]
    const data = serialized.slice(0, config.rows).map((row, rowIndex) =>
      Array.from({ length: config.columns }, (_, column) => exportCell(engine, sheetName, row[column], calculated[rowIndex]?.[column], rowIndex, column)),
    )
    return {
      data,
      sheet: sheetName,
      columns: config.widths.map(width => ({ width: Math.max(8, Math.round(width / 7)) })),
      stickyRowsCount: sheetName === DASHBOARD ? 0 : 1,
    }
  })
  await writeXlsxFile(sheets, { fontFamily: 'Arial', fontSize: 10 }).toFile('MinSU-CMI_GoogleSheetsMaster-working-copy.xlsx')
}

export function exportWorkbookBackup(engine, sheets) {
  const content = JSON.stringify({ application: 'MinSU CMI Vue Workbook', version: 1, savedAt: new Date().toISOString(), sheets }, null, 2)
  downloadBlob(new Blob([content], { type: 'application/json' }), 'MinSU-CMI-workbook-backup.json')
}

export function importCsvIntoSheet(text, sheetName) {
  const rows = parseCsv(text)
  if (!rows.length) throw new Error('The CSV file is empty.')
  const config = sheetConfig[sheetName]
  if (rows.some(row => row.length > config.columns)) throw new Error(`This sheet supports ${config.columns} columns (A–${columnName(config.columns - 1)}).`)
  if (rows.length > 1000) throw new Error('The CSV exceeds the 1,000-row worksheet limit.')
  return rows.map(row => row.map(value => value === '' ? null : value))
}
