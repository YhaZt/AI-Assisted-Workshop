<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Handsontable from 'handsontable'
import { registerAllModules } from 'handsontable/registry'
import 'handsontable/styles/handsontable.min.css'
import { ANALYTICS, DASHBOARD, MILESTONES, getDropdown, sheetConfig } from '../data/workbook.js'
import { cellAddress, formatCell, isCurrencyCell, isDateCell, isPercentCell } from '../utils/workbookExport.js'

registerAllModules()

const props = defineProps({
  engine: { type: Object, required: true },
  activeSheet: { type: String, required: true },
})
const emit = defineEmits(['ready', 'selection', 'change', 'warning', 'reject', 'structure'])
const container = ref(null)
let hot = null
let switching = false

function cellClass(sheetName, row, column) {
  const classes = []
  if (sheetName === DASHBOARD) {
    if (row === 0) classes.push('dashboard-title-cell')
    else if (row === 1) classes.push('dashboard-subtitle-cell')
    else if (row === 11) classes.push('dashboard-section-cell')
    else if (row === 12) classes.push('dashboard-filter-cell')
    else if (row === 13) classes.push('source-header')
    else if (row >= 14) classes.push(row % 2 ? 'band-even' : 'band-odd', 'dashboard-data-cell')
    else classes.push('dashboard-blank-cell')
    if (row === 12 && (column === 3 || column === 9)) classes.push('filter-input-cell', 'has-dropdown')
    if (row === 12 && column === 13) classes.push('dashboard-count-cell')
  } else {
    if (row === 0 || (sheetName === ANALYTICS && row === 9)) classes.push('source-header')
    else classes.push(row % 2 ? 'band-even' : 'band-odd')
    if (sheetName === ANALYTICS && row === 6) classes.push('analytics-total-cell')
  }
  if (getDropdown(sheetName, row, column)) classes.push('has-dropdown')
  if (isCurrencyCell(sheetName, row, column) || isPercentCell(sheetName, row, column)) classes.push('number-cell')
  if (isDateCell(sheetName, row, column)) classes.push('center-cell')
  if (props.engine.doesSheetExist(sheetName)) {
    const raw = props.engine.getCellSerialized({ sheet: props.engine.getSheetId(sheetName), row, col: column })
    if (typeof raw === 'string' && raw.startsWith('=')) classes.push('formula-cell')
  }
  return classes.join(' ')
}

function cellSettings(sheetName) {
  return (row, column) => {
    const meta = {
      className: cellClass(sheetName, row, column),
      renderer: spreadsheetRenderer,
      wordWrap: false,
      trimWhitespace: false,
    }
    const dropdown = getDropdown(sheetName, row, column)
    if (dropdown) {
      meta.type = 'dropdown'
      meta.source = dropdown.options
      meta.allowInvalid = true
      meta.visibleRows = Math.min(12, dropdown.options.length)
    } else if (isDateCell(sheetName, row, column) && row > 0) {
      meta.type = 'date'
      meta.dateFormat = 'YYYY-MM-DD'
      meta.correctFormat = false
      meta.allowInvalid = true
    } else {
      meta.type = 'text'
    }
    return meta
  }
}

function spreadsheetRenderer(instance, td, row, column, prop, value, cellProperties) {
  Handsontable.renderers.BaseRenderer.apply(this, [instance, td, row, column, prop, value, cellProperties])
  const sheetName = props.activeSheet
  td.textContent = formatCell(sheetName, row, column, value)
  td.setAttribute('aria-label', `${cellAddress(row, column)}: ${td.textContent}`)
  return td
}

function rowHeight(sheetName, row) {
  if (sheetName !== DASHBOARD) return row === 0 || (sheetName === ANALYTICS && row === 9) ? 38 : 29
  if (row === 0) return 42
  if (row === 1) return 28
  if (row === 11) return 32
  if (row === 12) return 38
  if (row === 13) return 40
  if (row >= 14) return 31
  return 12
}

function merges(sheetName) {
  if (sheetName !== DASHBOARD) return []
  return [
    { row: 0, col: 1, rowspan: 1, colspan: 14 },
    { row: 1, col: 1, rowspan: 1, colspan: 14 },
    { row: 11, col: 1, rowspan: 1, colspan: 14 },
    { row: 12, col: 1, rowspan: 1, colspan: 2 },
    { row: 12, col: 3, rowspan: 1, colspan: 3 },
    { row: 12, col: 6, rowspan: 1, colspan: 3 },
    { row: 12, col: 9, rowspan: 1, colspan: 4 },
    { row: 12, col: 13, rowspan: 1, colspan: 2 },
  ]
}

function normalizedSheetData(sheetName) {
  const config = sheetConfig[sheetName]
  const serialized = props.engine.getSheetSerialized(props.engine.getSheetId(sheetName))
  return Array.from({ length: Math.max(config.rows, serialized.length) }, (_, row) =>
    Array.from({ length: config.columns }, (_, column) => serialized[row]?.[column] ?? null),
  )
}

function settings(sheetName) {
  const config = sheetConfig[sheetName]
  return {
    formulas: { engine: props.engine, sheetName },
    licenseKey: 'non-commercial-and-evaluation',
    rowHeaders: true,
    colHeaders: true,
    width: '100%',
    height: '100%',
    colWidths: config.widths,
    minCols: config.columns,
    minRows: config.rows,
    rowHeights: row => rowHeight(sheetName, row),
    fixedRowsTop: sheetName === DASHBOARD ? 0 : 1,
    fixedColumnsStart: 0,
    manualColumnResize: true,
    manualRowResize: true,
    manualColumnMove: false,
    manualRowMove: false,
    mergeCells: merges(sheetName),
    contextMenu: sheetName === DASHBOARD ? ['undo', 'redo', 'separator', 'copy', 'cut'] : ['row_above', 'row_below', 'remove_row', 'separator', 'undo', 'redo', 'separator', 'copy', 'cut'],
    copyPaste: true,
    search: true,
    undo: true,
    selectionMode: 'multiple',
    outsideClickDeselects: false,
    autoWrapRow: false,
    autoWrapCol: false,
    wordWrap: false,
    fragmentSelection: false,
    navigableHeaders: false,
    viewportRowRenderingOffset: 20,
    viewportColumnRenderingOffset: 4,
    cells: cellSettings(sheetName),
    beforeChange,
    afterChange,
    afterSelection,
    afterColumnResize: () => emit('structure'),
    afterRowResize: () => emit('structure'),
  }
}

function coerceSpreadsheetInput(value) {
  if (typeof value !== 'string' || value.startsWith('=')) return value
  const trimmed = value.trim()
  if (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(trimmed)) return Number(trimmed)
  if (/^-?(0|[1-9]\d*)(\.\d+)?%$/.test(trimmed)) return Number(trimmed.slice(0, -1)) / 100
  if (/^[₱$]-?\d{1,3}(,\d{3})*(\.\d+)?$/.test(trimmed)) return Number(trimmed.slice(1).replaceAll(',', ''))
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(trimmed)) return Number(trimmed.replaceAll(',', ''))
  if (trimmed === 'TRUE') return true
  if (trimmed === 'FALSE') return false
  return value
}

function beforeChange(changes, source) {
  if (switching || !changes || source === 'loadData') return
  let rejected = false
  const warnings = []
  for (const change of changes) {
    let [row, column, oldValue, newValue] = change
    newValue = coerceSpreadsheetInput(newValue)
    change[3] = newValue
    const rule = getDropdown(props.activeSheet, row, column)
    if (!rule || newValue === null || newValue === '' || rule.options.includes(newValue)) continue
    if (rule.strict) {
      rejected = true
      emit('reject', { row, column, value: newValue, label: rule.label, options: rule.options })
      break
    }
    warnings.push({ row, column, value: newValue, label: rule.label })
  }
  if (rejected) return false
  if (warnings.length) emit('warning', warnings)
  // `beforeChange` is a waterfall hook. Returning `true` would replace the
  // change list for Handsontable's history plugin; an empty return preserves it.
}

function afterChange(changes, source) {
  if (switching || !changes || ['loadData', 'ObserveChanges.change'].includes(source)) return
  // Keep Handsontable's source data and history intact; the Formulas plugin already
  // synchronized these edits to the shared HyperFormula engine.
  emit('change', { changes, source, sheetName: props.activeSheet })
}

function afterSelection(row, column) {
  if (!hot || switching || row < 0 || column < 0) return
  const sheetId = props.engine.getSheetId(props.activeSheet)
  const raw = props.engine.getCellSerialized({ sheet: sheetId, row, col: column })
  const value = props.engine.getCellValue({ sheet: sheetId, row, col: column })
  emit('selection', {
    row,
    column,
    address: cellAddress(row, column),
    raw: raw === null || raw === undefined ? '' : String(raw),
    display: formatCell(props.activeSheet, row, column, value),
    isFormula: typeof raw === 'string' && raw.startsWith('='),
  })
}

function initialize() {
  hot = new Handsontable(container.value, settings(props.activeSheet))
  hot.loadData(normalizedSheetData(props.activeSheet), 'Formulas.switchSheet')
  nextTick(() => {
    hot.selectCell(0, 0)
    emit('ready', hot)
  })
}

function fillMilestoneFormulas(index, amount = 1) {
  if (props.activeSheet !== MILESTONES || !hot) return
  for (let offset = 0; offset < amount; offset += 1) {
    const rowNumber = index + offset + 1
    hot.setDataAtCell(index + offset, 0, `=tbl_Proposals_Masterlist!A${rowNumber}`, 'formulaAutofill')
    hot.setDataAtCell(index + offset, 4, `=IF(OR(B${rowNumber}="",B${rowNumber}=0), , IFERROR(D${rowNumber}/B${rowNumber}, ))`, 'formulaAutofill')
    hot.setDataAtCell(index + offset, 7, `=IF(F${rowNumber}="", , IFERROR(MAX(0, TODAY()-F${rowNumber}), ))`, 'formulaAutofill')
  }
}

function addRow() {
  if (!hot || props.activeSheet === DASHBOARD) return false
  const selected = hot.getSelectedLast()
  const index = selected && selected[0] > 0 && selected[0] < hot.countRows() - 1 ? selected[0] + 1 : Math.max(1, hot.countRows() - 1)
  hot.alter('insert_row_above', index, 1, 'Toolbar.insertRow')
  fillMilestoneFormulas(index)
  hot.selectCell(index, 0)
  emit('structure')
  return true
}

function removeRow() {
  if (!hot || props.activeSheet === DASHBOARD) return false
  const selected = hot.getSelectedLast()
  if (!selected || selected[0] < 0) return false
  hot.alter('remove_row', selected[0], 1, 'Toolbar.removeRow')
  emit('structure')
  return true
}

function find(query) {
  if (!hot) return 0
  const plugin = hot.getPlugin('search')
  const results = query.trim() ? plugin.query(query.trim()) : plugin.query('')
  hot.render()
  if (results.length) {
    hot.selectCell(results[0].row, results[0].col)
    hot.scrollViewportTo(results[0].row, results[0].col)
  }
  return results.length
}

function setSelectedCell(value) {
  if (!hot) return false
  const selected = hot.getSelectedLast()
  if (!selected) return false
  hot.setDataAtCell(selected[0], selected[1], value === '' ? null : value, 'formulaBar')
  hot.selectCell(selected[0], selected[1])
  return true
}

function selectAddress(address) {
  const match = /^\$?([A-Z]+)\$?(\d+)$/i.exec(address.trim())
  if (!match || !hot) return false
  let column = 0
  for (const character of match[1].toUpperCase()) column = column * 26 + character.charCodeAt(0) - 64
  const row = Number(match[2]) - 1
  column -= 1
  if (row < 0 || column < 0 || row >= hot.countRows() || column >= hot.countCols()) return false
  hot.selectCell(row, column)
  hot.scrollViewportTo(row, column)
  return true
}

watch(() => props.activeSheet, async sheetName => {
  if (!hot) return
  switching = true
  hot.getPlugin('formulas').switchSheet(sheetName)
  hot.loadData(normalizedSheetData(sheetName), 'Formulas.switchSheet')
  hot.updateSettings({
    colWidths: sheetConfig[sheetName].widths,
    rowHeights: row => rowHeight(sheetName, row),
    fixedRowsTop: sheetName === DASHBOARD ? 0 : 1,
    mergeCells: merges(sheetName),
    contextMenu: sheetName === DASHBOARD ? ['undo', 'redo', 'separator', 'copy', 'cut'] : ['row_above', 'row_below', 'remove_row', 'separator', 'undo', 'redo', 'separator', 'copy', 'cut'],
    cells: cellSettings(sheetName),
  })
  await nextTick()
  switching = false
  hot.selectCell(0, 0)
  hot.render()
})

onMounted(initialize)
onBeforeUnmount(() => { hot?.destroy(); hot = null })

defineExpose({
  addRow,
  removeRow,
  find,
  setSelectedCell,
  selectAddress,
  undo: () => hot?.getPlugin('undoRedo').undo(),
  redo: () => hot?.getPlugin('undoRedo').redo(),
  focus: () => hot?.selectCell(0, 0),
  getHot: () => hot,
})
</script>

<template>
  <div ref="container" class="spreadsheet-grid" />
</template>
