import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const dir = await mkdtemp(join(tmpdir(), '200ish-consumer-'))
const npm = process.env.npm_execpath
if (!npm) throw new Error('Run this check via npm run test:package')
// Even under publish --dry-run the local pack and consumer install need
// real files. Only these temporary operations get their own npm options.
const env = { ...process.env, npm_config_dry_run: 'false', ISH_RPC_URL: '', ISH_DEMO_BUG: '0' }
const node = (...args) => exec(process.execPath, args, { cwd: dir, env, timeout: 120000 })
const cli = (...args) => node('node_modules/200ish/dist/cli.js', ...args)
try {
  const pkg = JSON.parse(await readFile('package.json', 'utf8'))
  const packed = await exec(
    process.execPath,
    [npm, 'pack', '--json', '--foreground-scripts=false', '--pack-destination', dir],
    { env },
  )
  const [{ filename, files }] = JSON.parse(packed.stdout)
  assert.equal(pkg.private, undefined)
  assert.equal(pkg.publishConfig.access, 'public')
  for (const entry of [
    'LICENSE',
    'NOTICE',
    pkg.bin['200ish'],
    'dist/node/setup.js',
    'dist/mcp/check.js',
    'web-dist/200ish.html',
    'docs/mcp.md',
  ]) {
    assert.ok(
      files.some((f) => f.path === entry),
      'Missing ' + entry,
    )
  }
  assert.ok(!files.some((f) => /^(src|test|examples\/alight|node_modules|\.github)\//.test(f.path)))
  assert.ok(!files.some((f) => /\.env|three-day-plan|\.trace\.json/.test(f.path)))
  const consumer = {
    private: true,
    type: 'module',
    dependencies: { '200ish': 'file:./' + filename },
  }
  const install = async () => {
    await writeFile(join(dir, 'package.json'), JSON.stringify(consumer))
    await node(npm, 'install', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline')
  }
  await install()
  const lock = JSON.parse(await readFile(join(dir, 'package-lock.json'), 'utf8'))
  assert.ok(
    !Object.keys(lock.packages).some(
      (k) => k.endsWith('/solami') || k.endsWith('/@solana/web3.js'),
    ),
  )
  await copyFile('examples/rpc/export.test.mjs', join(dir, 'rpc.test.mjs'))
  await copyFile('test/script.test.mjs', join(dir, 'script.test.mjs'))
  await node('--test', 'rpc.test.mjs', 'script.test.mjs')
  await assert.rejects(cli('demo'), (e) => e.code === 2 && /require solami/.test(e.stderr))
  console.log('Independent project verified an on-disk CSV without the SDK.')

  consumer.dependencies.solami = pkg.devDependencies.solami
  consumer.overrides = pkg.overrides
  await install()
  await copyFile('examples/export/export.test.mjs', join(dir, 'sdk.test.mjs'))
  await node('--test', 'sdk.test.mjs')
  const report = JSON.parse((await cli('demo', '--json')).stdout)
  assert.equal(report.before.verdict, 'failed')
  assert.equal(report.after.verdict, 'passed')
  assert.equal(report.sameRequests, true)
  console.log('The packed CLI and SDK test passed with the pinned peer.')
} catch (error) {
  if (error.stdout) console.error(error.stdout)
  if (error.stderr) console.error(error.stderr)
  throw error
} finally {
  await rm(dir, { recursive: true, force: true })
}
