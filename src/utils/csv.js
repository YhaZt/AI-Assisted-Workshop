import { proposalFields } from '../data/portfolio'

export function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    const next = text[i + 1]
    if (char === '"' && quoted && next === '"') {
      cell += '"'
      i += 1
    } else if (char === '"') {
      quoted = !quoted
    } else if (char === ',' && !quoted) {
      row.push(cell)
      cell = ''
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && next === '\n') i += 1
      row.push(cell)
      if (row.some(value => value.trim())) rows.push(row)
      row = []
      cell = ''
    } else {
      cell += char
    }
  }
  row.push(cell)
  if (row.some(value => value.trim())) rows.push(row)
  return rows
}

export function proposalsFromCsv(text) {
  const rows = parseCsv(text.replace(/^\uFEFF/, ''))
  if (rows.length < 2) throw new Error('The CSV needs a header row and at least one proposal.')
  const headers = rows[0].map(value => value.trim())
  const indexOf = name => headers.findIndex(header => header.toLowerCase() === name.toLowerCase())
  const idIndex = indexOf('Proposal_ID')
  const titleIndex = indexOf('Project_Title')
  if (idIndex < 0 || titleIndex < 0) throw new Error('Proposal_ID and Project_Title columns are required.')

  const sourceNames = {
    id: 'Proposal_ID', title: 'Project_Title', abstract: 'Executive_Abstract', cmi: 'Lead_CMI',
    investigator: 'Principal_Investigator', theme: 'NUHRA_Priority_Theme', ethics: 'Ethics_Clearance_Status',
    status: 'Project_Status', objective: 'MHRDC_Strategic_Objective', committee: 'Lead_Committee',
    initiative: 'MHRDC_Strategic_Initiative',
  }

  return rows.slice(1).map(row => Object.fromEntries(proposalFields.map(field => {
    const index = indexOf(sourceNames[field])
    return [field, index >= 0 ? (row[index] || '').trim() : '']
  }))).filter(item => item.id && item.title)
}

function escapeCell(value) {
  const text = String(value ?? '')
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function downloadProposals(items, filename = 'cmi-proposals.csv') {
  const headers = ['Proposal_ID', 'Project_Title', 'Executive_Abstract', 'Lead_CMI', 'Principal_Investigator', 'NUHRA_Priority_Theme', 'Ethics_Clearance_Status', 'Project_Status', 'MHRDC_Strategic_Objective', 'Lead_Committee', 'MHRDC_Strategic_Initiative']
  const lines = [headers, ...items.map(item => proposalFields.map(field => item[field]))]
  const csv = `\uFEFF${lines.map(row => row.map(escapeCell).join(',')).join('\r\n')}`
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
