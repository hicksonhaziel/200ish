import Papa from 'papaparse'
import { expectedIds, FIXTURE, MAX_ROWS, PAGE_COUNT, PAGE_SIZE } from './fixture.js'
import { checkIds } from './report.js'

export const CSV_LIMIT = 3 * 1024 * 1024
const MAX_COLUMNS = 64

export function csvColumns(text: string): string[] {
  if (new TextEncoder().encode(text).length > CSV_LIMIT)
    throw new Error('Choose a CSV up to 3 MiB.')
  const { data, errors } = Papa.parse<string[]>(text, { delimiter: ',', preview: 1, header: false })
  if (errors.length || !data[0]?.length) throw new Error('Include a valid CSV header.')
  if (data[0].length > MAX_COLUMNS) throw new Error('CSV files can have at most 64 columns.')
  return data[0].map((header) => header.trim()).filter((name) => name && name.length <= 128)
}

// Keep the parser local, in string mode. Never interpret formulas or remote
// URLs. A missing record must not silently change data row numbering.
export function parseAccountCsv(text: string, column = 'pubkey'): string[] {
  if (new TextEncoder().encode(text).length > CSV_LIMIT)
    throw new Error('Choose a CSV up to 3 MiB.')
  if (!column.trim()) throw new Error('Choose an account ID column.')
  const ids: string[] = []
  let width = 0
  let key = -1
  const content = text.replace(/^\uFEFF/, '').replace(/(?:\r\n|\r|\n)$/, '')
  Papa.parse<string[]>(content, {
    delimiter: ',',
    header: false,
    dynamicTyping: false,
    skipEmptyLines: false,
    step: ({ data, errors }) => {
      if (errors.length)
        throw new Error('Invalid CSV quoting near data row ' + (ids.length + 1) + '.')
      if (!width) {
        const headers = data.map((v) => v.trim())
        width = headers.length
        if (width > MAX_COLUMNS) throw new Error('CSV files can have at most 64 columns.')
        key = headers.indexOf(column.trim())
        if (key < 0)
          throw new Error('Column not found. Enter the exact header for the account IDs.')
        if (headers.lastIndexOf(column.trim()) !== key)
          throw new Error('That column name appears more than once.')
        return
      }
      if (ids.length >= MAX_ROWS) throw new Error('Choose a file with at most 20,000 data rows.')
      const row = ids.length + 1
      if (data.length !== width) throw new Error('Wrong column count at data row ' + row + '.')
      const id = data[key]!
      if (!id.trim() || id.length > 128)
        throw new Error('Missing or oversized account ID at data row ' + row + '.')
      ids.push(id)
    },
  })
  if (!width) throw new Error('The file is empty. Include a CSV header.')
  return ids
}

export function analyzeCsv(text: string, column = 'pubkey') {
  const ids = parseAccountCsv(text, column)
  const output = checkIds(ids)
  const index = new Map(expectedIds().map((key, i) => [key, i]))
  const pages = Array.from({ length: PAGE_COUNT }, (_, i) => ({
    page: i + 1,
    present: 0,
    repeated: 0,
    missing: PAGE_SIZE,
  }))
  const seen = new Map<string, number>()
  const repeats: { row: number; original: number; page: number | null }[] = []
  const unexpected: { row: number }[] = []
  for (const [i, id] of ids.entries()) {
    const position = index.get(id)
    const page = position === undefined ? null : pages[Math.floor(position / PAGE_SIZE)]!
    const first = seen.get(id)
    if (first !== undefined) {
      repeats.push({ row: i + 1, original: first, page: page?.page ?? null })
      if (page) page.repeated++
    } else {
      seen.set(id, i + 1)
      if (page) {
        page.present++
        page.missing--
      } else unexpected.push({ row: i + 1 })
    }
  }
  const missing = expectedIds().flatMap((id, i) =>
    seen.has(id) ? [] : [{ position: i + 1, page: Math.floor(i / PAGE_SIZE) + 1 }],
  )
  const complete = !output.missing && !output.repeated && !output.unexpected
  // Only this small aggregate is exported by CLI, downloads or copy actions.
  const report = { fixture: FIXTURE, source: 'csv' as const, complete, output, pages }
  return { report, repeats, missing, unexpected }
}

export type CsvAnalysis = ReturnType<typeof analyzeCsv>
export type CsvReport = CsvAnalysis['report']
