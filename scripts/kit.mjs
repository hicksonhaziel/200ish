import { readFileSync, writeFileSync } from 'node:fs'
import { zipSync, strToU8 } from 'fflate'
import { compare } from '200ish'
import { captureExample } from '../dist/node/example.js'

const config = { page: 3, fault: 'once' }
const before = (await captureExample(config, 'keep')).record
const after = (await captureExample(config, 'discard')).record
const check = compare(before, after)
if (!check.sameRequests || check.before.verdict !== 'failed' || check.after.verdict !== 'passed') {
  throw new Error('Expected the two SDK traces to demonstrate the restart bug')
}

const json = (trace) => strToU8(JSON.stringify(trace, null, 2) + '\n')
const archive = zipSync(
  {
    'LICENSE.txt': readFileSync('web-dist/LICENSE.txt'),
    'NOTICE.txt': readFileSync('web-dist/NOTICE.txt'),
    '200ish.html': readFileSync('web-dist/200ish.html'),
    'before.trace.json': json(before),
    'after.trace.json': json(after),
    'README.txt': strToU8(
      [
        '200ish  /  Solami export playground',
        '',
        'Open 200ish.html in a browser. No install or RPC keys needed.',
        'Try Find first repeat, then Discard partial rows.',
        '',
        'Import before.trace.json to inspect a recorded local SDK run.',
        'Choose Compare traces, then open after.trace.json.',
        'Both had the same 13 requests. Only the second file passed.',
        'All 10,000 accounts are synthetic.',
        '',
        'https://github.com/hicksonhaziel/200ish',
        '',
      ].join('\n'),
    ),
  },
  { level: 9, mtime: new Date(2020, 0, 1) },
)
writeFileSync('docs/200ish.zip', archive)
console.log('Offline playground and two SDK traces written to docs/200ish.zip')
