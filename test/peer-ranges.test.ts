/**
 * Every dependency of a new app satisfies the peer ranges of the Strutvane packages it installs,
 * checked against the npm registry (acceptance 2026-12-29, A-01).
 *
 * What broke: framework 0.5.9 raised its `mysql2` peer to `>=3.27.0` for a security advisory,
 * while this template still pinned `mysql2 3.24.6`. `^0.5.7` resolves to 0.5.9, so every new MySQL
 * app (MySQL is the installer's default) stopped at `npm install` with ERESOLVE. Nothing here
 * caught it: the manifest tests only compare the core-train ranges with each other, and the
 * integration suite installs a framework tarball given to it (or the sibling checkout), not the
 * release npm hands a new app. This suite asks npm itself, so the published peers are the truth
 * and npm's own semver decides (no range logic of ours to get wrong).
 *
 * For each `@strutvane/*` dependency: take the newest release its range resolves to (what
 * `npm install` picks), and for each of its peers that the template also lists, both the lowest
 * version the template's spec allows and the newest one npm would install today must satisfy the
 * peer range. Specs must be exact (`1.2.3`) or caret (`^1.2.3`), so "the lowest allowed" is
 * well defined.
 *
 * Needs the npm registry; it fails, never skips, without it: a silent skip is how the gap stayed
 * open. The template's own `.npmrc` applies (run from `template/`), so the view matches what an
 * app sees, `min-release-age` included.
 */
import { spawn } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { manifest, npmCli, TEMPLATE } from './helpers.ts'

/** One `npm view … --json` result row: a version and, when asked for, its peers. */
interface ViewRow {
  readonly version: string
  readonly peerDependencies?: Readonly<Record<string, string>>
}

const EXACT = /^\d+\.\d+\.\d+$/
const CARET = /^\^(\d+\.\d+\.\d+)$/

/** Run `npm view <spec> <fields> --json` and return its rows, oldest first. */
function npmView(spec: string, fields: readonly string[]): Promise<ViewRow[]> {
  return new Promise((resolveRows, reject) => {
    const child = spawn(process.execPath, [npmCli(), 'view', spec, ...fields, '--json'], {
      cwd: TEMPLATE,
      windowsHide: true,
      env: { ...process.env, npm_config_update_notifier: 'false', npm_config_fund: 'false' },
    })
    let out = ''
    let err = ''
    child.stdout.on('data', (chunk: Buffer) => {
      out += chunk.toString('utf8')
    })
    child.stderr.on('data', (chunk: Buffer) => {
      err += chunk.toString('utf8')
    })
    child.once('error', reject)
    child.once('close', (code) => {
      if (code !== 0) {
        reject(
          new Error(
            `npm view ${spec} failed (exit ${code}); this suite needs the npm registry.\n${err}`,
          ),
        )
        return
      }
      // No matching version prints nothing; one prints an object (or a bare string for a single
      // field); several print an array.
      const text = out.trim()
      if (text === '') {
        resolveRows([])
        return
      }
      const parsed: unknown = JSON.parse(text)
      const list: unknown[] = Array.isArray(parsed) ? parsed : [parsed]
      resolveRows(
        list.map((entry) => (typeof entry === 'string' ? { version: entry } : (entry as ViewRow))),
      )
    })
  })
}

/** Every dependency and devDependency rule of the manifest, by name. */
function templateSpecs(): ReadonlyMap<string, string> {
  const specs = new Map<string, string>()
  for (const rule of [
    ...manifest.packageJson.dependencies,
    ...manifest.packageJson.devDependencies,
  ])
    specs.set(rule.name, rule.value)
  return specs
}

/** The lowest version an exact or caret spec allows. */
function floorOf(spec: string): string | undefined {
  if (EXACT.test(spec)) return spec
  return CARET.exec(spec)?.[1]
}

describe('template dependencies against the published peer ranges (npm registry)', () => {
  const specs = templateSpecs()

  it('names every dependency with an exact version or a caret range', () => {
    for (const [name, spec] of specs)
      expect(floorOf(spec), `${name} "${spec}": use 1.2.3 or ^1.2.3`).toBeDefined()
  })

  it('satisfies every peer of the newest release each @strutvane range installs', async () => {
    const problems: string[] = []
    const core = [...specs].filter(([name]) => name.startsWith('@strutvane/'))
    expect(core.length).toBeGreaterThan(0)
    await Promise.all(
      core.map(async ([name, range]) => {
        const rows = await npmView(`${name}@${range}`, ['version', 'peerDependencies'])
        const newest = rows.at(-1)
        if (newest === undefined) {
          problems.push(`${name}@${range} matches no release on npm`)
          return
        }
        const peers = Object.entries(newest.peerDependencies ?? {}).filter(([peer]) =>
          specs.has(peer),
        )
        await Promise.all(
          peers.map(async ([peer, peerRange]) => {
            const ours = specs.get(peer) ?? ''
            const floor = floorOf(ours)
            const [allowed, installed] = await Promise.all([
              npmView(`${peer}@${peerRange}`, ['version']),
              npmView(`${peer}@${ours}`, ['version']),
            ])
            const versions = new Set(allowed.map((row) => row.version))
            const today = installed.at(-1)?.version
            for (const [what, version] of [
              ['lowest allowed', floor],
              ['installed today', today],
            ] as const)
              if (version === undefined || !versions.has(version))
                problems.push(
                  `${name}@${newest.version} needs ${peer} "${peerRange}", but the template's "${ours}" (${what}: ${version ?? 'none'}) does not satisfy it. Raise ${peer} in skeleton.json and template/package.json to the peer's floor.`,
                )
          }),
        )
      }),
    )
    expect(problems).toEqual([])
  }, 120_000)
})
