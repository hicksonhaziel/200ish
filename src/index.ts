export { openCase, type LocalRun } from './node/server.js'
export { attachCase, OutputError } from './node/client.js'
export {
  assess,
  compare,
  parseTraceDocument,
  traceSchema,
  type Trace,
  type Output,
} from './core/report.js'
export { FIXTURE, METHOD, PROGRAM, PAGE_SIZE, TOTAL, type Scenario } from './core/fixture.js'

export { analyzeCsv, parseAccountCsv, type CsvReport, type CsvAnalysis } from './core/csv.js'
export { openReadScript, type ReadStep } from './node/script.js'
