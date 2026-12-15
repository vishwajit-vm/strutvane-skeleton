/**
 * The test database's safety checks (`template/tests/support/test-database-guard.ts`).
 *
 * Why: from S-01 (acceptance 2026-12-14) the app's feature-test helper rebuilds the test database
 * from scratch (drops every table) when an interrupted run left it half-migrated. Dropping tables
 * must only ever happen on a database that is plainly for tests, so these checks decide whether
 * the helper may run at all, and which migration failures a rebuild may "fix". The helper itself
 * talks to a real database and is exercised by the integration suite (`integration.test.ts`).
 */
import { describe, expect, it } from 'vitest'
import {
  assertTestDatabaseName,
  isTestDatabaseName,
  REBUILD_ON_CODES,
  rebuildFailedMessage,
  shouldRebuild,
  testDatabaseFrom,
} from '../template/tests/support/test-database-guard.ts'

/** A stand-in for the framework's MigrationError: the guard matches on `name` and `code` only. */
function migrationError(code: string): Error {
  const error = new Error(`failed (${code})`) as Error & { code: string }
  error.name = 'MigrationError'
  error.code = code
  return error
}

describe('isTestDatabaseName', () => {
  it('accepts the names the installer and .env.example use, and other plain test names', () => {
    for (const name of [
      'acme_portal_test',
      'database/testing.sqlite',
      'database\\testing.sqlite',
      'testing',
      'test',
      'tests',
      'test_acme',
      'acme-test',
      'ACME_TEST',
      'acme_test_2',
      'storage/test.sqlite',
      ' acme_test ',
    ])
      expect(isTestDatabaseName(name), name).toBe(true)
  })

  it('refuses a development-looking name, and "test" inside another word', () => {
    for (const name of [
      'acme',
      'acme_portal',
      'database/database.sqlite',
      'latest',
      'contest',
      'acmetest',
      'testdata',
      'attestations',
      // Only the last path part counts: a folder called tests does not make app.sqlite a test file.
      'tests/app.sqlite',
      '',
    ])
      expect(isTestDatabaseName(name), name).toBe(false)
  })
})

describe('assertTestDatabaseName', () => {
  it('suggests a test name of the same kind, and how to create it', () => {
    expect(() => assertTestDatabaseName('acme')).toThrow(
      /DB_TEST_DATABASE is "acme", which does not look like a test database[\s\S]*drops every table[\s\S]*DB_TEST_DATABASE=acme_test in \.env and create that database once \(CREATE DATABASE acme_test\)/,
    )
    expect(() => assertTestDatabaseName('database/app.sqlite')).toThrow(
      /DB_TEST_DATABASE=database\/testing\.sqlite in \.env\.$/,
    )
    expect(() => assertTestDatabaseName('acme', 'The connected database')).toThrow(
      /^The connected database is "acme"/,
    )
    expect(() => assertTestDatabaseName('acme_test')).not.toThrow()
  })
})

describe('testDatabaseFrom', () => {
  const base = { DB_DATABASE: 'acme', DB_TEST_DATABASE: 'acme_test' }

  it('returns the test database when every check passes', () => {
    expect(testDatabaseFrom(base)).toBe('acme_test')
    expect(testDatabaseFrom({ ...base, DB_TEST_DATABASE: ' acme_test ', DB_URL: ' ' })).toBe(
      'acme_test',
    )
  })

  it('refuses an empty test database', () => {
    expect(() => testDatabaseFrom({ DB_DATABASE: 'acme' })).toThrow(/DB_TEST_DATABASE is empty/)
    expect(() => testDatabaseFrom({ ...base, DB_TEST_DATABASE: '  ' })).toThrow(
      /DB_TEST_DATABASE is empty/,
    )
  })

  it('refuses the development database, even when it is named like a test database', () => {
    expect(() =>
      testDatabaseFrom({ DB_DATABASE: 'acme_test', DB_TEST_DATABASE: 'acme_test' }),
    ).toThrow(/DB_TEST_DATABASE is the same as DB_DATABASE/)
  })

  it('refuses a URL that would name another database', () => {
    expect(() => testDatabaseFrom({ ...base, DB_URL: 'mysql://u@h/acme' })).toThrow(
      /^DB_URL is set/,
    )
    expect(() => testDatabaseFrom({ ...base, DB_MIGRATION_URL: 'mysql://u@h/acme' })).toThrow(
      /^DB_MIGRATION_URL is set/,
    )
  })

  it('S-01: refuses a test database that is not named as one (it may be rebuilt from scratch)', () => {
    expect(() => testDatabaseFrom({ DB_DATABASE: 'acme', DB_TEST_DATABASE: 'acme_copy' })).toThrow(
      /does not look like a test database/,
    )
  })
})

describe('shouldRebuild', () => {
  it('rebuilds after the migration errors a fresh database fixes', () => {
    for (const code of [
      'migration_partial',
      'migration_failed',
      'migration_changed',
      'migration_file_missing',
      'not_null_without_default',
    ]) {
      expect(REBUILD_ON_CODES.has(code), code).toBe(true)
      expect(shouldRebuild(migrationError(code)), code).toBe(true)
    }
  })

  it('never rebuilds while another test file migrates, for a broken migration file, or a non-migration error', () => {
    for (const code of ['migration_locked', 'reserved_table', 'migration_not_portable', 'other'])
      expect(shouldRebuild(migrationError(code)), code).toBe(false)
    const plain = new Error('connect ECONNREFUSED 127.0.0.1:3306') as Error & { code: string }
    plain.code = 'migration_partial'
    expect(shouldRebuild(plain)).toBe(false)
    expect(shouldRebuild('migration_partial')).toBe(false)
    expect(shouldRebuild(undefined)).toBe(false)
  })
})

describe('rebuildFailedMessage', () => {
  it('says how to start the test database again by hand, per engine', () => {
    expect(rebuildFailedMessage('acme_test', 'mysql', 'Bad SQL.')).toBe(
      'The test database acme_test was rebuilt from scratch and migrating it still failed: Bad SQL. If the migration itself is right, start the test database again by hand: drop and recreate it (DROP DATABASE acme_test; CREATE DATABASE acme_test;) and give your DB_USERNAME access to it again, as when you first created it, then run npm test.',
    )
    expect(rebuildFailedMessage('database/testing.sqlite', 'sqlite', 'Bad SQL.')).toContain(
      'delete the file database/testing.sqlite (npm test creates it again)',
    )
  })
})
