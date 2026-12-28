/**
 * `strut.js` in Docker mode (acceptance run 2026-12-13, hub
 * `packages/_work/_acceptance/ACCEPTANCE-2026-12-13-docker.md`). On this computer it forwards
 * every command into the app container; a fake `docker` (a .cjs file run by node, see
 * STRUT_CONTAINER_CLI in strut.js) records what would have run.
 *
 * - D-01: a flag that names an environment variable (`--password-env NAME`) forwards exactly that
 *   NAME with `-e`, never its value and never the rest of the environment.
 * - D-04: inside the container, `dev` / `start` stop a server left running from a closed terminal
 *   (Linux only: it reads /proc, which exists inside every app container).
 * - D-05: `npm test` / `npm run typecheck` go through `node strut`, so Docker mode runs them in the
 *   container, and npm never downloads a missing tool.
 * - D-09: PostgreSQL's `db:shell` names its login explicitly.
 */
import { type ChildProcess, spawn, spawnSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { FAKE_DOCKER } from './fake-docker.ts'
import { manifest, TEMPLATE, templateText } from './helpers.ts'

/** The secret the D-01 tests put in the environment: it must never reach docker's arguments. */
const SECRET = 'not-a-real-password-7f3a' // trufflehog:ignore

let root = ''
let app = ''
let log = ''
let fakeDocker = ''

/** A Docker-mode project: strut.js, strutvane.json and the two .env keys strut.js reads. */
function writeProject(folder: string, database: string): void {
  mkdirSync(folder, { recursive: true })
  copyFileSync(join(TEMPLATE, 'strut.js'), join(folder, 'strut.js'))
  writeFileSync(join(folder, 'strutvane.json'), JSON.stringify({ answers: { docker: true } }))
  writeFileSync(
    join(folder, '.env'),
    `COMPOSE_PROJECT_NAME=sk1213-app\nDB_CONNECTION=${database}\n`,
  )
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'sk1213-strut-'))
  app = join(root, 'app')
  writeProject(app, 'pgsql')
  fakeDocker = join(root, 'fake-docker.cjs')
  writeFileSync(fakeDocker, FAKE_DOCKER)
  log = join(root, 'docker.log')
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

/** Run `node strut.js <args>` in the project with the fake docker. */
function strut(args: string[], env: Record<string, string> = {}, cwd = app) {
  writeFileSync(log, '')
  // Windows environment names ignore case: drop any inherited spelling of an overridden name.
  const overridden = new Set(Object.keys(env).map((key) => key.toLowerCase()))
  const inherited = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !overridden.has(key.toLowerCase())),
  )
  const result = spawnSync(process.execPath, ['strut.js', ...args], {
    cwd,
    encoding: 'utf8',
    env: {
      ...inherited,
      STRUT_CONTAINER_CLI: fakeDocker,
      FAKE_LOG: log,
      ...env,
    },
  })
  const calls = readFileSync(log, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as string[])
  return { code: result.status ?? -1, output: `${result.stdout}${result.stderr}`, calls }
}

/** The arguments after `exec` in the call that runs something in a container. */
function execArgs(calls: string[][]): string[] {
  const exec = calls.find((call) => call.includes('exec')) ?? []
  return exec.slice(exec.indexOf('exec'))
}

describe('D-01: a variable named by a --<word>-env flag reaches the container', () => {
  it('forwards exactly that NAME with -e, before the service; the value never appears', () => {
    const args = ['auth:user:password', 'admin@example.test', '--password-env', 'SK_ADMIN_PW']
    const result = strut(args, { SK_ADMIN_PW: SECRET, SK_OTHER: 'other-value' })
    expect(result.code, result.output).toBe(0)
    expect(execArgs(result.calls)).toEqual([
      'exec',
      '-T',
      '-e',
      'SK_ADMIN_PW',
      'app',
      'node',
      'strut',
      ...args,
    ])
    // Name only: docker copies the value from this environment, so it is on no command line.
    const everything = result.calls.flat().join('\n')
    expect(everything).not.toContain(SECRET)
    // Never the whole environment.
    expect(everything).not.toContain('SK_OTHER')
    expect(result.calls.flat().filter((arg) => arg === '-e')).toHaveLength(1)
  })

  it('also reads --flag=NAME, forwards each name once, and stops at --', () => {
    const result = strut([
      'auth:user:create',
      '--password-env=SK_A',
      '--token-env',
      'SK_B',
      '--password-env',
      'SK_A',
      '--',
      '--secret-env',
      'SK_C',
    ])
    expect(result.code, result.output).toBe(0)
    expect(execArgs(result.calls).slice(0, 7)).toEqual([
      'exec',
      '-T',
      '-e',
      'SK_A',
      '-e',
      'SK_B',
      'app',
    ])
  })

  it('forwards nothing for other commands, nor for the framework global --env (a .env file)', () => {
    const result = strut(['migrate', '--env', 'testing', '--seed'])
    expect(result.code, result.output).toBe(0)
    expect(execArgs(result.calls).slice(0, 3)).toEqual(['exec', '-T', 'app'])
  })

  it('a flag without a value forwards nothing (the command itself reports what is missing)', () => {
    const result = strut(['auth:user:password', 'a@example.test', '--password-env'])
    expect(result.code, result.output).toBe(0)
    expect(execArgs(result.calls).slice(0, 3)).toEqual(['exec', '-T', 'app'])
  })

  it('refuses a value that is not a variable name, runs nothing and never prints it', () => {
    for (const value of [SECRET, '1ABC', 'A B', 'A=B', '$(id)', '']) {
      const result = strut(['auth:user:password', 'a@example.test', '--password-env', value])
      expect(result.code, value).toBe(1)
      expect(result.calls, value).toEqual([])
      expect(result.output).toContain('--password-env takes the NAME of an environment variable')
      if (value !== '') expect(result.output).not.toContain(value)
    }
    const inline = strut(['auth:user:password', 'a@example.test', `--password-env=${SECRET}`])
    expect(inline.code).toBe(1)
    expect(inline.calls).toEqual([])
    expect(inline.output).not.toContain(SECRET)
  })

  it('refuses names the container needs for itself (PATH, HOME, NODE_OPTIONS, ...)', () => {
    for (const name of [
      'PATH',
      'Path',
      'HOME',
      'NODE_OPTIONS',
      'LD_PRELOAD',
      'STRUTVANE_IN_CONTAINER',
    ]) {
      const result = strut(['auth:user:password', 'a@example.test', '--password-env', name])
      expect(result.code, name).toBe(1)
      expect(result.calls, name).toEqual([])
      expect(result.output).toContain('the app container needs its own value')
    }
  })

  it('pass-throughs (node strut npm|npx|node) are never scanned', () => {
    const result = strut(['node', 'script.js', '--password-env', 'A B'])
    expect(result.code, result.output).toBe(0)
    expect(execArgs(result.calls)).toEqual([
      'exec',
      '-T',
      'app',
      'node',
      'script.js',
      '--password-env',
      'A B',
    ])
  })
})

describe('D-05: npm test and npm run typecheck go through node strut', () => {
  const scripts = (JSON.parse(templateText('package.json')) as { scripts: Record<string, string> })
    .scripts

  it('the template and the manifest rule agree, and npm never downloads a missing tool (--no)', () => {
    expect(scripts['test']).toBe('node strut npm exec --no -- vitest run')
    expect(scripts['typecheck']).toBe('node strut npm exec --no -- tsc --noEmit')
    expect(manifest.packageJson.scripts.find((rule) => rule.name === 'test')?.value).toBe(
      scripts['test'],
    )
  })

  it('Docker mode: both run inside the app container, arguments verbatim', () => {
    for (const script of [scripts['test'], scripts['typecheck']]) {
      const words = String(script).split(' ')
      expect(words.slice(0, 2)).toEqual(['node', 'strut'])
      const result = strut(words.slice(2))
      expect(result.code, result.output).toBe(0)
      expect(execArgs(result.calls)).toEqual(['exec', '-T', 'app', ...words.slice(2)])
    }
  })
})

describe('D-09: db:shell on PostgreSQL names its login', () => {
  /** The fixed script db:shell hands the db container. */
  function pgsqlScript(): string[] {
    const result = strut(['db:shell'])
    expect(result.code, result.output).toBe(0)
    const exec = execArgs(result.calls)
    expect(exec.slice(0, 3)).toEqual(['exec', '-T', 'db'])
    return exec.slice(3)
  }

  it('runs psql as the owner from .env on the dev database; no password on the command line', () => {
    const [shell, flag, script] = pgsqlScript()
    expect([shell, flag]).toEqual(['sh', '-c'])
    // The owner and the dev database first, then the image's names; never an empty -U (D-09).
    // biome-ignore lint/suspicious/noTemplateCurlyInString: shell parameter defaults, not a JS template
    expect(script).toContain('u="${STRUT_DB_OWNER:-$POSTGRES_USER}"')
    // biome-ignore lint/suspicious/noTemplateCurlyInString: shell parameter defaults, not a JS template
    expect(script).toContain('d="${STRUT_DB_NAME:-$PGDATABASE}"')
    // biome-ignore lint/suspicious/noTemplateCurlyInString: shell parameter defaults, not a JS template
    expect(script).toContain('exec psql -U "${u:-postgres}" -d "${d:-postgres}"')
    // The password comes from the container's environment, never from an argument.
    expect(script).toContain('PGPASSWORD="$STRUT_DB_OWNER_PASSWORD"')
  })

  // The script itself, run by a real sh with a fake psql: who logs in, to which database.
  it.skipIf(process.platform === 'win32')(
    'the script resolves the login for the installer compose files, old and new',
    () => {
      const [, , script] = pgsqlScript()
      const bin = join(root, 'fake-bin')
      mkdirSync(bin, { recursive: true })
      const psql = join(bin, 'psql')
      writeFileSync(psql, '#!/bin/sh\nprintf "%s|" "$@" "pw=$PGPASSWORD"\n')
      chmodSync(psql, 0o755)
      const runScript = (env: Record<string, string>) =>
        spawnSync('sh', ['-c', String(script)], {
          encoding: 'utf8',
          env: { PATH: `${bin}:/usr/bin:/bin`, ...env },
        }).stdout
      // create-strutvane 0.5.0 and 0.5.1 both hand the container STRUT_DB_*.
      const owner = {
        STRUT_DB_OWNER: 'shop_owner',
        STRUT_DB_OWNER_PASSWORD: 'pw1',
        STRUT_DB_NAME: 'shop',
      }
      expect(runScript(owner)).toBe('-U|shop_owner|-d|shop|pw=pw1|')
      expect(runScript({ ...owner, POSTGRES_USER: 'postgres', PGDATABASE: 'shop' })).toBe(
        '-U|shop_owner|-d|shop|pw=pw1|',
      )
      // A compose file without them: the image's superuser, never the OS user "root".
      expect(runScript({ PGDATABASE: 'shop' })).toBe('-U|postgres|-d|shop|pw=|')
      expect(runScript({})).toBe('-U|postgres|-d|postgres|pw=|')
    },
  )

  it('MySQL keeps its root login from the container environment', () => {
    const mysqlApp = join(root, 'mysql-app')
    writeProject(mysqlApp, 'mysql')
    const result = strut(['db:shell'], {}, mysqlApp)
    expect(execArgs(result.calls).slice(2)).toEqual([
      'db',
      'sh',
      '-c',
      'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -uroot "$MYSQL_DATABASE"',
    ])
  })
})

/**
 * D-04, inside the app container (STRUTVANE_IN_CONTAINER=1). A fake framework whose `dev` starts a
 * child (like the watcher and server) and records both pids, then runs until it is stopped.
 */
const FAKE_FRAMEWORK = `
import { spawn } from 'node:child_process'
import { appendFileSync } from 'node:fs'
const command = process.argv[2]
if (command === 'dev' || command === 'start') {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
  appendFileSync(process.env.FAKE_PIDS, JSON.stringify({ server: process.pid, child: child.pid }) + '\\n')
  const end = () => { child.kill('SIGTERM'); process.exit(0) }
  process.on('SIGTERM', end)
  process.on('SIGINT', end)
  setInterval(() => {}, 1000)
} else {
  process.stdout.write('ran ' + command)
}
`

/** Is this pid running (zombies count as finished)? */
function running(pid: number): boolean {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
    return !/^[ZX]$/.test(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[0] ?? 'X')
  } catch {
    return false
  }
}

describe.skipIf(process.platform !== 'linux')(
  'D-04: inside the container, a new dev/start stops the one left running',
  () => {
    let inside = ''
    let pids = ''
    let temp = ''
    const started: ChildProcess[] = []

    beforeAll(() => {
      inside = join(root, 'inside')
      writeProject(inside, 'pgsql')
      const framework = join(inside, 'node_modules', '@strutvane', 'framework')
      mkdirSync(framework, { recursive: true })
      writeFileSync(
        join(framework, 'package.json'),
        JSON.stringify({ bin: { strutvane: 'bin.mjs' } }),
      )
      writeFileSync(join(framework, 'bin.mjs'), FAKE_FRAMEWORK)
      pids = join(root, 'pids.log')
      // The container's /tmp, isolated per test run: strut.js keeps its server marks there.
      temp = join(root, 'container-tmp')
      mkdirSync(temp, { recursive: true })
    })

    afterEach(() => {
      for (const child of started.splice(0)) child.kill('SIGKILL')
      if (existsSync(pids))
        for (const line of readFileSync(pids, 'utf8').split('\n').filter(Boolean)) {
          const { server, child } = JSON.parse(line) as { server: number; child: number }
          for (const pid of [server, child])
            try {
              process.kill(pid, 'SIGKILL')
            } catch {}
        }
      rmSync(pids, { force: true })
      rmSync(join(temp, 'strutvane-servers'), { recursive: true, force: true })
    })

    const env = (): NodeJS.ProcessEnv => ({
      ...process.env,
      STRUTVANE_IN_CONTAINER: '1',
      TMPDIR: temp,
      FAKE_PIDS: pids,
    })

    /** Start `node strut.js <command>` like `docker compose exec -T`: not tied to anything. */
    function startServer(command: string): ChildProcess {
      const child = spawn(process.execPath, ['strut.js', command], {
        cwd: inside,
        env: env(),
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      started.push(child)
      return child
    }

    /** Wait until the fake framework has recorded `count` servers. */
    async function serversRecorded(count: number): Promise<{ server: number; child: number }[]> {
      for (let tries = 0; tries < 200; tries += 1) {
        const lines = existsSync(pids) ? readFileSync(pids, 'utf8').split('\n').filter(Boolean) : []
        if (lines.length >= count)
          return lines.map((line) => JSON.parse(line) as { server: number; child: number })
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      throw new Error(`the fake framework never recorded ${count} server(s)`)
    }

    it('dev stops the whole left-over tree (strut, framework, its child) and says so', async () => {
      const first = startServer('dev')
      let firstOutput = ''
      first.stderr?.on('data', (chunk: Buffer) => {
        firstOutput += chunk.toString()
      })
      const firstExit = new Promise<number | null>((done) => first.once('exit', done))
      const [old] = await serversRecorded(1)
      expect(old && running(old.server) && running(old.child)).toBe(true)
      // The host side is gone (closed terminal), but the container still runs it. Start again:
      const second = startServer('dev')
      let output = ''
      second.stderr?.on('data', (chunk: Buffer) => {
        output += chunk.toString()
      })
      const [, fresh] = await serversRecorded(2)
      await new Promise((resolve) => setTimeout(resolve, 200))
      expect(output).toContain("Stopping this project's other dev server")
      expect(output).toContain('The containers keep running.')
      // The replaced terminal says what happened, in Strutvane's words, and nothing failed
      // (issue #20: not Docker's "What's next" text, not npm's "Lifecycle script failed").
      expect(await firstExit).toBe(0)
      expect(firstOutput).toContain(
        'Stopped: another "npm run dev" of this project took over (started in another terminal).',
      )
      expect(old && running(old.server)).toBe(false)
      expect(old && running(old.child)).toBe(false)
      expect(fresh && running(fresh.server)).toBe(true)
      // Exactly one mark: the running server's.
      expect(readdirSync(join(temp, 'strutvane-servers'))).toEqual([
        `${second.pid}-${startTime(second.pid)}`,
      ])
    })

    it('start replaces a left-over dev too (both serve on APP_PORT)', async () => {
      const first = startServer('dev')
      let firstOutput = ''
      first.stderr?.on('data', (chunk: Buffer) => {
        firstOutput += chunk.toString()
      })
      const firstExit = new Promise<number | null>((done) => first.once('exit', done))
      const [old] = await serversRecorded(1)
      startServer('start')
      await serversRecorded(2)
      expect(await firstExit).toBe(0)
      expect(old && running(old.server)).toBe(false)
      expect(firstOutput).toContain('Stopped: another "npm start" of this project took over')
      // No note is left behind for a server that is gone.
      expect(
        readdirSync(join(temp, 'strutvane-servers')).filter((name) => name.endsWith('.replaced')),
      ).toEqual([])
    })

    it('a server that ends by itself (Ctrl+C, a crash) keeps its exit code and prints no note', async () => {
      const first = startServer('dev')
      const firstExit = new Promise<number | null>((done) => first.once('exit', done))
      let firstOutput = ''
      first.stderr?.on('data', (chunk: Buffer) => {
        firstOutput += chunk.toString()
      })
      const [old] = await serversRecorded(1)
      process.kill(old?.server ?? 0, 'SIGTERM')
      expect(await firstExit).toBe(0)
      expect(firstOutput).not.toContain('Stopped: another')
    })

    it('a mark whose pid was reused by another program is removed, and that program is left alone', async () => {
      const folder = join(temp, 'strutvane-servers')
      mkdirSync(folder, { recursive: true })
      // This test runner's own pid, with a start time that is not its own.
      writeFileSync(join(folder, `${process.pid}-1`), '')
      startServer('dev')
      await serversRecorded(1)
      expect(running(process.pid)).toBe(true)
      expect(existsSync(join(folder, `${process.pid}-1`))).toBe(false)
    })

    it('other commands never touch the marks', () => {
      const folder = join(temp, 'strutvane-servers')
      mkdirSync(folder, { recursive: true })
      writeFileSync(join(folder, `${process.pid}-1`), '')
      const result = spawnSync(process.execPath, ['strut.js', 'migrate'], {
        cwd: inside,
        env: env(),
        encoding: 'utf8',
      })
      expect(result.stdout).toBe('ran migrate')
      expect(existsSync(join(folder, `${process.pid}-1`))).toBe(true)
    })
  },
)

/** A process's start time from /proc (field 22), as strut.js records it. */
function startTime(pid: number | undefined): string {
  const stat = readFileSync(`/proc/${String(pid)}/stat`, 'utf8')
  return stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19] ?? ''
}
