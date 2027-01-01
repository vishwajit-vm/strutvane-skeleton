import { describe, expect, it } from 'vitest'
import { type Answers, ManifestError, resolveAnswers } from '../src/manifest.ts'
import {
  applyBlocks,
  fillPlaceholders,
  PLACEHOLDER,
  type RenderedFile,
  renderSkeleton,
} from '../src/render.ts'
import { everyRendering, manifest, ROOT, templateText } from './helpers.ts'

const render = (given: Readonly<Record<string, string | boolean>> = {}): RenderedFile[] =>
  renderSkeleton({ root: ROOT, manifest, answers: resolveAnswers(manifest, given) })

const fileOf = (files: readonly RenderedFile[], path: string): string => {
  const file = files.find((candidate) => candidate.path === path)
  if (file === undefined) throw new Error(`${path} was not rendered`)
  return file.content
}

const placeholdersIn = (text: string): string[] =>
  [...text.matchAll(PLACEHOLDER)].map((match) => match[1] ?? '')

describe('placeholders', () => {
  it('every {{NAME}} in the template is declared in skeleton.json', () => {
    for (const file of manifest.files)
      for (const name of placeholdersIn(templateText(file.path)))
        expect(manifest.placeholders, `${file.path} uses {{${name}}}`).toHaveProperty(name)
  })

  it('every declared placeholder is used somewhere', () => {
    const used = new Set(manifest.files.flatMap((file) => placeholdersIn(templateText(file.path))))
    for (const name of Object.keys(manifest.placeholders))
      expect(used.has(name), `{{${name}}} is never used`).toBe(true)
  })

  it('placeholders and @strut blocks appear only in template-mode files', () => {
    for (const file of manifest.files.filter((entry) => entry.mode !== 'template')) {
      const text = templateText(file.path)
      expect(placeholdersIn(text), file.path).toEqual([])
      expect(text, file.path).not.toMatch(/@strut:(if|endif)/)
    }
  })

  it('all resolve, for every combination of answers (no {{ or @strut marker is left)', () => {
    expect(everyRendering().length).toBe(972)
    for (const { files } of everyRendering()) {
      for (const file of files) {
        expect(file.content, file.path).not.toMatch(/\{\{|\}\}/)
        expect(file.content, file.path).not.toMatch(/@strut:(if|endif)/)
      }
    }
  })
})

describe('package.json', () => {
  it('rendering the defaults reproduces template/package.json exactly', () => {
    expect(fileOf(render(), 'package.json')).toBe(
      templateText('package.json').replace('{{APP_NAME}}', 'my-app'),
    )
  })

  it('is valid JSON with only answer-matching dependencies, for every combination', () => {
    for (const { answers, files } of everyRendering()) {
      const pkg = JSON.parse(fileOf(files, 'package.json')) as {
        dependencies: Record<string, string>
        devDependencies: Record<string, string>
        scripts: Record<string, string>
      }
      const deps = Object.keys(pkg.dependencies)
      expect(deps).toContain('@strutvane/framework')
      expect(deps.includes('@strutvane/ui')).toBe(answers['ui'] !== 'none')
      expect(deps.includes('@strutvane/auth')).toBe(answers['auth'] !== 'none')
      expect(deps.includes('mysql2')).toBe(answers['database'] === 'mysql')
      expect(deps.includes('pg')).toBe(answers['database'] === 'postgres')
      const designs = deps.filter((dep) => dep.startsWith('@strutvane/design-'))
      expect(designs).toEqual(
        answers['ui'] === 'none' ? [] : [`@strutvane/design-${answers['design']}`],
      )
      expect('vitest' in pkg.devDependencies).toBe(answers['testing'] !== 'none')
      expect('test' in pkg.scripts).toBe(answers['testing'] !== 'none')
      // Absorbed packages would install a second kernel next to the framework.
      for (const absorbed of ['contracts', 'core', 'cli', 'devkit', 'logs'])
        expect(deps).not.toContain(`@strutvane/${absorbed}`)
    }
  })
})

describe('answer-dependent files', () => {
  it('an API-only app has no UI files and no UI packages', () => {
    const paths = render({ ui: 'none' }).map((file) => file.path)
    expect(paths.filter((path) => path.startsWith('resources/'))).toEqual([])
    expect(paths).not.toContain('vite.config.ts')
    expect(paths).not.toContain('config/ui.ts')
    expect(fileOf(render({ ui: 'none' }), 'README.md')).not.toContain('## Design')
  })

  it('a teams app says how to get a first team, a policy and team sample data', () => {
    const teams = fileOf(render({ teams: true }), 'README.md')
    expect(teams).toContain('node strut tenant:create')
    expect(teams).toContain('node strut make:policy Post')
    expect(teams).toContain('--tenant <team id>')
    // Without teams none of it applies, and the markers never leak into the app's README.
    const plain = fileOf(render({ teams: false }), 'README.md')
    expect(plain).not.toContain('tenant:create')
    expect(plain).not.toContain('@strut:')
    expect(teams).not.toContain('@strut:')
  })

  it('a full app gets the chosen design everywhere', () => {
    const files = render({ design: 'vivid' })
    expect(fileOf(files, 'config/ui.ts')).toContain("design: 'vivid'")
    expect(fileOf(files, 'resources/ui/main.tsx')).toContain(
      "import * as designs from '@strutvane/design-vivid'",
    )
    expect(fileOf(files, 'resources/ui/main.tsx')).toContain("const design = designs['vivid']")
  })

  it('a full app gets Strata, the official design, when no design is chosen', () => {
    const files = render()
    expect(fileOf(files, 'config/ui.ts')).toContain("design: 'strata'")
    expect(fileOf(files, 'resources/ui/main.tsx')).toContain(
      "import * as designs from '@strutvane/design-strata'",
    )
    const pkg = JSON.parse(fileOf(files, 'package.json')) as {
      readonly dependencies: Readonly<Record<string, string>>
    }
    expect(Object.keys(pkg.dependencies).filter((name) => name.includes('/design-'))).toEqual([
      '@strutvane/design-strata',
    ])
  })

  it('F-17: with a UI, / is the UI (no server route, no welcome page); API-only apps keep the welcome page', () => {
    for (const ui of ['admin', 'blank'] as const) {
      const files = render({ ui })
      const web = fileOf(files, 'routes/web.ts')
      expect(web).toContain('export default defineRoutes(\n  // `/` belongs to the UI')
      expect(web).not.toContain("router.get('/'")
      expect(web).not.toContain('WelcomeController')
      expect(files.map((file) => file.path)).not.toContain(
        'app/http/controllers/welcome.controller.ts',
      )
    }
    const api = render({ ui: 'none' })
    const web = fileOf(api, 'routes/web.ts')
    expect(web).toContain("(router) => [router.get('/', WelcomeController).name('welcome')],")
    expect(web).not.toContain('belongs to the UI')
    const welcome = fileOf(api, 'app/http/controllers/welcome.controller.ts')
    expect(welcome).toContain('href="/api/health"')
    expect(welcome).toContain('href="/up"')
  })

  it('F-25: a feature test migrates the test database (never DB_DATABASE) before it boots the app', () => {
    const files = render({ testing: 'vitest' })
    const helper = fileOf(files, 'tests/support/test-database.ts')
    expect(helper).toContain('databaseSettings({ ...env, DB_DATABASE: test }, ROOT)')
    // The env checks (empty, same as DB_DATABASE, a URL, a non-test name) run first.
    expect(helper).toContain('const test = testDatabaseFrom(env)')
    const guard = fileOf(files, 'tests/support/test-database-guard.ts')
    expect(guard).toContain('DB_TEST_DATABASE is the same as DB_DATABASE')
    expect(guard).toMatch(/for \(const key of \['DB_URL', 'DB_MIGRATION_URL'\]\)/)
    // Code only, comments aside.
    const code = helper
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('//'))
      .join('\n')
    expect(code).toContain('runMigrations(')
    // S-01: the only destructive call is the rebuild (migrate:fresh), and it comes after the
    // server confirmed the connected database is the test one. Never reset, rollback or a raw drop.
    expect(code).not.toMatch(/resetMigrations|rollbackMigrations|refreshMigrations|DROP\s/)
    expect(code.match(/freshMigrations\(/g)).toHaveLength(1)
    expect(code.indexOf('await connectedDatabase(connection)')).toBeGreaterThan(-1)
    expect(code.indexOf('await connectedDatabase(connection)')).toBeLessThan(
      code.indexOf('await freshMigrations('),
    )
    const health = fileOf(files, 'tests/feature/health.test.ts')
    expect(health.indexOf('await migrateTestDatabase()')).toBeGreaterThan(-1)
    expect(health.indexOf('await migrateTestDatabase()')).toBeLessThan(
      health.indexOf('await app.boot()'),
    )
    // S-01: a hook timeout of its own (API-only apps get no installer vitest.config.ts).
    expect(health).toMatch(/await app\.boot\(\)\n\}, 120_000\)/)
    const without = render({ testing: 'none' }).map((file) => file.path)
    expect(without).not.toContain('tests/support/test-database.ts')
    expect(without).not.toContain('tests/support/test-database-guard.ts')
  })

  it('no sign-in means no auth config', () => {
    expect(render({ auth: 'none' }).map((file) => file.path)).not.toContain('config/auth.ts')
  })

  it('AUTH-2: with sign-in the auth provider is registered at boot; without it, not', () => {
    for (const auth of ['email', 'magic-link']) {
      const providers = fileOf(render({ auth }), 'bootstrap/providers.ts')
      expect(providers).toContain("import auth from '@strutvane/auth/provider'")
      // The mail binding (app/providers/auth-mail.provider.ts) runs before auth, which needs it.
      expect(providers).toMatch(
        /\[\n {2}AppServiceProvider,\n {2}\/\/ [^\n]*\n {2}AuthMailServiceProvider,\n {2}auth,\n\]/,
      )
      expect(providers).not.toContain('@strut:')
    }
    const none = fileOf(render({ auth: 'none' }), 'bootstrap/providers.ts')
    expect(none).not.toContain('@strutvane/auth')
    expect(none).toMatch(/\[\n {2}AppServiceProvider,\n\]/)
  })

  it('config/index.ts registers every config file, the plain-data ones included', () => {
    for (const combo of [
      { auth: 'email', ui: 'admin' },
      { auth: 'magic-link', ui: 'none' },
      { auth: 'none', ui: 'blank' },
      { auth: 'none', ui: 'none' },
    ]) {
      const files = render(combo)
      const index = fileOf(files, 'config/index.ts')
      const where = JSON.stringify(combo)
      expect(index, where).not.toContain('@strut:')
      // Every config/*.ts file of the rendering is imported, and nothing it doesn't have.
      const configs = files
        .map((file) => file.path)
        .filter((path) => /^config\/[a-z]+\.ts$/.test(path) && path !== 'config/index.ts')
        .map((path) => path.slice('config/'.length, -'.ts'.length))
      for (const name of configs)
        expect(index, `${where}: ${name}`).toContain(`from './${name}.ts'`)
      expect(index.match(/from '\.\/[a-z]+\.ts'/g)?.length, where).toBe(configs.length)
      expect(index.includes('auth: defineConfig(() => authSettings)'), where).toBe(
        combo.auth !== 'none',
      )
      expect(index.includes('ui: defineConfig(() => uiSettings)'), where).toBe(combo.ui !== 'none')
      expect(index, where).toContain('tenancy: defineConfig(() => tenancySettings)')
    }
  })

  it('with sign-in, auth mail is bound (AuthMailerToken); without it, no mail files', () => {
    const files = render({ auth: 'email' })
    const provider = fileOf(files, 'app/providers/auth-mail.provider.ts')
    expect(provider).toContain('app.container.singleton(AuthMailerToken')
    expect(provider).toContain("join(app.basePath, 'storage', 'logs', 'mail.log')")
    expect(files.map((file) => file.path)).toContain('app/mail/auth-mailer.ts')
    const none = render({ auth: 'none' }).map((file) => file.path)
    expect(none).not.toContain('app/mail/auth-mailer.ts')
    expect(none).not.toContain('app/providers/auth-mail.provider.ts')
  })

  it('--teams: the users table is shared on purpose ({ global: true }), so seeders can use it', () => {
    const migration = fileOf(
      render({ teams: true }),
      'database/migrations/0001_01_01_000000_create_users_table.ts',
    )
    expect(migration).toMatch(/\},\s*\{ global: true \},?\s*\)/)
  })

  it('UI-1/UI-2: the UI uses VITE_API_URL (default /api), and asks for workspaces only with teams', () => {
    const off = fileOf(render({ teams: false }), 'resources/ui/main.tsx')
    expect(off).toContain("const apiUrl = import.meta.env['VITE_API_URL'] ?? '/api'")
    expect(off).toContain('apiUrl={apiUrl}')
    expect(off).toContain('tenancy={false}')
    expect(off).not.toContain('@strut:')
    expect(fileOf(render({ teams: true }), 'resources/ui/main.tsx')).not.toContain('tenancy=')
  })

  it('the API is served under /api, like Laravel, matching auth and the UI (never /api/v1)', () => {
    for (const answers of [{}, { auth: 'none' }, { teams: true }] as const) {
      const files = render(answers)
      expect(fileOf(files, 'bootstrap/app.ts')).toContain("apiPrefix: '/api'")
      expect(fileOf(files, 'tests/feature/health.test.ts')).toContain('http://localhost/api/health')
      // No file of a new app names a versioned API: one prefix everywhere.
      for (const file of files) expect(file.content, file.path).not.toContain('/api/v1')
    }
  })

  it('#20 (B-18): the apiPrefix comment names VITE_API_URL only with a UI, @strutvane/auth only with sign-in', () => {
    // The comment block right above withRouting, as one line of text.
    const comment = (files: readonly RenderedFile[]): string => {
      const lines = fileOf(files, 'bootstrap/app.ts').split('\n')
      const at = lines.findIndex((line) => line.includes('.withRouting('))
      const start = lines.slice(0, at).findLastIndex((line) => !line.trimStart().startsWith('//'))
      return lines
        .slice(start + 1, at)
        .map((line) => line.trim().replace(/^\/\/ ?/, ''))
        .join(' ')
    }
    for (const { answers, files } of everyRendering()) {
      const where = `ui=${answers['ui']} auth=${answers['auth']}`
      const text = comment(files)
      // Every app: where the API is and the two places to change together.
      expect(text, where).toContain('The API lives under /api, like Laravel.')
      expect(text, where).toContain('change it here and in config/api.ts, together.')
      expect(text.includes('VITE_API_URL'), where).toBe(answers['ui'] !== 'none')
      expect(text.includes('@strutvane/auth'), where).toBe(answers['auth'] !== 'none')
      expect(fileOf(files, 'bootstrap/app.ts'), where).not.toContain('@strut:')
    }
    // An API-only app (the issue's case) has no Vite and no UI files at all.
    const apiOnly = render({ ui: 'none' })
    expect(comment(apiOnly)).not.toMatch(/VITE|\bUI\b/)
    expect(apiOnly.some((file) => file.path === 'vite.config.ts')).toBe(false)
    // The default (full) app still says how the UI follows a new prefix.
    expect(comment(render())).toContain(
      'The UI calls /api while VITE_API_URL is unset: set VITE_API_URL in .env to the new path too.',
    )
  })

  it('SKEL-3: every app gets LF line endings (.gitattributes)', () => {
    for (const { files } of everyRendering())
      expect(fileOf(files, '.gitattributes')).toContain('* text=auto eol=lf')
  })

  it("every app's .npmrc keeps the supply-chain guards and installs our own new releases at once (tooling#3)", () => {
    for (const { files } of everyRendering()) {
      const lines = fileOf(files, '.npmrc').split('\n')
      for (const line of [
        'ignore-scripts=true',
        'strict-allow-scripts=true',
        'min-release-age=1',
        'allow-git=none',
        'engine-strict=true',
        // `@strutvane/*` doesn't match the unscoped packages, so each is exempted by name.
        'min-release-age-exclude[]=@strutvane/*',
        'min-release-age-exclude[]=strutvane',
        'min-release-age-exclude[]=create-strutvane',
        'prefer-online=true',
      ])
        expect(lines, line).toContain(line)
      // Only our own packages skip the one-day wait.
      expect(lines.filter((line) => line.startsWith('min-release-age-exclude[]='))).toEqual([
        'min-release-age-exclude[]=@strutvane/*',
        'min-release-age-exclude[]=strutvane',
        'min-release-age-exclude[]=create-strutvane',
      ])
    }
  })

  it('SQLite lists the server keys too (decision #132), with values that need no server; a server engine gets its own', () => {
    const sqlite = fileOf(render({ database: 'sqlite' }), '.env.example')
    expect(sqlite).toContain('DB_CONNECTION=sqlite\nDB_DATABASE=database/database.sqlite\n')
    expect(sqlite).toMatch(/^DB_HOST=127\.0\.0\.1$/m)
    expect(sqlite).toMatch(/^DB_PORT=$/m)
    expect(sqlite).toMatch(/^DB_USERNAME=$/m)
    // Set, never only commented out (decision #132), and ignored while DB_CONNECTION=sqlite.
    expect(sqlite).not.toMatch(/^# DB_HOST=/m)
    const postgres = fileOf(render({ database: 'postgres', name: 'acme-portal' }), '.env.example')
    expect(postgres).toContain('DB_CONNECTION=pgsql\n')
    expect(postgres).toContain('DB_PORT=5432\n')
    expect(postgres).toContain('DB_DATABASE=acme_portal\n')
    expect(postgres).toContain('DB_TEST_DATABASE=acme_portal_test\n')
  })

  it('Docker mode points the database host at the compose service', () => {
    expect(fileOf(render({ docker: true }), '.env.example')).toContain('DB_HOST=db\n')
  })

  it('no tests means no tests folder', () => {
    expect(render({ testing: 'none' }).some((file) => file.path.startsWith('tests/'))).toBe(false)
  })

  it('is deterministic', () => {
    expect(render({ name: 'acme' })).toEqual(render({ name: 'acme' }))
  })
})

describe('applyBlocks', () => {
  const answers: Answers = resolveAnswers(manifest, { ui: 'none', database: 'sqlite' })

  it('keeps or drops blocks, nested, and always removes the marker lines', () => {
    const text = [
      'a',
      '# @strut:if ui not none',
      'ui',
      '# @strut:endif',
      '// @strut:if database is sqlite,mysql',
      'db',
      '  <!-- @strut:if ui is none -->',
      'nested',
      '  <!-- @strut:endif -->',
      '// @strut:endif',
      'z',
    ].join('\n')
    expect(applyBlocks(text, answers, 'x')).toBe('a\ndb\nnested\nz')
  })

  it('refuses unbalanced blocks, unknown answers and markers inside other text', () => {
    expect(() => applyBlocks('# @strut:if ui is none\nx', answers, 'f')).toThrow(
      /without @strut:endif/,
    )
    expect(() => applyBlocks('x\n# @strut:endif', answers, 'f')).toThrow(/without @strut:if/)
    expect(() => applyBlocks('# @strut:if colour is red\n# @strut:endif', answers, 'f')).toThrow(
      /unknown answer "colour"/,
    )
    expect(() => applyBlocks('const a = 1 // @strut:if ui is none', answers, 'f')).toThrow(
      /whole comment line/,
    )
  })
})

describe('fillPlaceholders', () => {
  it('replaces known placeholders and refuses unknown or malformed ones', () => {
    expect(fillPlaceholders('n={{A}}, {{ A }}', { A: 'x' }, 'f')).toBe('n=x, x')
    expect(() => fillPlaceholders('{{B}}', { A: 'x' }, 'f')).toThrow(ManifestError)
    expect(() => fillPlaceholders('{{a-b}}', { A: 'x' }, 'f')).toThrow(/is not a placeholder/)
  })
})
