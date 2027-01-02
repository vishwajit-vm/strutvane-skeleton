import { describe, expect, it } from 'vitest'
import { resolveAnswers } from '../src/manifest.ts'
import { type RenderedFile, renderSkeleton } from '../src/render.ts'
import {
  CONNECTION_0_5_1_DEFAULTS,
  CONNECTION_SUFFIXES,
  DEFAULT_CONNECTION_KEYS,
  FRAMEWORK_DIRECT_KEYS,
  MAIL_KEYS,
  NOT_ENV_FILE_KEYS,
  QUERY_CANCEL_DEFAULTS,
  QUEUE_KEYS,
  REDIS_KEYS,
  REQUIRE_HTTPS_EXAMPLE_LINE,
  REQUIRE_HTTPS_KEY,
  SERVER_LIMIT_DEFAULTS,
} from './framework-env-keys.ts'
import { everyRendering, manifest, ROOT, templateText, walk } from './helpers.ts'

/**
 * Keys read outside the template's config files (decision #132: every key is listed): the
 * framework's own reads, the secrets it reads from the environment only (so they stay out of the
 * config tree), and `@strutvane/redis`. The lists are copied from their sources
 * (test/framework-env-keys.ts says where and when).
 */
const READ_BY_FRAMEWORK: readonly string[] = [
  ...DEFAULT_CONNECTION_KEYS,
  ...FRAMEWORK_DIRECT_KEYS,
  'LOG_SLACK_WEBHOOK_URL',
  ...REDIS_KEYS,
  ...MAIL_KEYS,
  ...QUEUE_KEYS,
]

/** Keys whose value is a secret or holds one (a URL can carry a password): always empty. */
const SECRET =
  /^(APP_KEY|APP_PREVIOUS_KEYS)$|^(?!APP_URL$).*_URL$|PASSWORD|SECRET|TOKEN|WEBHOOK|_DSN$|API_KEY|ACCESS_KEY/

/** A value that looks like key material: long and base64/hex-like. */
const KEY_MATERIAL = /^(base64:)?[A-Za-z0-9+/=_-]{24,}$/

/** Every env key a config file reads with the `env` helper or `process.env`. */
function keysReadByConfig(): Set<string> {
  const keys = new Set<string>()
  const configFiles = walk(`${ROOT}/template/config`).map((path) => `config/${path}`)
  for (const path of configFiles) {
    const text = templateText(path)
    for (const match of text.matchAll(
      /env\.(?:string|optional|integer|boolean|oneOf|url)\(\s*'([A-Z][A-Z0-9_]*)'/g,
    ))
      keys.add(match[1] ?? '')
    for (const match of text.matchAll(/process\.env\[\s*'([A-Z][A-Z0-9_]*)'\s*\]/g))
      keys.add(match[1] ?? '')
  }
  return keys
}

/** `KEY=value` lines; commented `# KEY=` lines are documented but not set. */
function parseExample(text: string): { set: Map<string, string>; documented: Set<string> } {
  const set = new Map<string, string>()
  const documented = new Set<string>()
  for (const line of text.split('\n')) {
    const active = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line)
    if (active !== null) {
      const [, key = '', value = ''] = active
      expect(set.has(key), `${key} appears twice in .env.example`).toBe(false)
      set.set(key, value)
      documented.add(key)
      continue
    }
    const commented = /^#\s*([A-Z][A-Z0-9_]*)=/.exec(line)
    if (commented !== null) documented.add(commented[1] ?? '')
  }
  return { set, documented }
}

const exampleOf = (files: readonly RenderedFile[]): string =>
  files.find((file) => file.path === '.env.example')?.content ?? ''

describe('.env.example', () => {
  const configKeys = keysReadByConfig()

  it('finds the keys the config files read (the scan itself works)', () => {
    expect(configKeys).toContain('APP_KEY')
    expect(configKeys).toContain('DB_CONNECTION')
    expect(configKeys).toContain('LOG_CHANNEL')
    expect(configKeys).toContain('SESSION_COOKIE')
    expect(configKeys.size).toBeGreaterThan(30)
  })

  it('lists every key the config files, the framework and @strutvane/redis read, set (not commented), for every answer combination', () => {
    for (const { answers, files } of everyRendering()) {
      const { set } = parseExample(exampleOf(files))
      for (const key of [...configKeys, ...READ_BY_FRAMEWORK])
        expect(set.has(key), `${key} is missing (database=${answers['database']})`).toBe(true)
    }
  })

  it('G-07: says nothing stale about 0.3, and documents every server limit commented with its default', () => {
    for (const { files } of everyRendering()) {
      const text = exampleOf(files)
      expect(text).not.toMatch(/arrive with Strutvane 0\.3|reads none yet/)
      const { set, documented } = parseExample(text)
      for (const [key, value] of Object.entries(SERVER_LIMIT_DEFAULTS)) {
        expect(text, key).toContain(`# ${key}=${value}
`)
        expect(documented.has(key)).toBe(true)
        expect(set.has(key), `${key} must stay commented`).toBe(false)
      }
    }
  })

  it('G-07: queues and the cache start with values that need no tables, and say how to use the database', () => {
    for (const { files } of everyRendering()) {
      const text = exampleOf(files)
      const { set } = parseExample(text)
      expect(set.get('QUEUE_CONNECTION')).toBe('sync')
      expect(set.get('CACHE_STORE')).toBe('file')
      expect(set.get('MAIL_MAILER')).toBe('log')
      expect(text).toContain('node strut queue:table, then node strut migrate')
      expect(text).toContain('node strut cache:table, then node strut migrate')
    }
    // The database store the installer's "database" answer selects is configured.
    expect(templateText('config/cache.ts')).toContain("database: { driver: 'database' }")
  })

  it('never lists process settings or the env:encrypt key', () => {
    for (const { files } of everyRendering()) {
      const { documented } = parseExample(exampleOf(files))
      for (const key of NOT_ENV_FILE_KEYS) expect(documented.has(key), key).toBe(false)
    }
  })

  it('shows an extra connection with every DB_<NAME>_* key, commented out (it needs config/database.ts too)', () => {
    for (const { files } of everyRendering()) {
      const { set, documented } = parseExample(exampleOf(files))
      for (const suffix of CONNECTION_SUFFIXES) {
        expect(documented.has(`DB_REPORTS_${suffix}`), suffix).toBe(true)
        expect(set.has(`DB_REPORTS_${suffix}`), suffix).toBe(false)
      }
    }
    expect(templateText('config/database.ts')).toMatch(/^ {2}connections: \{\},$/m)
    expect(templateText('config/database.ts')).toContain("reports: { driver: 'pgsql' }")
  })

  it('keeps values that boot without a server: TRUST_PROXY a number, the opt-outs and the owner role empty', () => {
    for (const { files } of everyRendering()) {
      const { set } = parseExample(exampleOf(files))
      expect(set.get('TRUST_PROXY'), 'TRUST_PROXY (empty stops the boot)').toMatch(/^\d+$/)
      for (const key of [
        'DB_UNSAFE_NO_TLS',
        'DB_UNSAFE_PRIVILEGED_ROLE',
        'DB_MIGRATION_URL',
        'DB_MIGRATION_USERNAME',
        'DB_MIGRATION_PASSWORD',
      ])
        expect(set.get(key), key).toBe('')
      expect(set.get('DB_MIGRATION_LOCK_TIMEOUT')).toBe('10s')
      expect(set.get('DB_MIGRATION_REPLAY_TIMEOUT')).toBe('10s')
    }
  })

  it('framework 0.6: documents the APP_REQUIRE_HTTPS=false opt-out once, commented out, right below TRUST_PROXY', () => {
    for (const { answers, files } of everyRendering()) {
      const text = exampleOf(files)
      const lines = text.split('\n')
      const where = `(database=${answers['database']}, docker=${answers['docker']})`
      const at = lines.indexOf(REQUIRE_HTTPS_EXAMPLE_LINE)
      expect(at, `${REQUIRE_HTTPS_EXAMPLE_LINE} ${where}`).toBeGreaterThan(1)
      // Only comment lines between TRUST_PROXY and the opt-out: the block that explains it.
      const trustProxyAt = lines.findIndex((line) => /^TRUST_PROXY=\d+$/.test(line))
      expect(trustProxyAt, where).toBeGreaterThan(0)
      expect(trustProxyAt, where).toBeLessThan(at)
      const block = lines.slice(trustProxyAt + 1, at)
      expect(block.length, where).toBeGreaterThan(0)
      for (const line of block) expect(line, where).toMatch(/^# /)
      const explanation = block.map((line) => line.slice(2)).join(' ')
      // The 0.6 meaning, the one legitimate reason to opt out, and that a typo fails closed.
      expect(explanation, where).toContain('on by default from framework 0.6')
      expect(explanation, where).toContain(
        'rewrites the scheme and makes the cookies Secure itself',
      )
      expect(explanation, where).toContain('a typo included, keeps the check on')
      // Never set: an app keeps the framework's default (0.5.x: off; 0.6: refuse) until it opts out.
      const { set, documented } = parseExample(text)
      expect(set.has(REQUIRE_HTTPS_KEY), where).toBe(false)
      expect(documented.has(REQUIRE_HTTPS_KEY), where).toBe(true)
      expect(text.match(new RegExp(`\\b${REQUIRE_HTTPS_KEY}=`, 'g')), where).toHaveLength(1)
    }
  })

  it('framework 0.6: APP_URL keeps its local default and says it must be https in production', () => {
    for (const { answers, files } of everyRendering()) {
      const lines = exampleOf(files).split('\n')
      const where = `(database=${answers['database']}, docker=${answers['docker']})`
      const at = lines.indexOf('APP_URL=http://localhost:3000')
      expect(at, `APP_URL=http://localhost:3000 ${where}`).toBeGreaterThan(0)
      // The comment block right above APP_URL.
      let start = at
      while (start > 0 && (lines[start - 1] ?? '').startsWith('# ')) start -= 1
      const explanation = lines
        .slice(start, at)
        .map((line) => line.slice(2))
        .join(' ')
      expect(explanation, where).toContain('In production it must be https')
      expect(explanation, where).toContain('app_url_not_https')
      expect(explanation, where).toContain('http://localhost included')
      expect(explanation, where).toContain('set your https URL here before you deploy')
    }
  })

  it('framework 0.5: server-side query cancel is off by default, with the proxy warning, and the limits at their defaults', () => {
    for (const { answers, files } of everyRendering()) {
      const text = exampleOf(files)
      const { set } = parseExample(text)
      for (const [key, value] of Object.entries(QUERY_CANCEL_DEFAULTS))
        expect(set.get(key), `${key} (database=${answers['database']})`).toBe(value)
      expect(text).toMatch(
        /Keep it false behind PgBouncer\s+# in transaction pooling or a MySQL proxy/,
      )
      expect(text).toContain('0 to 86400000; 0 = none')
      expect(text).toContain('DB_MAX_CANCELS (0 to 64)')
    }
  })

  it('framework 0.5.1: the client check and the release ceiling at their defaults, marked 0.5.1+, with the PgBouncer advice', () => {
    for (const { answers, files } of everyRendering()) {
      const text = exampleOf(files)
      const { set } = parseExample(text)
      for (const [key, value] of Object.entries(CONNECTION_0_5_1_DEFAULTS)) {
        expect(set.get(key), `${key} (database=${answers['database']})`).toBe(value)
        // The comment right above the key names the framework version that reads it, because
        // an app on 0.5.0 silently ignores it.
        const lines = text.split('\n')
        const at = lines.findIndex((line) => line.startsWith(`${key}=`))
        const comment = lines
          .slice(0, at)
          .reverse()
          .findIndex((line) => !line.startsWith('#'))
        const block = lines.slice(at - (comment === -1 ? at : comment), at).join('\n')
        expect(block, key).toContain('Framework 0.5.1+')
      }
      expect(text).toMatch(/Set it to 0 behind PgBouncer/)
    }
  })

  it('lists Redis with working local values, says @strutvane/redis is needed, and keeps the prefix two-part or empty', () => {
    const text = exampleOf(
      renderSkeleton({ root: ROOT, manifest, answers: resolveAnswers(manifest) }),
    )
    const { set } = parseExample(text)
    expect(set.get('REDIS_HOST')).toBe('127.0.0.1')
    expect(set.get('REDIS_PORT')).toBe('6379')
    expect(text).toContain('# Redis: these keys do nothing until @strutvane/redis is installed')
    const prefix = set.get('REDIS_PREFIX') ?? ''
    expect(prefix === '' || /^[a-z0-9_-]+:[a-z0-9_-]+:$/.test(prefix), prefix).toBe(true)
    expect(text).toMatch(/<app>:<environment>:/)
  })

  it('sets no key that nothing reads, for a server engine and for SQLite', () => {
    const known = new Set<string>([...configKeys, ...READ_BY_FRAMEWORK])
    for (const database of ['postgres', 'sqlite']) {
      const answers = resolveAnswers(manifest, { database })
      const { set } = parseExample(exampleOf(renderSkeleton({ root: ROOT, manifest, answers })))
      for (const key of set.keys())
        expect(known.has(key), `${key} is read by nothing (database=${database})`).toBe(true)
    }
  })

  it('starts every block of keys with a comment saying what it is for', () => {
    for (const { answers, files } of everyRendering()) {
      const lines = exampleOf(files).split('\n')
      lines.forEach((line, index) => {
        if (/^[A-Z]/.test(line) && (lines[index - 1] ?? '') === '')
          expect.fail(`${line} starts a block without a comment (database=${answers['database']})`)
      })
    }
  })

  it('holds no secret: secret keys are empty and no value looks like key material', () => {
    for (const { files } of everyRendering()) {
      const { set } = parseExample(exampleOf(files))
      for (const [key, value] of set) {
        if (SECRET.test(key)) expect(value, `${key} must be empty`).toBe('')
        expect(KEY_MATERIAL.test(value), `${key}=${value} looks like a secret`).toBe(false)
      }
    }
  })

  it('ships production-safe defaults (debug off; the installer writes local values into .env)', () => {
    const { set } = parseExample(
      exampleOf(renderSkeleton({ root: ROOT, manifest, answers: resolveAnswers(manifest) })),
    )
    expect(set.get('APP_ENV')).toBe('production')
    expect(set.get('APP_DEBUG')).toBe('false')
  })
})

describe('.gitignore of the app', () => {
  const lines = templateText('.gitignore').split('\n')

  it('ignores every .env file except the example', () => {
    expect(lines).toContain('.env*')
    expect(lines).toContain('!.env.example')
    expect(lines.indexOf('!.env.example')).toBeGreaterThan(lines.indexOf('.env*'))
  })

  it('ignores the local Docker services, SQLite data and machine-local state', () => {
    expect(lines).toContain('docker/')
    expect(lines).toContain('database/*.sqlite*')
    expect(lines).toContain('.strutvane/local/')
    expect(lines).toContain('node_modules/')
  })

  it('keeps the runtime folders but never their contents', () => {
    for (const folder of ['storage/logs', 'storage/framework/cache', 'bootstrap/cache'])
      expect(templateText(`${folder}/.gitignore`).split('\n')).toEqual(['*', '!.gitignore', ''])
  })
})
