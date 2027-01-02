/**
 * The `.env` keys that code outside this template reads, copied from its source so the tests can
 * prove `.env.example` lists every one of them (CONSISTENCY #132). The template's own
 * `config/*.ts` files are scanned directly by the tests; these are the keys they do NOT read.
 *
 * Why a copied list: the skeleton depends on no unpublished package. Refresh it when the framework
 * or `@strutvane/redis` adds or removes a key; each list says where and when it was read.
 *
 * @module
 */

/**
 * Query cancellation, new in framework 0.5.0 (RFC-0014 §4), read per connection: `DB_<SUFFIX>` for
 * the default connection and `DB_<NAME>_<SUFFIX>` for each extra one. `STATEMENT_TIMEOUT_MS`:
 * 0–86400000, default 5000, 0 = none; `QUERY_CANCEL`: true/false, default false (keep it off behind
 * PgBouncer transaction pooling or a MySQL proxy); `MAX_CANCELS`: 0–64, default 2. Source:
 * framework branch `release/0.5.0` (worktree fw-050, 2de2c77), `src/database/config.ts`
 * `databaseSettings` and its module table, read 2026-12-13; published as `@strutvane/framework`
 * 0.5.0 on 2026-12-13.
 */
export const QUERY_CANCEL_SUFFIXES: readonly string[] = [
  'STATEMENT_TIMEOUT_MS',
  'QUERY_CANCEL',
  'MAX_CANCELS',
]

/** The defaults `.env.example` writes for the default connection (the framework's own defaults). */
export const QUERY_CANCEL_DEFAULTS: Readonly<Record<string, string>> = {
  DB_STATEMENT_TIMEOUT_MS: '5000',
  DB_QUERY_CANCEL: 'false',
  DB_MAX_CANCELS: '2',
}

/**
 * Connection follow-ups, new in framework 0.5.1, read per connection like the keys above.
 * `CLIENT_CHECK_INTERVAL_MS`: PostgreSQL 14+ `client_connection_check_interval`, 0–86400000 ms,
 * default 1000, 0 = keep the server's setting (0 behind PgBouncer); `RELEASE_CEILING_MS`: the
 * longest a released connection waits for its aborted statement, 0–86400000 ms, default 0 = none.
 * Source: framework `main` after the 0.5.1 release commit (worktree fw-051, c8f8a42),
 * `src/database/config.ts` `databaseSettings` and its module table, and CHANGELOG 0.5.1, read
 * 2026-12-13. Framework 0.5.0 ignores both, so `.env.example` marks them "framework 0.5.1+".
 */
export const CONNECTION_0_5_1_SUFFIXES: readonly string[] = [
  'CLIENT_CHECK_INTERVAL_MS',
  'RELEASE_CEILING_MS',
]

/** The defaults `.env.example` writes for the 0.5.1 keys (the framework's own defaults). */
export const CONNECTION_0_5_1_DEFAULTS: Readonly<Record<string, string>> = {
  DB_CLIENT_CHECK_INTERVAL_MS: '1000',
  DB_RELEASE_CEILING_MS: '0',
}

/**
 * MySQL 8 sign-in without TLS, new in framework 0.5.9 (framework#70, RFC-0007 amendment 1), read per
 * connection like the keys above. mysql2 3.26+ no longer asks a MySQL 8 server for its RSA public
 * key over plaintext, which `caching_sha2_password`'s full sign-in needs. `SERVER_PUBLIC_KEY`: a
 * PEM file with the server's public key (pinned); `ALLOW_PUBLIC_KEY_RETRIEVAL`: `true` lets the
 * client ask for it (default false; only for a server on this machine or a trusted network).
 * MySQL and MariaDB only. Source: the PUBLISHED `@strutvane/framework` 0.8.0 (npm `gitHead`
 * 265504c), `src/database/config.ts` module table and `src/database/mysql-public-key.ts`, and
 * CHANGELOG 0.5.9, read 2027-01-02.
 */
export const MYSQL_PUBLIC_KEY_SUFFIXES: readonly string[] = [
  'SERVER_PUBLIC_KEY',
  'ALLOW_PUBLIC_KEY_RETRIEVAL',
]

/**
 * The default connection, read by `@strutvane/framework` itself (`src/database/config.ts`
 * `databaseSettings` / `migrationSettings`, `src/foundation/database.ts`,
 * `src/runtime/schema-commands.ts`). Source: framework branch `v2/env-connections` (worktree
 * fw-env, 46f7def + the uncommitted #132 work), NEXT.md "Keys the skeleton .env.example and
 * installer env.ts must list", read 2026-11-27.
 */
export const DEFAULT_CONNECTION_KEYS: readonly string[] = [
  'DB_CONNECTION',
  'DB_URL',
  'DB_HOST',
  'DB_PORT',
  'DB_DATABASE',
  'DB_TEST_DATABASE',
  'DB_USERNAME',
  'DB_PASSWORD',
  'DB_SOCKET',
  'DB_SSLMODE',
  'DB_SSL_CA',
  'DB_MIGRATION_URL',
  'DB_MIGRATION_USERNAME',
  'DB_MIGRATION_PASSWORD',
  'DB_MIGRATION_LOCK_TIMEOUT',
  'DB_MIGRATION_REPLAY_TIMEOUT',
  'DB_UNSAFE_NO_TLS',
  'DB_UNSAFE_PRIVILEGED_ROLE',
  ...QUERY_CANCEL_SUFFIXES.map((suffix) => `DB_${suffix}`),
  ...CONNECTION_0_5_1_SUFFIXES.map((suffix) => `DB_${suffix}`),
  ...MYSQL_PUBLIC_KEY_SUFFIXES.map((suffix) => `DB_${suffix}`),
]

/**
 * What each extra connection reads as `DB_<NAME>_<SUFFIX>` (same source:
 * `src/foundation/database-connections.ts` `DECLARATION_KEYS` / `SECRET_KEYS`, and
 * `src/database/config.ts`).
 */
export const CONNECTION_SUFFIXES: readonly string[] = [
  'DRIVER',
  'URL',
  'HOST',
  'PORT',
  'DATABASE',
  'TEST_DATABASE',
  'USERNAME',
  'PASSWORD',
  'SOCKET',
  'SSLMODE',
  'SSL_CA',
  'MIGRATION_URL',
  'MIGRATION_USERNAME',
  'MIGRATION_PASSWORD',
  'UNSAFE_NO_TLS',
  'UNSAFE_PRIVILEGED_ROLE',
  ...QUERY_CANCEL_SUFFIXES,
  ...CONNECTION_0_5_1_SUFFIXES,
  ...MYSQL_PUBLIC_KEY_SUFFIXES,
]

/**
 * Read straight from the environment by the framework (outside the database), besides the keys
 * the template's config files read. `TRUST_PROXY`: `src/runtime/boot-validation.ts` refuses an
 * EMPTY value, so `.env.example` must hold a number. Same source and date as above.
 */
export const FRAMEWORK_DIRECT_KEYS: readonly string[] = [
  'APP_ENV',
  'APP_KEY',
  'APP_PREVIOUS_KEYS',
  'APP_URL',
  'APP_DEBUG',
  'TRUST_PROXY',
]

/**
 * `APP_REQUIRE_HTTPS`, new in framework 0.5.7. On 0.5.x it is opt-in: `true` makes `node strut
 * start` refuse to open the port in production while `APP_URL` is not https (otherwise 0.5.7 only
 * logs an error). From framework 0.6 (framework#61, PR framework#81) the refusal is the default
 * (`app_url_not_https`) and `false`/`0`/`no`/`off` is the opt-out, meant only for a proxy that
 * rewrites the scheme and makes the cookies Secure itself; any other value, a typo included,
 * keeps the check on. `.env.example` documents the opt-out COMMENTED OUT right below
 * `TRUST_PROXY`, so a new app gets the safe default on both lines. create-strutvane skips a key
 * the skeleton already mentions, set or commented (its `src/templates/env.ts` `mentionsKey`), so
 * the skeleton's wording is the one apps get. Sources: framework 6e21c65 (npm `gitHead` of the
 * published 0.5.7, 2026-12-20) and framework PR #81 head 9075479 (`docs/upgrading.md`
 * "0.5 → 0.6", `cli.hint.app_url_not_https`), read 2026-12-29.
 */
export const REQUIRE_HTTPS_KEY = 'APP_REQUIRE_HTTPS'

/** The commented-out opt-out line `.env.example` shows (0.6 semantics: `false` turns the check off). */
export const REQUIRE_HTTPS_EXAMPLE_LINE = `# ${REQUIRE_HTTPS_KEY}=false`

/**
 * Read by the framework but never written to `.env` on purpose: process settings, and
 * `STRUT_ENV_KEY`, the key of `node strut env:encrypt` / `env:decrypt`, which must never sit in
 * a file next to what it protects.
 */
export const NOT_ENV_FILE_KEYS: readonly string[] = [
  'NODE_ENV',
  'NO_COLOR',
  'FORCE_COLOR',
  'STRUT_ENV_KEY',
]

/**
 * `@strutvane/redis` (decision #132: always listed; the package is needed to use them). Source:
 * redis `origin/main` 805ede1 (0.2.0-next.1), README "Configuration" and `src/config.ts`, read
 * 2026-11-27. `REDIS_PREFIX` is two parts, `<app>:<environment>:` (decision #135).
 */
export const REDIS_KEYS: readonly string[] = [
  'REDIS_URL',
  'REDIS_HOST',
  'REDIS_PORT',
  'REDIS_USERNAME',
  'REDIS_PASSWORD',
  'REDIS_DB',
  'REDIS_TLS',
  'REDIS_TLS_CA',
  'REDIS_TLS_SERVERNAME',
  'REDIS_ALLOW_NO_PASSWORD',
  'REDIS_PREFIX',
  'REDIS_CONNECT_TIMEOUT',
  'REDIS_COMMAND_TIMEOUT',
]

/**
 * Mail and queues, new in framework 0.3 and read straight from the environment when the app has no
 * `config/mail.ts` / `config/queue.ts` (the skeleton has neither). Source: the PUBLISHED
 * `@strutvane/framework` 0.3.1 `dist/` (`mailConfigFromEnv`, the SMTP mailer's settings table,
 * `createQueueManager`), read 2026-12-05 in the 0.3 acceptance app's node_modules.
 */
export const MAIL_KEYS: readonly string[] = [
  'MAIL_MAILER',
  'MAIL_URL',
  'MAIL_SCHEME',
  'MAIL_HOST',
  'MAIL_PORT',
  'MAIL_USERNAME',
  'MAIL_PASSWORD',
  'MAIL_ENCRYPTION',
  'MAIL_TLS_CA',
  'MAIL_ALLOW_PLAINTEXT',
  'MAIL_TIMEOUT',
  'MAIL_EHLO_DOMAIN',
  'MAIL_LOG_BODIES',
  'MAIL_FROM_ADDRESS',
  'MAIL_FROM_NAME',
]

/** The queue's default connection (`sync` or `database`; empty: `database`). Same source. */
export const QUEUE_KEYS: readonly string[] = ['QUEUE_CONNECTION']

/**
 * The HTTP server's limits, framework 0.3.1 (`SERVER_LIMIT_ENV` in `src/http/server.ts`, the same
 * dist), with their defaults. Listed COMMENTED in `.env.example` (the defaults are right for most
 * apps, and a value that is not a whole number stops the start), so they are documented, not set.
 */
export const SERVER_LIMIT_DEFAULTS: Readonly<Record<string, string>> = {
  SERVER_HEADERS_TIMEOUT_MS: '15000',
  SERVER_REQUEST_TIMEOUT_MS: '130000',
  SERVER_MAX_HEADERS: '100',
  SERVER_MAX_CONNECTIONS: '1024',
}
