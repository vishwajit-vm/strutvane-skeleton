/**
 * `node strut setup` in a fresh clone (no `.strutvane/local/setup.json`): the installer version
 * recorded in strutvane.json is fetched with `npm pack` and run from that tarball (acceptance
 * 2026-12-15 B-23). `npm exec --package=create-strutvane@x.y.z` applied `min-release-age` without
 * the `.npmrc` exemptions, so a teammate's setup failed for a day after every installer release.
 *
 * A fake `npm-cli.js` (found through `npm_execpath`, as under `npm run`) records every call: the
 * real registry behaviour was checked by hand (see NEXT.md) and is not something a unit test
 * should depend on.
 */
import { spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TEMPLATE } from './helpers.ts'

/**
 * The fake npm. `pack <spec> --pack-destination <dir>` writes `<name>-<version>.tgz` there (or
 * fails when FAKE_PACK_FAIL is set); `exec` records whether the `--package` tarball exists at
 * that moment and exits with FAKE_EXEC_CODE.
 */
const FAKE_NPM = `
const { appendFileSync, existsSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const args = process.argv.slice(2)
const record = (entry) => appendFileSync(process.env.FAKE_LOG, JSON.stringify(entry) + '\\n')
if (args[0] === 'pack') {
  record({ args })
  if (process.env.FAKE_PACK_FAIL) { process.stderr.write('npm error code E404\\n'); process.exit(1) }
  const destination = args[args.indexOf('--pack-destination') + 1]
  const [, version] = /^create-strutvane@(.+)$/.exec(args[1])
  writeFileSync(join(destination, 'create-strutvane-' + version + '.tgz'), 'tarball')
  process.exit(0)
}
if (args[0] === 'exec') {
  const tarball = (args.find((a) => a.startsWith('--package=')) ?? '').slice('--package='.length)
  record({ args, tarballExists: existsSync(tarball) })
  process.exit(Number(process.env.FAKE_EXEC_CODE ?? '0'))
}
record({ args })
process.exit(9)
`

let root = ''
let app = ''
let temp = ''
let log = ''
let npm = ''

beforeEach(() => {
  // The real path: macOS's temp folder is a symlink (/var → /private/var), and strut.js names the
  // project by process.cwd(), which is always resolved.
  root = realpathSync(mkdtempSync(join(tmpdir(), 'sk-setup-')))
  app = join(root, 'my app') // a space, as in many Windows user folders
  temp = join(root, 'tmp')
  mkdirSync(app)
  mkdirSync(temp)
  copyFileSync(join(TEMPLATE, 'strut.js'), join(app, 'strut.js'))
  npm = join(root, 'npm-cli.js')
  writeFileSync(npm, FAKE_NPM)
  log = join(root, 'npm.log')
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

/** `node strut.js setup` with the fake npm and a temp folder of the test's own. */
function setup(manifest: unknown, env: Record<string, string> = {}) {
  writeFileSync(join(app, 'strutvane.json'), JSON.stringify(manifest))
  writeFileSync(log, '')
  // Windows environment names ignore case: drop any inherited spelling of an overridden name.
  const ours: Record<string, string> = {
    npm_execpath: npm,
    FAKE_LOG: log,
    TMPDIR: temp,
    TMP: temp,
    TEMP: temp,
    ...env,
  }
  const overridden = new Set(Object.keys(ours).map((key) => key.toLowerCase()))
  const inherited = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !overridden.has(key.toLowerCase())),
  )
  const result = spawnSync(process.execPath, ['strut.js', 'setup'], {
    cwd: app,
    encoding: 'utf8',
    env: { ...inherited, ...ours },
  })
  const calls = readFileSync(log, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { args: string[]; tarballExists?: boolean })
  return { code: result.status ?? -1, output: `${result.stdout}${result.stderr}`, calls }
}

describe('npm run setup in a fresh clone (B-23)', () => {
  it('packs exactly the recorded installer version, then runs that tarball with --resume', () => {
    const result = setup({ createdWith: 'create-strutvane 0.5.4' })
    expect(result.code).toBe(0)
    expect(result.calls).toHaveLength(2)
    const [pack, exec] = result.calls
    // Exact version, never a range or a tag, fetched by `npm pack` (which honours the exemptions).
    expect(pack?.args.slice(0, 2)).toEqual(['pack', 'create-strutvane@0.5.4'])
    // The tarball is run, not the registry name `npm exec` would age-check without exemptions.
    expect(exec?.args.some((a) => a.startsWith('--package=create-strutvane@'))).toBe(false)
    const tarballArg = exec?.args.find((a) => a.startsWith('--package=')) ?? ''
    expect(tarballArg).toMatch(/create-strutvane-0\.5\.4\.tgz$/)
    expect(tarballArg.startsWith(`--package=${temp}`)).toBe(true)
    expect(exec?.tarballExists).toBe(true)
    expect(exec?.args.slice(-3)).toEqual(['create-strutvane', '--resume', app])
    // The private temp folder is gone afterwards.
    expect(readdirSync(temp)).toEqual([])
  })

  it("passes the installer's exit code back and still cleans up", () => {
    const result = setup({ createdWith: 'create-strutvane 0.5.4' }, { FAKE_EXEC_CODE: '2' })
    expect(result.code).toBe(2)
    expect(readdirSync(temp)).toEqual([])
  })

  it('a failed download stops with what to do, runs nothing and cleans up', () => {
    const result = setup({ createdWith: 'create-strutvane 0.5.4' }, { FAKE_PACK_FAIL: '1' })
    expect(result.code).toBe(1)
    expect(result.output).toContain('npm could not download create-strutvane@0.5.4')
    expect(result.output).toContain('npm run setup')
    expect(result.calls.map((call) => call.args[0])).toEqual(['pack'])
    expect(readdirSync(temp)).toEqual([])
  })

  it('a damaged or missing installer record fetches nothing', () => {
    for (const createdWith of [undefined, 'create-strutvane latest', 'create-strutvane 1.0.0 x']) {
      const result = setup(createdWith === undefined ? {} : { createdWith })
      expect(result.code).toBe(1)
      expect(result.output).toContain('strutvane.json does not say which create-strutvane')
      expect(result.calls).toEqual([])
    }
  })

  it('the installer that made this copy is used while it exists (no npm at all)', () => {
    const entry = join(root, 'installer.cjs')
    writeFileSync(entry, 'process.exit(process.argv.at(-1) === process.cwd() ? 0 : 5)')
    mkdirSync(join(app, '.strutvane', 'local'), { recursive: true })
    writeFileSync(
      join(app, '.strutvane', 'local', 'setup.json'),
      JSON.stringify({ resumeWith: [process.execPath, entry, '--resume'] }),
    )
    const result = setup({ createdWith: 'create-strutvane 0.5.4' })
    expect(result.code).toBe(0)
    expect(result.calls).toEqual([])
    expect(existsSync(entry)).toBe(true)
  })
})
