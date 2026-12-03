import {
  ArraySize,
  CellError,
  ErrorType,
  FunctionArgumentType,
  FunctionPlugin,
  HyperFormula,
  SimpleRangeValue,
} from 'hyperformula'
import { createSourceWorkbook, sheetNames, WORKBOOK_STORAGE_KEY } from '../data/workbook.js'

// HyperFormula's built-in FILTER currently supports vectors only. Google Sheets
// also filters a two-dimensional range by row. This small compatibility plugin
// preserves the original dashboard FILTER formula rather than replacing it
// with hard-coded results.
class GoogleSheetsFilterPlugin extends FunctionPlugin {
  filter(ast, state) {
    return this.runFunction(ast.args, state, this.metadata('FILTER'), (rangeVals, ...filters) => {
      const vertical = rangeVals.height() > 1 || rangeVals.width() === 1
      for (const filter of filters) {
        const valid = vertical
          ? filter.height() === rangeVals.height() && filter.width() === 1
          : filter.width() === rangeVals.width() && filter.height() === 1
        if (!valid) return new CellError(ErrorType.NA, 'Ranges need to be of equal length.')
      }
      const result = []
      if (vertical) {
        for (let row = 0; row < rangeVals.height(); row += 1) {
          const matches = filters.every(filter => filter.data[row][0] === true)
          if (matches) result.push([...rangeVals.data[row]])
        }
      } else {
        const output = []
        for (let column = 0; column < rangeVals.width(); column += 1) {
          const matches = filters.every(filter => filter.data[0][column] === true)
          if (matches) output.push(rangeVals.data[0][column])
        }
        if (output.length) result.push(output)
      }
      return result.length ? SimpleRangeValue.onlyValues(result) : new CellError(ErrorType.NA, 'No matches are found in FILTER evaluation.')
    })
  }

  filterArraySize(ast, state) {
    if (ast.args.length <= 1) return ArraySize.error()
    const metadata = this.metadata('FILTER')
    const checks = ast.args.map(arg => this.arraySizeForAst(arg, { formulaAddress: state.formulaAddress, arraysFlag: state.arraysFlag || (metadata?.enableArrayArithmeticForArguments ?? false) }))
    return new ArraySize(checks[0].width, Math.max(...checks.map(value => value.height)))
  }
}
GoogleSheetsFilterPlugin.implementedFunctions = {
  FILTER: {
    method: 'filter',
    sizeOfResultArrayMethod: 'filterArraySize',
    enableArrayArithmeticForArguments: true,
    parameters: [{ argumentType: FunctionArgumentType.RANGE }, { argumentType: FunctionArgumentType.RANGE }],
    repeatLastArgs: 1,
  },
}

let compatibilityInstalled = false
export function installGoogleSheetsCompatibility() {
  if (compatibilityInstalled) return
  HyperFormula.unregisterFunction('FILTER')
  HyperFormula.registerFunctionPlugin(GoogleSheetsFilterPlugin)
  compatibilityInstalled = true
}

export const engineOptions = {
  licenseKey: 'gpl-v3',
  useArrayArithmetic: true,
  dateFormats: ['YYYY-MM-DD', 'MM/DD/YYYY'],
  functionArgSeparator: ',',
  decimalSeparator: '.',
  localeLang: 'en-US',
  smartRounding: true,
}

export function populateEngine(engine, sheets) {
  for (const name of sheetNames) {
    if (!engine.doesSheetExist(name)) engine.addSheet(name)
    engine.setSheetContent(engine.getSheetId(name), sheets[name])
  }
  return engine
}

export function createEngine(sheets = null) {
  installGoogleSheetsCompatibility()
  const engine = HyperFormula.buildEmpty(engineOptions)
  return populateEngine(engine, sheets || createSourceWorkbook())
}

export function loadSavedWorkbook() {
  try {
    const raw = localStorage.getItem(WORKBOOK_STORAGE_KEY)
    if (!raw) return null
    const saved = JSON.parse(raw)
    if (saved.version !== 1 || !saved.sheets || !sheetNames.every(name => Array.isArray(saved.sheets[name]))) return null
    return saved.sheets
  } catch {
    return null
  }
}

export function serializeEngine(engine) {
  return Object.fromEntries(sheetNames.map(name => {
    const sheet = engine.getSheetId(name)
    const serialized = engine.getSheetSerialized(sheet).map(row => [...row])
    // ARRAY cells are cached children of a spill anchor, not user-entered
    // values. Saving them would obstruct the anchor with #SPILL on restore.
    serialized.forEach((row, rowIndex) => row.forEach((value, columnIndex) => {
      if (engine.getCellType({ sheet, row: rowIndex, col: columnIndex }) === 'ARRAY') row[columnIndex] = null
    }))
    return [name, serialized]
  }))
}
