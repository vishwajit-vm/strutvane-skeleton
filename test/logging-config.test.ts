/**
 * The template's `config/logging.ts`, run with the defaults a fresh app has (skeleton#26,
 * acceptance 2026-12-29 A-17).
 *
 * What broke: the `single` and `daily` channels set `path: 'storage/logs/strutvane.log'`, but the
 * framework reads a file channel's `path` as the **folder** and `name` as the file base name
 * (framework `src/logging/config.ts`, `FileChannelConfig`). Every app therefore wrote
 * `storage/logs/strutvane.log/strutvane-2026-12-29.log` instead of Laravel's
 * `storage/logs/strutvane-2026-12-29.log`.
 *
 * How: the skeleton cannot import the framework (it depends on no published package), so the file
 * is transpiled to CommonJS and run with a stand-in `defineConfig` (the identity, as the
 * framework's) and an `env` that returns each key's default. That checks the values the file
 * really produces, not its spelling.
 */
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { templateText } from './helpers.ts'

/** The `env` reader a config callback gets, answering every key with its default. */
const defaultsEnv = {
  string: (_key: string, fallback: string): string => fallback,
  integer: (_key: string, fallback: number): number => fallback,
  oneOf: (_key: string, _values: readonly string[], fallback: string): string => fallback,
}

interface FileChannel {
  readonly driver: string
  readonly path?: unknown
  readonly name?: unknown
}

interface LoggingConfig {
  readonly path: string
  readonly channels: Readonly<Record<string, FileChannel>>
}

/** Run `config/logging.ts` with the defaults and return the config it builds. */
function loggingConfig(): LoggingConfig {
  const js = ts.transpileModule(templateText('config/logging.ts'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const module = { exports: {} as { default?: unknown } }
  const requireStub = (id: string): unknown => {
    if (id !== '@strutvane/framework') throw new Error(`config/logging.ts imports ${id}`)
    return { defineConfig: (build: unknown) => build }
  }
  new Function('require', 'module', 'exports', js)(requireStub, module, module.exports)
  const build = module.exports.default
  if (typeof build !== 'function') throw new Error('config/logging.ts must export a callback')
  return build(defaultsEnv) as LoggingConfig
}

describe('config/logging.ts', () => {
  const config = loggingConfig()

  it('gives the file channels the log folder as path and a base name, never a file path', () => {
    for (const channel of ['single', 'daily']) {
      const file = config.channels[channel]
      expect(file?.driver, channel).toBe(channel)
      expect(file?.path, `${channel}.path is the folder`).toBe('storage/logs')
      expect(file?.path, `${channel}.path`).toBe(config.path)
      // The framework's rule for a base name: letters, digits and _ (no dot, no slash).
      expect(file?.name, `${channel}.name`).toBe('strutvane')
      expect(String(file?.name)).toMatch(/^[A-Za-z0-9_]+$/)
    }
  })

  it('never names a .log file in any channel path (the framework adds the file name)', () => {
    for (const [name, channel] of Object.entries(config.channels))
      if (typeof channel.path === 'string')
        expect(channel.path, `${name}.path`).not.toMatch(/\.log$/i)
  })
})
