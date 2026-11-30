/**
 * The rendered `config/filesystems.ts` and the storage folders it points at.
 *
 * Why these checks: from @strutvane/framework branch `v2/app-runtime` the boot refuses
 * (`invalid_filesystems_config`) two local disks whose roots are the same folder or nested, because
 * a private disk around the public one would make private files reachable through the public
 * mount or `storage:link`. The old template had `local` at `storage/app` around `public` at
 * `storage/app/public`, so every new app would have failed to start. The rule below mirrors the
 * framework's `assertSeparateRoot` (framework `src/runtime/storage-config.ts`); the skeleton
 * cannot import the framework itself (nothing here depends on unpublished packages), and the
 * template file imports `defineConfig` from it, so the disks are read from the file's syntax
 * tree instead of by running it.
 *
 * The folders must also exist in a fresh clone: each disk root ships a `.gitignore` that keeps the
 * folder and ignores its contents, and the parent `storage/app/.gitignore` must not ignore the
 * folder itself (git never looks inside an ignored folder, so its `.gitignore` would be lost).
 */
import { posix } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { everyRendering, templateText } from './helpers.ts'

interface Disk {
  readonly name: string
  readonly driver: string | undefined
  readonly root: string | undefined
}

/** The text of a string literal (or a template literal without substitutions), else undefined. */
function literalText(node: ts.Expression): string | undefined {
  return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)
    ? node.text
    : undefined
}

/** The name of a property as written (`local`, `'local'`), else undefined. */
function propertyName(name: ts.PropertyName): string | undefined {
  return ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : undefined
}

/**
 * The disks of a `config/filesystems.ts` source: every property of the object literal assigned to
 * `disks`, with its `driver` and `root` when they are plain strings.
 */
function disksOf(source: string): Disk[] {
  const file = ts.createSourceFile('filesystems.ts', source, ts.ScriptTarget.Latest, true)
  const disks: Disk[] = []
  const visit = (node: ts.Node): void => {
    if (
      ts.isPropertyAssignment(node) &&
      propertyName(node.name) === 'disks' &&
      ts.isObjectLiteralExpression(node.initializer)
    ) {
      for (const disk of node.initializer.properties) {
        if (!ts.isPropertyAssignment(disk) || !ts.isObjectLiteralExpression(disk.initializer))
          throw new Error(
            `a disk in config/filesystems.ts is not a plain object: ${disk.getText()}`,
          )
        const setting = (key: string): string | undefined => {
          for (const property of (disk.initializer as ts.ObjectLiteralExpression).properties)
            if (ts.isPropertyAssignment(property) && propertyName(property.name) === key)
              return literalText(property.initializer)
          return undefined
        }
        disks.push({
          name: propertyName(disk.name) ?? disk.name.getText(),
          driver: setting('driver'),
          root: setting('root'),
        })
      }
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return disks
}

/**
 * Whether two roots are the same folder or one sits inside the other. Compared case-insensitively
 * on every platform: the framework folds case on Windows and macOS, and the template must boot on
 * all of them.
 */
function overlaps(first: string, second: string): boolean {
  const fold = (path: string): string => posix.normalize(path).replace(/\/+$/, '').toLowerCase()
  const within = (inner: string, outer: string): boolean =>
    fold(inner) === fold(outer) || fold(inner).startsWith(`${fold(outer)}/`)
  return within(first, second) || within(second, first)
}

/** The first pair of local disks whose roots overlap, if any (what the framework refuses). */
function overlappingPair(disks: readonly Disk[]): [Disk, Disk] | undefined {
  const local = disks.filter((disk) => disk.driver === 'local')
  for (const [index, disk] of local.entries())
    for (const other of local.slice(index + 1))
      if (disk.root !== undefined && other.root !== undefined && overlaps(disk.root, other.root))
        return [disk, other]
  return undefined
}

const TEMPLATE_DISKS = disksOf(templateText('config/filesystems.ts'))

describe('the nesting rule (mirrors the framework boot check)', () => {
  it('refuses the old layout, shared folders, case-only differences and trailing slashes', () => {
    const disk = (name: string, root: string): Disk => ({ name, driver: 'local', root })
    expect(
      overlappingPair([disk('local', 'storage/app'), disk('public', 'storage/app/public')]),
    ).toBeDefined()
    expect(overlappingPair([disk('a', 'storage/app'), disk('b', 'storage/app/')])).toBeDefined()
    expect(overlappingPair([disk('a', 'storage/App'), disk('b', 'storage/app/x')])).toBeDefined()
    expect(
      overlappingPair([disk('a', 'storage/app/./x'), disk('b', 'storage/app/x')]),
    ).toBeDefined()
  })

  it('accepts siblings, including ones that share a name prefix', () => {
    const disk = (name: string, root: string): Disk => ({ name, driver: 'local', root })
    expect(
      overlappingPair([disk('local', 'storage/app/private'), disk('public', 'storage/app/public')]),
    ).toBeUndefined()
    expect(
      overlappingPair([disk('a', 'storage/app/pub'), disk('b', 'storage/app/public')]),
    ).toBeUndefined()
  })
})

describe('config/filesystems.ts', () => {
  it('declares a private local disk and a public disk in their own folders', () => {
    expect(TEMPLATE_DISKS).toEqual([
      { name: 'local', driver: 'local', root: 'storage/app/private' },
      { name: 'public', driver: 'local', root: 'storage/app/public' },
    ])
  })

  it('gives every local disk a plain, relative root inside storage/ (resolved from the project root)', () => {
    for (const disk of TEMPLATE_DISKS.filter((candidate) => candidate.driver === 'local')) {
      expect(disk.root, `disks.${disk.name}.root`).toBeTypeOf('string')
      const root = disk.root ?? ''
      expect(posix.isAbsolute(root), root).toBe(false)
      expect(posix.normalize(root), root).toBe(root)
      expect(root.startsWith('storage/'), root).toBe(true)
    }
  })

  it('boots-valid for every answer combination: no local disk root is shared or nested', () => {
    for (const { answers, files } of everyRendering()) {
      const config = files.find((file) => file.path === 'config/filesystems.ts')
      expect(config, JSON.stringify(answers)).toBeDefined()
      const pair = overlappingPair(disksOf(config?.content ?? ''))
      expect(pair, `${JSON.stringify(answers)}: ${JSON.stringify(pair)}`).toBeUndefined()
    }
  })

  it('ships every local disk folder in every rendering, kept empty by its own .gitignore', () => {
    for (const { answers, files } of everyRendering()) {
      const byPath = new Map(files.map((file) => [file.path, file.content]))
      for (const disk of TEMPLATE_DISKS.filter((candidate) => candidate.driver === 'local'))
        expect(
          byPath.get(`${disk.root}/.gitignore`),
          `${disk.root} ${JSON.stringify(answers)}`,
        ).toBe('*\n!.gitignore\n')
    }
  })

  it('lets git see each disk folder under storage/app (an ignored folder loses its .gitignore)', () => {
    const lines = templateText('storage/app/.gitignore').split('\n')
    expect(lines[0]).toBe('*')
    for (const disk of TEMPLATE_DISKS) {
      const folder = posix.relative('storage/app', disk.root ?? '')
      expect(lines, `storage/app/.gitignore must un-ignore ${folder}/`).toContain(`!${folder}/`)
    }
    expect(lines).toContain('!.gitignore')
  })
})
