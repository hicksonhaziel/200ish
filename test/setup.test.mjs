import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'

const exec = promisify(execFile)
async function sandbox(t, servers) {
  const dir = await mkdtemp(join(tmpdir(), '200ish setup '))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const fake = (name, script) => writeFile(join(dir, name), '#!/bin/sh\n' + script, { mode: 0o700 })
  await fake(
    'codex',
    `[ "$*" = "mcp list --json" ] || exit 80
echo '${JSON.stringify(servers)}'`,
  )
  await fake('npm', 'echo do-not-leak >&2; exit 1')
  const run = () =>
    exec(process.execPath, ['dist/cli.js', 'setup', 'codex'], {
      env: { HOME: dir, PATH: dir, CODEX_HOME: dir },
    })
  return { dir, run }
}

test('setup keeps existing registrations and skips installation', async (t) => {
  const { dir, run } = await sandbox(t, [{ name: 'twohundredish', enabled: false }])
  const { stdout } = await run()
  assert.match(stdout, /Already registered/)
  assert.ok(!(await readdir(dir)).includes('.200ish'))
})

test('setup cleans failed installations before registering anything', async (t) => {
  const { dir, run } = await sandbox(t, [])
  await assert.rejects(
    run(),
    (e) =>
      e.code === 2 &&
      /Dependency installation failed/.test(e.stderr) &&
      !e.stderr.includes('do-not-leak'),
  )
  assert.deepEqual(await readdir(join(dir, '.200ish')), [])
})
