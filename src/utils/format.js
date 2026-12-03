export const objectiveCode = value => (value || '').split(':')[0] || '—'
export const objectiveName = value => (value || '').split(':').slice(1).join(':').trim() || value || '—'

export const shortCmi = value => ({
  'Mindoro State University': 'MinSU',
  'Romblon State University': 'RSU',
  'Palawan State University': 'PSU',
  'Marinduque State University': 'MarSU',
  'Western Philippines University': 'WPU',
  'Occidental Mindoro State University': 'OMSU',
  'Occidental Mindoro State College': 'OMSC',
  'University of the Philippines Los Baños': 'UPLB',
  'Batangas State University': 'BatStateU',
  'Central Luzon State University': 'CLSU',
  'Cavite State University': 'CvSU',
}[value] || value || '—')

export const cleanName = value => (value || '').replace(/^(Dr\.|Engr\.|Prof\.)\s*/, '')
export const initials = value => {
  const parts = cleanName(value).replace(/[.,]/g, '').split(/\s+/).filter(Boolean)
  return `${parts[0]?.[0] || ''}${parts.at(-1)?.[0] || ''}`.toUpperCase()
}

export const formatPeso = value => {
  if (!value) return 'No benchmark'
  if (value >= 1_000_000) return `₱${(value / 1_000_000).toFixed(3).replace(/\.?0+$/, '')}M`
  if (value >= 1_000) return `₱${Math.round(value / 1_000)}K`
  return `₱${Number(value).toLocaleString('en-PH')}`
}

export const fullPeso = value => value ? `₱${Number(value).toLocaleString('en-PH', { minimumFractionDigits: 2 })}` : 'Not set'

export const statusTone = status => ({
  Ongoing: 'ongoing',
  Completed: 'completed',
  Proposed: 'proposed',
}[status] || 'neutral')

export const ethicsTone = status => ({
  Cleared: 'cleared',
  Exempted: 'exempted',
  'In Review': 'review',
}[status] || 'neutral')

export const countBy = (items, key) => items.reduce((acc, item) => {
  const value = typeof key === 'function' ? key(item) : item[key]
  acc[value] = (acc[value] || 0) + 1
  return acc
}, {})
