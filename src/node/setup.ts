import { execFile } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { checkMcp } from '../mcp/check.js'

const exec = promisify(execFile)
const name = 'twohundredish'

async function configured() {
  // Never echo the rest of the user's MCP configuration.
  try {
    const { stdout } = await exec('codex', ['mcp', 'list', '--json'])
    const servers: { name: string }[] = JSON.parse(stdout)
    return servers.some((s) => s.name === name)
  } catch {
    throw new Error('Cannot read Codex settings. Check that codex mcp list works in this shell.')
  }
}

export async function setupCodex() {
  if (await configured()) {
    console.log('Already registered. Kept your settings. Check with codex mcp get ' + name)
    return
  }

  // npx caches are disposable. Give Codex a stable, isolated Node runtime.
  const pkg = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'))
  const parent = join(homedir(), '.200ish')
  await mkdir(parent, { recursive: true, mode: 0o700 })
  const dir = await mkdtemp(join(parent, 'codex-' + pkg.version + '-'))
  const cli = join(dir, 'dist', 'cli.js')
  try {
    console.log('Installing 200ish and the example SDK in ' + dir)
    await cp(new URL('../', import.meta.url), join(dir, 'dist'), { recursive: true })
    for (const file of ['LICENSE', 'NOTICE']) {
      await cp(new URL('../../' + file, import.meta.url), join(dir, file))
    }
    const runtime = {
      private: true,
      type: 'module',
      version: pkg.version,
      dependencies: { ...pkg.dependencies, solami: pkg.peerDependencies.solami },
      overrides: pkg.overrides,
    }
    await writeFile(join(dir, 'package.json'), JSON.stringify(runtime, null, 2))
    const args = [
      'install',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '--prefer-offline',
      '--prefix',
      dir,
    ]
    try {
      await exec('npm', args, { cwd: dir, timeout: 300000 })
    } catch {
      throw new Error(
        'Dependency installation failed. Check npm and registry access, then retry setup.',
      )
    }
    await checkMcp(cli)
    if (await configured()) throw new Error('Codex settings changed during setup. Run setup again.')
    await exec('codex', ['mcp', 'add', name, '--', process.execPath, cli, 'mcp'])
  } catch (error) {
    await rm(dir, { recursive: true, force: true })
    throw error
  }
  console.log(
    'Connected. Open a new Codex chat and ask twohundredish to call run_example on page 3.',
  )
  console.log('Disconnect with codex mcp remove ' + name)
}
