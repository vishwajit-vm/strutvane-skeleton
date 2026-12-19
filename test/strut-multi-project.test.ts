/**
 * Several Strutvane projects on one computer, in Docker mode (create-strutvane issue #20). A fake
 * `docker` (test/fake-docker.ts) stands in for the engine; ports are real: a test that needs a
 * taken port listens on it itself.
 *
 * - The Docker name is this folder's own: a name another project folder's containers use is
 *   refused before anything runs (two folders named "shop" never share containers).
 * - Every published port is checked at `services:up` and before `dev` / `start`; a taken one moves
 *   to a free port, saved in .env and printed; Docker's raw "port is already allocated" is never
 *   shown.
 * - A second `dev` restarts no container: with everything running, no `compose up` at all.
 * - `services:destroy` removes exactly this project's containers, volumes and network, lists them
 *   and asks first (`--yes` for scripts).
 * - Docker's "What's next" hints are off for every docker call.
 */
import { spawn, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { createServer, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { FAKE_DOCKER } from './fake-docker.ts'
import { TEMPLATE } from './helpers.ts'

let root = ''
let fakeDocker = ''
let counter = 0

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'mp1214-strut-'))
  fakeDocker = join(root, 'fake-docker.cjs')
  writeFileSync(fakeDocker, FAKE_DOCKER)
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

const servers: Server[] = []
afterEach(async () => {
  await Promise.all(
    servers.splice(0).map((server) => new Promise((done) => server.close(() => done(undefined)))),
  )
})

/** Listen on a free 127.0.0.1 port (another program holding it); resolves to the port. */
function holdPort(port = 0): Promise<number> {
  return new Promise((done, fail) => {
    const server = createServer()
    server.once('error', fail)
    server.listen({ host: '127.0.0.1', port, exclusive: true }, () => {
      servers.push(server)
      const address = server.address()
      done(typeof address === 'object' && address !== null ? address.port : 0)
    })
  })
}

/** A free port, released again (nothing listens on it). */
async function freePort(): Promise<number> {
  const port = await holdPort()
  const server = servers.pop()
  await new Promise((done) => server?.close(() => done(undefined)))
  return port
}

/**
 * A new Docker-mode project folder with this .env. Like create-strutvane, it records that the
 * Docker name was generated for this folder (.strutvane/local/docker-name.json), unless
 * `recorded` is false (a project from an older installer, or a name typed by hand).
 */
function project(env: string, name = 'shop', recorded = true): string {
  counter += 1
  const folder = join(root, `p${counter}`, name)
  mkdirSync(join(folder, 'docker'), { recursive: true })
  copyFileSync(join(TEMPLATE, 'strut.js'), join(folder, 'strut.js'))
  writeFileSync(
    join(folder, 'strutvane.json'),
    JSON.stringify({ answers: { docker: true, name: 'shop' } }),
  )
  writeFileSync(join(folder, '.env'), env)
  const docker = /^COMPOSE_PROJECT_NAME=(.+)$/m.exec(env)?.[1]
  if (recorded && docker !== undefined) record(folder, docker)
  return folder
}

/** Write the name record create-strutvane writes when it claims a Docker name. */
function record(folder: string, name: string, at = folder, generated = true): void {
  mkdirSync(join(folder, '.strutvane', 'local'), { recursive: true })
  writeFileSync(
    join(folder, '.strutvane', 'local', 'docker-name.json'),
    JSON.stringify({ name, folder: realpathSync.native(at), generated }),
  )
}

/** Write a name record as it is, for folders that do not exist or records of another system. */
function rawRecord(folder: string, content: Record<string, unknown>): void {
  mkdirSync(join(folder, '.strutvane', 'local'), { recursive: true })
  writeFileSync(join(folder, '.strutvane', 'local', 'docker-name.json'), JSON.stringify(content))
}

interface Run {
  readonly code: number
  readonly output: string
  readonly calls: string[][]
  readonly hints: string[]
}

/** Run `node strut.js <args>` in `folder` with the fake docker (asynchronously: ports stay live). */
function strut(folder: string, args: string[], env: Record<string, string> = {}): Promise<Run> {
  const log = join(folder, 'docker.log')
  const hints = join(folder, 'hints.log')
  writeFileSync(log, '')
  writeFileSync(hints, '')
  rmSync(join(folder, 'fake-state.json'), { force: true })
  const overridden = new Set(Object.keys(env).map((key) => key.toLowerCase()))
  const inherited = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) =>
        !overridden.has(key.toLowerCase()) && !/^(FAKE_|STRUTVANE_IN_CONTAINER)/i.test(key),
    ),
  )
  return new Promise((done) => {
    const child = spawn(process.execPath, ['strut.js', ...args], {
      cwd: folder,
      env: {
        ...inherited,
        STRUT_CONTAINER_CLI: fakeDocker,
        FAKE_LOG: log,
        FAKE_HINTS_LOG: hints,
        FAKE_STATE: join(folder, 'fake-state.json'),
        // Docker on this computer unless a test says otherwise (the fake's context is local).
        DOCKER_HOST: '',
        REMOTE_CONTAINERS: '',
        CODESPACES: '',
        ...env,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString()
    })
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString()
    })
    child.once('close', (code) => {
      const calls = readFileSync(log, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as string[])
      const given = readFileSync(hints, 'utf8').split('\n').filter(Boolean)
      done({ code: code ?? -1, output, calls, hints: given })
    })
  })
}

/** The compose sub-command of each `docker compose` call (after -p, --env-file and -f). */
function composeCalls(calls: string[][]): string[][] {
  return calls.filter((call) => call[0] === 'compose').map((call) => call.slice(7))
}

/** A compose config publishing these ports per service. */
function config(ports: Record<string, number[]>): string {
  return JSON.stringify({
    services: Object.fromEntries(
      Object.entries(ports).map(([service, list]) => [
        service,
        {
          ports: list.map((port) => ({
            host_ip: '127.0.0.1',
            target: port,
            published: String(port),
          })),
        },
      ]),
    ),
  })
}

/** `docker ps` lines: name, service, state, folder (`{folder}` = this project's), ports. */
function containers(
  rows: { service: string; state?: string; port?: number; folder?: string }[],
): string {
  return `${rows
    .map(
      (row) =>
        `shop-${row.service}-1\t${row.service}\t${row.state ?? 'running'}\t${row.folder ?? '{folder}'}\t${row.port === undefined ? '' : `127.0.0.1:${row.port}->${row.port}/tcp`}`,
    )
    .join('\n')}\n`
}

const ENV = 'COMPOSE_PROJECT_NAME=shop-1a2b3c\nDB_CONNECTION=mysql\n'

describe('the Docker name belongs to this folder', () => {
  it('refuses a name another folder’s containers use, before running anything, and suggests a name of its own', async () => {
    const folder = project(ENV)
    // Another Docker-mode project that still exists (its compose file is there).
    const other = resolve(root, 'elsewhere', 'shop', 'docker')
    mkdirSync(other, { recursive: true })
    writeFileSync(join(other, 'compose.yaml'), 'services: {}\n')
    for (const command of [['migrate'], ['services:up'], ['dev'], ['services:destroy', '--yes']]) {
      const result = await strut(folder, command, {
        FAKE_CONTAINERS: containers([
          { service: 'app', folder: other },
          { service: 'db', folder: other },
        ]),
      })
      expect(result.code, command.join(' ')).toBe(1)
      expect(result.output).toContain(
        'The Docker name "shop-1a2b3c" (COMPOSE_PROJECT_NAME in .env) is already used by another project folder',
      )
      expect(result.output).toContain(resolve(root, 'elsewhere', 'shop'))
      // A new name with a random code (like create-strutvane's), and what happens to the data.
      expect(result.output).toMatch(/COMPOSE_PROJECT_NAME=shop-[0-9a-f]{6}\n/)
      expect(result.output).not.toContain('COMPOSE_PROJECT_NAME=shop-1a2b3c\n')
      expect(result.output).toContain('The database under this name is the one that folder uses')
      // Only listings ran: no compose call, no exec, no removal.
      expect(
        result.calls.every((call) => call[0] === 'ps' || call[0] === 'context'),
        command.join(' '),
      ).toBe(true)
    }
  })

  it('the other folder counts while it exists, even without its compose file (git clean)', async () => {
    const folder = project(ENV)
    const other = resolve(root, 'cleaned', 'shop', 'docker')
    mkdirSync(resolve(root, 'cleaned', 'shop'), { recursive: true })
    for (const command of [['services:up'], ['services:destroy', '--yes', '--adopt-moved']]) {
      const result = await strut(folder, command, {
        FAKE_CONTAINERS: containers([{ service: 'app', folder: other }]),
      })
      expect(result.code, command.join(' ')).toBe(1)
      expect(result.output).toContain('is already used by another project folder')
      expect(result.calls.some((call) => call.includes('rm') || call.includes('up'))).toBe(false)
    }
  })

  it('accepts its own containers, and containers without a folder label', async () => {
    const folder = project(ENV)
    const result = await strut(folder, ['migrate'], {
      FAKE_CONTAINERS: containers([{ service: 'app' }, { service: 'db', folder: '' }]),
    })
    expect(result.code, result.output).toBe(0)
    expect(composeCalls(result.calls)).toEqual([['exec', '-T', 'app', 'node', 'strut', 'migrate']])
  })

  it('containers of a folder that no longer exists are this project, moved: services:up recreates them here', async () => {
    const folder = project(ENV)
    const gone = resolve(root, 'gone', 'shop', 'docker')
    const moved = containers([
      { service: 'app', folder: gone },
      { service: 'db', folder: gone },
      { service: 'mailpit', folder: gone },
    ])
    // A command that runs in the app container would not see this folder's files: say what to do.
    const migrate = await strut(folder, ['migrate'], { FAKE_CONTAINERS: moved })
    expect(migrate.code).toBe(1)
    expect(migrate.output).toContain('which no longer exists')
    expect(migrate.output).toContain(`shop-app-1: made in ${resolve(root, 'gone', 'shop')}`)
    expect(migrate.output).toContain('node strut services:up')
    expect(composeCalls(migrate.calls).some((call) => call[0] === 'exec')).toBe(false)
    // Never taken over on its own (the folder may be on a drive that is not connected): a start
    // without a terminal refuses, with the flag that says "moved".
    for (const command of [['services:up'], ['dev']]) {
      const refused = await strut(folder, command, { FAKE_CONTAINERS: moved })
      expect(refused.code, command.join(' ')).toBe(1)
      expect(refused.output).toContain('node strut services:up --adopt-moved')
      expect(composeCalls(refused.calls).filter((call) => call[0] === 'up')).toEqual([])
    }
    // services:up --adopt-moved takes them back: every container recreated once, for this folder.
    const up = await strut(folder, ['services:up', '--adopt-moved'], { FAKE_CONTAINERS: moved })
    expect(up.code, up.output).toBe(0)
    expect(up.output).toContain('recreating them for this folder')
    expect(up.output).not.toContain('already used by another project folder')
    expect(composeCalls(up.calls).filter((call) => call[0] === 'up')).toEqual([
      ['up', '-d', '--wait', '--wait-timeout', '180', '--force-recreate'],
    ])
  })

  it('down and destroy never take over a moved project’s containers; --adopt-moved lists each old folder', async () => {
    const folder = project(ENV)
    const gone = resolve(root, 'gone2', 'shop', 'docker')
    const moved = containers([
      { service: 'app', folder: gone },
      { service: 'db', folder: gone },
    ])
    for (const command of [
      ['services:down'],
      ['services:down', '--volumes', '--force'],
      ['services:destroy', '--yes'],
    ]) {
      const result = await strut(folder, command, { FAKE_CONTAINERS: moved })
      expect(result.code, command.join(' ')).toBe(1)
      expect(result.output).toContain('which no longer exists')
      expect(result.output).toContain('node strut services:up')
      expect(result.calls.some((call) => call.includes('rm') || call.includes('down'))).toBe(false)
    }
    const adopted = await strut(folder, ['services:destroy', '--yes', '--adopt-moved'], {
      FAKE_CONTAINERS: moved,
    })
    expect(adopted.code, adopted.output).toBe(0)
    expect(adopted.output).toContain(`shop-app-1: made in ${resolve(root, 'gone2', 'shop')}`)
    expect(adopted.calls).toContainEqual(['rm', '-f', '-v', 'shop-app-1', 'shop-db-1'])
  })

  it('a folder this computer cannot check is refused everywhere until --adopt-moved', async () => {
    const folder = project(ENV)
    // A path of another system (WSL's /mnt/c form on Windows, a Windows path elsewhere), a drive or
    // mount that is not connected, and a Docker engine on another machine.
    const missingDrive =
      process.platform === 'win32'
        ? `${[...'QRSTUVWXYZ'].find((letter) => !existsSync(`${letter}:\\`)) ?? 'Q'}:\\apps\\shop\\docker`
        : '/Volumes/mp1215-unplugged/shop/docker'
    const cases: [string, Record<string, string>][] = [
      [process.platform === 'win32' ? '/mnt/c/apps/shop/docker' : 'C:\\apps\\shop\\docker', {}],
      [missingDrive, {}],
      [resolve(root, 'gone3', 'shop', 'docker'), { FAKE_DOCKER_ENDPOINT: 'ssh://me@build-box' }],
      [resolve(root, 'gone3', 'shop', 'docker'), { DOCKER_HOST: 'tcp://10.0.0.5:2376' }],
    ]
    // strut.js inside a dev container or Codespaces: Docker's folders are another file system's.
    cases.push([resolve(root, 'gone4', 'shop', 'docker'), { REMOTE_CONTAINERS: 'true' }])
    cases.push([resolve(root, 'gone4', 'shop', 'docker'), { CODESPACES: 'true' }])
    for (const [old, extra] of cases) {
      const listing = containers([{ service: 'app', folder: old }])
      for (const command of [
        ['services:up'],
        ['dev'],
        ['migrate'],
        ['services:destroy', '--yes'],
      ]) {
        const result = await strut(folder, command, { FAKE_CONTAINERS: listing, ...extra })
        expect(result.code, `${old} ${command.join(' ')}`).toBe(1)
        expect(result.output).toContain('a folder this computer cannot check')
        expect(result.output).toContain('shop-app-1: made in')
        expect(result.output).toContain('node strut services:up --adopt-moved')
        expect(composeCalls(result.calls)).toEqual([])
        expect(result.calls.some((call) => call.includes('rm'))).toBe(false)
      }
      const up = await strut(folder, ['services:up', '--adopt-moved'], {
        FAKE_CONTAINERS: listing,
        ...extra,
      })
      expect(up.code, up.output).toBe(0)
      expect(composeCalls(up.calls).filter((call) => call[0] === 'up')[0]).toContain(
        '--force-recreate',
      )
    }
  })

  it.skipIf(process.platform !== 'win32')('compares Windows folders without case', async () => {
    const folder = project(ENV)
    const result = await strut(folder, ['migrate'], {
      FAKE_CONTAINERS: containers([
        { service: 'app', folder: join(folder, 'docker').toUpperCase() },
      ]),
    })
    expect(result.code, result.output).toBe(0)
  })

  it('the same folder reached through a link or junction is this folder', async () => {
    const folder = project(ENV)
    const link = join(root, `link-${counter}`)
    symlinkSync(folder, link, process.platform === 'win32' ? 'junction' : 'dir')
    const result = await strut(folder, ['migrate'], {
      FAKE_CONTAINERS: containers([{ service: 'app', folder: join(link, 'docker') }]),
    })
    expect(result.code, result.output).toBe(0)
    expect(composeCalls(result.calls)).toEqual([['exec', '-T', 'app', 'node', 'strut', 'migrate']])
  })

  it('a docker listing it cannot read stops before anything runs', async () => {
    const folder = project(ENV)
    const result = await strut(folder, ['services:destroy', '--yes'], {
      FAKE_PS_RAW: 'shop-app-1\tapp\trunning\n',
    })
    expect(result.code).toBe(1)
    expect(result.output).toContain('in a form strut.js does not read')
    expect(result.calls.some((call) => call.includes('rm'))).toBe(false)
  })

  it('a command whose container is removed underneath says so instead of a bare exit 137', async () => {
    const folder = project(ENV)
    const result = await strut(folder, ['migrate'], {
      FAKE_CONTAINERS: containers([{ service: 'app' }]),
      FAKE_EXEC_CODE: '137',
    })
    expect(result.code).toBe(137)
    expect(result.output).toContain(
      'Stopped: the app container stopped or was removed while this ran',
    )
    expect(result.output).toContain('node strut services:up')
    // Still running (the command itself was killed): no such line.
    const alive = await strut(folder, ['migrate'], {
      FAKE_CONTAINERS: containers([{ service: 'app' }]),
      FAKE_EXEC_CODE: '137',
      FAKE_STICKY: '1',
    })
    expect(alive.code).toBe(137)
    expect(alive.output).not.toContain('Stopped: the app container')
  })

  it('says how to fix a Docker that does not answer', async () => {
    const folder = project(ENV)
    const result = await strut(folder, ['migrate'], { FAKE_FAIL_PS: '1' })
    expect(result.code).toBe(1)
    expect(result.output).toContain('Docker is not answering')
    expect(result.output).toContain('Start Docker Desktop')
  })

  it('a project without COMPOSE_PROJECT_NAME is sent to setup', async () => {
    const folder = project('DB_CONNECTION=mysql\n')
    const result = await strut(folder, ['services:up'])
    expect(result.code).toBe(1)
    expect(result.output).toContain('COMPOSE_PROJECT_NAME is missing in .env. Run: npm run setup')
    expect(result.calls).toEqual([])
  })
})

describe('Docker hints are off', () => {
  it('every docker call gets DOCKER_CLI_HINTS=false', async () => {
    const folder = project(ENV)
    const result = await strut(folder, ['migrate'])
    expect(result.hints.length).toBeGreaterThan(0)
    expect(new Set(result.hints)).toEqual(new Set(['false']))
  })
})

describe('a second dev restarts no container', () => {
  it('everything running with its ports: no compose up, straight to the server', async () => {
    const [app, db, mail] = [await freePort(), await freePort(), await freePort()]
    const folder = project(`${ENV}APP_PORT=${app}\nFORWARD_DB_PORT=${db}\n`)
    for (const command of ['dev', 'start']) {
      const result = await strut(folder, [command], {
        FAKE_CONFIG: config({ app: [app], db: [db], mailpit: [mail] }),
        FAKE_CONTAINERS: containers([
          { service: 'app', port: app },
          { service: 'db', port: db },
          { service: 'mailpit', port: mail },
        ]),
      })
      expect(result.code, result.output).toBe(0)
      expect(composeCalls(result.calls)).toEqual([
        ['config', '--format', 'json'],
        ['exec', '-T', 'app', 'node', 'strut', command],
      ])
    }
  })

  it('a stopped service is started with a plain up: running ones are never recreated', async () => {
    const folder = project(ENV)
    const result = await strut(folder, ['dev'], {
      FAKE_CONTAINERS: containers([
        { service: 'app' },
        { service: 'db', state: 'exited' },
        { service: 'mailpit' },
      ]),
    })
    expect(result.code, result.output).toBe(0)
    const compose = composeCalls(result.calls)
    expect(compose.filter((call) => call[0] === 'up')).toEqual([
      ['up', '-d', '--wait', '--wait-timeout', '180'],
    ])
    expect(compose.flat()).not.toContain('--force-recreate')
    for (const verb of ['down', 'restart', 'stop', 'rm', 'kill'])
      expect(compose.map((call) => call[0])).not.toContain(verb)
    expect(result.output).toContain('Services of shop-1a2b3c are running')
  })

  it('other commands never start or check services', async () => {
    const folder = project(ENV)
    const result = await strut(folder, ['migrate'], {
      FAKE_CONTAINERS: containers([{ service: 'app' }, { service: 'db', state: 'exited' }]),
    })
    expect(composeCalls(result.calls).map((call) => call[0])).toEqual(['exec'])
  })

  it('a running container that lost its published port is recreated, and only that one', async () => {
    const [app, db] = [await freePort(), await freePort()]
    const folder = project(`${ENV}APP_PORT=${app}\nFORWARD_DB_PORT=${db}\n`)
    const result = await strut(folder, ['services:up'], {
      FAKE_PORTS: JSON.stringify({ app: 'APP_PORT', db: 'FORWARD_DB_PORT' }),
      FAKE_UP_UNBOUND: 'db',
      FAKE_CONTAINERS: containers([{ service: 'app', port: app }, { service: 'db' }]),
    })
    expect(result.code, result.output).toBe(0)
    expect(composeCalls(result.calls).filter((call) => call[0] === 'up')).toEqual([
      ['up', '-d', '--wait', '--wait-timeout', '180'],
      ['up', '-d', '--wait', '--wait-timeout', '180', '--no-deps', '--force-recreate', 'db'],
    ])
  })
})

describe('ports are checked at services:up, dev and start', () => {
  it('a taken database port moves to a free one, saved in .env (other lines kept) and printed', async () => {
    const taken = await holdPort()
    const app = await freePort()
    const folder = project(
      `# comment stays\r\n${ENV.replace(/\n/g, '\r\n')}APP_PORT=${app}\r\nFORWARD_DB_PORT=${taken}\r\nOTHER=x\r\n`,
    )
    const result = await strut(folder, ['services:up'], {
      FAKE_PORTS: JSON.stringify({ app: 'APP_PORT', db: 'FORWARD_DB_PORT' }),
      FAKE_CONTAINERS: containers([
        { service: 'app', state: 'exited' },
        { service: 'db', state: 'exited' },
      ]),
    })
    expect(result.code, result.output).toBe(0)
    const env = readFileSync(join(folder, '.env'), 'utf8')
    const moved = Number(/FORWARD_DB_PORT=(\d+)/.exec(env)?.[1])
    expect(moved).toBeGreaterThan(taken)
    expect(env).toBe(
      `# comment stays\r\n${ENV.replace(/\n/g, '\r\n')}APP_PORT=${app}\r\nFORWARD_DB_PORT=${moved}\r\nOTHER=x\r\n`,
    )
    expect(result.output).toContain(
      `Port ${taken} (db) is in use by another program, so this project now uses ${moved}: saved as FORWARD_DB_PORT=${moved} in .env.`,
    )
    expect(composeCalls(result.calls).filter((call) => call[0] === 'up')).toHaveLength(1)
  })

  it('a taken app port moves APP_PORT and APP_URL together', async () => {
    const taken = await holdPort()
    const folder = project(`${ENV}APP_URL=http://localhost:${taken}\nAPP_PORT=${taken}\n`)
    const result = await strut(folder, ['dev'], {
      FAKE_PORTS: JSON.stringify({ app: 'APP_PORT' }),
      FAKE_CONTAINERS: containers([{ service: 'app', state: 'exited' }]),
    })
    expect(result.code, result.output).toBe(0)
    const env = readFileSync(join(folder, '.env'), 'utf8')
    const moved = Number(/APP_PORT=(\d+)/.exec(env)?.[1])
    expect(moved).toBeGreaterThan(taken)
    expect(env).toContain(`APP_URL=http://localhost:${moved}\n`)
    expect(result.output).toContain(`saved as APP_PORT=${moved}, APP_URL=http://localhost:${moved}`)
  })

  it('values are written as they are: no $& or $1 expansion', async () => {
    const taken = await holdPort()
    const folder = project(`${ENV}APP_URL=http://localhost:${taken}/a$&b$1\nAPP_PORT=${taken}\n`)
    const result = await strut(folder, ['services:up'], {
      FAKE_PORTS: JSON.stringify({ app: 'APP_PORT' }),
    })
    expect(result.code, result.output).toBe(0)
    const env = readFileSync(join(folder, '.env'), 'utf8')
    const moved = Number(/APP_PORT=(\d+)/.exec(env)?.[1])
    expect(env).toContain(`APP_URL=http://localhost:${moved}/a$&b$1\n`)
  })

  it('another strut.js run writing .env: waits for its lock, then says what to do; a stale lock is cleared', async () => {
    const taken = await holdPort()
    const folder = project(`${ENV}FORWARD_DB_PORT=${taken}\n`)
    const lock = join(folder, '.env.lock')
    writeFileSync(lock, '')
    const before = readFileSync(join(folder, '.env'), 'utf8')
    const busy = await strut(folder, ['services:up'], {
      FAKE_PORTS: JSON.stringify({ db: 'FORWARD_DB_PORT' }),
    })
    expect(busy.code).toBe(1)
    expect(busy.output).toContain('.env is being changed by another strut.js run right now')
    expect(busy.output).not.toMatch(/up -d/)
    expect(readFileSync(join(folder, '.env'), 'utf8')).toBe(before)
    expect(existsSync(lock)).toBe(true) // someone else's: never removed while fresh
    const old = new Date(Date.now() - 60_000)
    utimesSync(lock, old, old)
    const later = await strut(folder, ['services:up'], {
      FAKE_PORTS: JSON.stringify({ db: 'FORWARD_DB_PORT' }),
    })
    expect(later.code, later.output).toBe(0)
    expect(readFileSync(join(folder, '.env'), 'utf8')).not.toContain(`FORWARD_DB_PORT=${taken}\n`)
    expect(existsSync(lock)).toBe(false)
    expect(
      readdirSync(folder).filter((name) => name.endsWith('.tmp') || name.endsWith('.stale')),
    ).toEqual([])
  })

  it('a fresh lock moved aside as stale is put back, never deleted, even when the link back fails', async () => {
    // Loaded into strut.js (NODE_OPTIONS --import): between the age check and the move aside,
    // another run clears the stale lock and locks anew; putting it back fails FAKE_LINK_FAILURES
    // times with EPERM (a share refusing links, a file held for a moment).
    const preload = join(root, 'lock-race.mjs')
    writeFileSync(
      preload,
      [
        "import fs from 'node:fs'",
        "import { syncBuiltinESMExports } from 'node:module'",
        'const rename = fs.renameSync',
        'const link = fs.linkSync',
        "let failures = Number(process.env.FAKE_LINK_FAILURES ?? '0')",
        'fs.renameSync = (from, to) => {',
        "  if (String(from).endsWith('.env.lock') && String(to).endsWith('.stale')) fs.writeFileSync(from, 'other-run\\n')",
        '  return rename(from, to)',
        '}',
        'fs.linkSync = (from, to) => {',
        "  if (String(to).endsWith('.env.lock') && failures > 0) {",
        '    failures -= 1',
        "    throw Object.assign(new Error('EPERM: operation not permitted, link'), { code: 'EPERM' })",
        '  }',
        '  return link(from, to)',
        '}',
        'syncBuiltinESMExports()',
        '',
      ].join('\n'),
    )
    const run = async (failures: string) => {
      const taken = await holdPort()
      const folder = project(`${ENV}FORWARD_DB_PORT=${taken}\n`)
      const lock = join(folder, '.env.lock')
      writeFileSync(lock, 'killed-run\n')
      const old = new Date(Date.now() - 60_000)
      utimesSync(lock, old, old)
      const before = readFileSync(join(folder, '.env'), 'utf8')
      const result = await strut(folder, ['services:up'], {
        FAKE_PORTS: JSON.stringify({ db: 'FORWARD_DB_PORT' }),
        FAKE_LINK_FAILURES: failures,
        NODE_OPTIONS: `--import=${pathToFileURL(preload).href}`,
      })
      expect(result.code).toBe(1)
      expect(readFileSync(join(folder, '.env'), 'utf8')).toBe(before)
      expect(result.output).not.toMatch(/up -d/)
      const aside = readdirSync(folder).filter((name) => name.endsWith('.stale'))
      return { folder, lock, result, aside }
    }
    // The link back keeps failing: the other run's lock is kept aside and named; nothing changed.
    const kept = await run('1000')
    expect(kept.result.output).toContain('could not be put back (EPERM)')
    expect(kept.aside).toHaveLength(1)
    expect(kept.result.output).toContain(kept.aside[0])
    expect(readFileSync(join(kept.folder, kept.aside[0] ?? ''), 'utf8')).toBe('other-run\n')
    // It works on a later try: the lock is back with the other run's nonce, and this run waits.
    const back = await run('2')
    expect(back.result.output).toContain('.env is being changed by another strut.js run right now')
    expect(back.aside).toEqual([])
    expect(readFileSync(back.lock, 'utf8')).toBe('other-run\n')
  })

  it('a symlinked .env stays a link: the file it points to is updated', async (context) => {
    const taken = await holdPort()
    const folder = project('')
    const shared = join(folder, '..', 'shared.env')
    writeFileSync(shared, `${ENV}FORWARD_DB_PORT=${taken}\n`)
    rmSync(join(folder, '.env'))
    try {
      symlinkSync(shared, join(folder, '.env'), 'file')
    } catch {
      context.skip() // Windows without the right to make links
    }
    const result = await strut(folder, ['services:up'], {
      FAKE_PORTS: JSON.stringify({ db: 'FORWARD_DB_PORT' }),
    })
    expect(result.code, result.output).toBe(0)
    expect(lstatSync(join(folder, '.env')).isSymbolicLink()).toBe(true)
    expect(readFileSync(shared, 'utf8')).not.toContain(`FORWARD_DB_PORT=${taken}\n`)
    expect(readFileSync(shared, 'utf8')).toMatch(/FORWARD_DB_PORT=\d+\n/)
  })

  it('a missing key is added (Mailpit falls back to 8025 in the compose file)', async () => {
    const taken = await holdPort()
    const folder = project(ENV)
    const result = await strut(folder, ['services:up'], {
      FAKE_PORTS: JSON.stringify({ mailpit: `FORWARD_MAILPIT_PORT:${taken}` }),
      FAKE_CONTAINERS: containers([{ service: 'mailpit', state: 'exited' }]),
    })
    expect(result.code, result.output).toBe(0)
    expect(readFileSync(join(folder, '.env'), 'utf8')).toMatch(/\nFORWARD_MAILPIT_PORT=\d+\n$/)
  })

  it('a port taken while the containers start is moved and retried; Docker’s raw error is not shown', async () => {
    const port = await freePort()
    const folder = project(`${ENV}FORWARD_DB_PORT=${port}\n`)
    const raw = `Error response from daemon: driver failed programming external connectivity on endpoint shop-db-1: Bind for 127.0.0.1:${port} failed: port is already allocated\n`
    const result = await strut(folder, ['services:up'], {
      FAKE_PORTS: JSON.stringify({ db: 'FORWARD_DB_PORT' }),
      FAKE_CONTAINERS: containers([{ service: 'db', state: 'exited' }]),
      FAKE_UP: JSON.stringify([
        { code: 1, output: ` Container shop-db-1  Starting\n${raw}` },
        { code: 0, output: ' Container shop-db-1  Started\n' },
      ]),
    })
    expect(result.code, result.output).toBe(0)
    expect(result.output).not.toContain('port is already allocated')
    expect(result.output).toContain('Container shop-db-1  Starting')
    expect(result.output).toContain(`Port ${port} (db) is in use by another program`)
    expect(composeCalls(result.calls).filter((call) => call[0] === 'up')).toHaveLength(2)
    expect(
      Number(/FORWARD_DB_PORT=(\d+)/.exec(readFileSync(join(folder, '.env'), 'utf8'))?.[1]),
    ).toBeGreaterThan(port)
  })

  it('stops with a fix after a few tries, still without Docker’s raw error', async () => {
    const port = await freePort()
    const folder = project(`${ENV}FORWARD_DB_PORT=${port}\n`)
    const result = await strut(folder, ['services:up'], {
      FAKE_PORTS: JSON.stringify({ db: 'FORWARD_DB_PORT' }),
      FAKE_CONTAINERS: containers([{ service: 'db', state: 'exited' }]),
      FAKE_UP: JSON.stringify([
        {
          code: 1,
          output:
            'Error response from daemon: Ports are not available: exposing port TCP 127.0.0.1:{FORWARD_DB_PORT} -> 0.0.0.0:0: listen tcp 127.0.0.1:{FORWARD_DB_PORT}: bind: Only one usage of each socket address\n',
        },
      ]),
    })
    expect(result.code).toBe(1)
    expect(result.output).not.toMatch(/ports are not available|only one usage/i)
    expect(result.output).toContain('is taken by another program each time the containers start')
    expect(result.output).toContain('FORWARD_DB_PORT')
    expect(composeCalls(result.calls).filter((call) => call[0] === 'up')).toHaveLength(4)
  })

  it('another failure points at the logs', async () => {
    const folder = project(ENV)
    const result = await strut(folder, ['services:up'], {
      FAKE_CONTAINERS: containers([{ service: 'db', state: 'exited' }]),
      FAKE_UP: JSON.stringify([{ code: 1, output: 'container shop-db-1 is unhealthy\n' }]),
    })
    expect(result.code).toBe(1)
    expect(result.output).toContain('container shop-db-1 is unhealthy')
    expect(result.output).toContain('node strut services:logs')
  })

  it('an unknown services command lists the real ones', async () => {
    const folder = project(ENV)
    const result = await strut(folder, ['services:destory'])
    expect(result.code).toBe(1)
    expect(result.output).toContain('Unknown command services:destory')
    expect(result.output).toContain('services:destroy [--yes]')
  })
})

describe('services:destroy removes this project’s Docker data only', () => {
  /** An anonymous volume's name: 64 hex digits. */
  const ANONYMOUS = 'ab'.repeat(32)
  const objects = {
    FAKE_CONTAINERS: containers([{ service: 'app' }, { service: 'db', state: 'exited' }]),
    FAKE_MOUNTS: `shop-1a2b3c_node-modules\nshop-1a2b3c_db-data\n${ANONYMOUS}\n`,
    FAKE_VOLUMES: 'shop-1a2b3c_db-data\nshop-1a2b3c_meilisearch-data\n',
    FAKE_NETWORKS: 'shop-1a2b3c_default\n',
    FAKE_VOLUME_LABELS: JSON.stringify({
      'shop-1a2b3c_node-modules': 'shop-1a2b3c',
      'shop-1a2b3c_db-data': 'shop-1a2b3c',
      'shop-1a2b3c_meilisearch-data': 'shop-1a2b3c',
    }),
    FAKE_VOLUMES_ALL: `${'ab'.repeat(32)}\n`,
  }

  it('without --yes and without a terminal: lists everything, removes nothing', async () => {
    const folder = project(ENV)
    const result = await strut(folder, ['services:destroy'], objects)
    expect(result.code).toBe(1)
    expect(result.output).toContain('This removes everything Docker holds for shop-1a2b3c')
    expect(result.output).toContain('containers: shop-app-1, shop-db-1')
    expect(result.output).toContain(
      `volumes:    ${ANONYMOUS}, shop-1a2b3c_db-data, shop-1a2b3c_meilisearch-data, shop-1a2b3c_node-modules`,
    )
    expect(result.output).toContain('networks:   shop-1a2b3c_default')
    expect(result.output).toContain('node strut services:destroy --yes')
    expect(result.calls.some((call) => call.includes('rm'))).toBe(false)
  })

  it('--yes removes exactly those (containers with -v first), then checks and says what went', async () => {
    const folder = project(ENV)
    const result = await strut(folder, ['services:destroy', '--yes'], objects)
    expect(result.code, result.output).toBe(0)
    const removals = result.calls.filter((call) => call.includes('rm'))
    expect(removals).toEqual([
      ['rm', '-f', '-v', 'shop-app-1', 'shop-db-1'],
      [
        'volume',
        'rm',
        ANONYMOUS,
        'shop-1a2b3c_db-data',
        'shop-1a2b3c_meilisearch-data',
        'shop-1a2b3c_node-modules',
      ],
      ['network', 'rm', 'shop-1a2b3c_default'],
    ])
    // Listings use the exact project label; nothing is removed by a name pattern.
    for (const call of result.calls.filter((call) => call.includes('--filter')))
      expect(call).toContain('label=com.docker.compose.project=shop-1a2b3c')
    expect(result.output).toContain("Removed shop-1a2b3c's Docker data:")
    expect(result.output).toContain('npm run setup')
  })

  it('never another project’s volume a container mounts; declared volumes without labels are found', async () => {
    const folder = project(ENV)
    writeFileSync(join(folder, 'docker', 'compose.yaml'), 'services: {}\n')
    const result = await strut(folder, ['services:destroy', '--yes'], {
      ...objects,
      FAKE_MOUNTS: `${ANONYMOUS}\nother-9f8e7d_db-data\nshop-1a2b3c_loose\n`,
      FAKE_VOLUMES: '',
      FAKE_CONFIG: JSON.stringify({
        services: { app: {}, db: {} },
        volumes: {
          'db-data': { name: 'shop-1a2b3c_db-data' },
          'node-modules': { name: 'shop-1a2b3c_node-modules' },
        },
      }),
      // node-modules was never created; db-data lost its labels; the other project's volume is
      // labelled with its own name; a mounted unlabelled volume the compose file does not
      // declare is nobody's for sure: kept.
      FAKE_VOLUMES_ALL: `${ANONYMOUS}\nshop-1a2b3c_db-data\nshop-1a2b3c_loose\n`,
      FAKE_VOLUME_LABELS: JSON.stringify({ 'other-9f8e7d_db-data': 'other-9f8e7d' }),
    })
    expect(result.code, result.output).toBe(0)
    const removed = result.calls.find((call) => call[0] === 'volume' && call[1] === 'rm')
    expect(removed).toEqual(['volume', 'rm', ANONYMOUS, 'shop-1a2b3c_db-data'])
    expect(result.output).toContain('other-9f8e7d_db-data (belongs to other-9f8e7d)')
    expect(result.output).toContain("shop-1a2b3c_loose (not this project's)")
  })

  it('a volume the compose file marks external or names itself is kept, even when labelled with this project', async () => {
    const folder = project(ENV)
    writeFileSync(join(folder, 'docker', 'compose.yaml'), 'services: {}\n')
    const result = await strut(folder, ['services:destroy', '--yes'], {
      ...objects,
      FAKE_MOUNTS: 'shared-pg\nshop-1a2b3c_cache\n',
      // Compose labels a `name:` override with the project that created it: still shared.
      FAKE_VOLUMES: 'shared-pg\nshop-1a2b3c_db-data\n',
      FAKE_CONFIG: JSON.stringify({
        services: { app: {}, db: {} },
        volumes: {
          'db-data': { name: 'shop-1a2b3c_db-data' },
          pg: { name: 'shared-pg' },
          cache: { name: 'shop-1a2b3c_cache', external: true },
        },
      }),
      FAKE_VOLUME_LABELS: JSON.stringify({
        'shared-pg': 'shop-1a2b3c',
        'shop-1a2b3c_db-data': 'shop-1a2b3c',
        'shop-1a2b3c_cache': '',
      }),
      FAKE_VOLUMES_ALL: 'shop-1a2b3c_cache\n',
    })
    expect(result.code, result.output).toBe(0)
    const removed = result.calls.find((call) => call[0] === 'volume' && call[1] === 'rm')
    expect(removed).toEqual(['volume', 'rm', 'shop-1a2b3c_db-data'])
    expect(result.output).toContain('shared-pg (external or shared in docker/compose.yaml)')
    expect(result.output).toContain('shop-1a2b3c_cache (external or shared in docker/compose.yaml)')
  })

  it('services:down --volumes: compose down without -v, then only this project’s volumes go', async () => {
    const folder = project(ENV)
    writeFileSync(join(folder, 'docker', 'compose.yaml'), 'services: {}\n')
    const result = await strut(folder, ['services:down', '--volumes', '--force'], {
      ...objects,
      FAKE_MOUNTS: `${ANONYMOUS}\nshared-pg\nshop-1a2b3c_db-data\n`,
      FAKE_VOLUMES: 'shop-1a2b3c_db-data\nshared-pg\n',
      FAKE_CONFIG: JSON.stringify({
        services: { app: {}, db: {} },
        volumes: { 'db-data': { name: 'shop-1a2b3c_db-data' }, pg: { name: 'shared-pg' } },
      }),
      FAKE_VOLUME_LABELS: JSON.stringify({
        'shop-1a2b3c_db-data': 'shop-1a2b3c',
        'shared-pg': 'shop-1a2b3c',
      }),
    })
    expect(result.code, result.output).toBe(0)
    expect(composeCalls(result.calls).filter((call) => call[0] === 'down')).toEqual([['down']])
    expect(result.calls.find((call) => call[0] === 'volume' && call[1] === 'rm')).toEqual([
      'volume',
      'rm',
      ANONYMOUS,
      'shop-1a2b3c_db-data',
    ])
    expect(result.output).toContain('shared-pg (external or shared in docker/compose.yaml)')
  })

  it('without a readable compose file only <project>_* and anonymous volumes go', async () => {
    const folder = project(ENV) // no docker/compose.yaml: Compose's config cannot be read
    const result = await strut(folder, ['services:destroy', '--yes'], {
      ...objects,
      FAKE_MOUNTS: `${ANONYMOUS}\nshared-pg\n`,
      FAKE_VOLUMES: 'shop-1a2b3c_db-data\nshared-pg\n',
      FAKE_VOLUME_LABELS: JSON.stringify({
        'shop-1a2b3c_db-data': 'shop-1a2b3c',
        'shared-pg': 'shop-1a2b3c',
      }),
    })
    expect(result.code, result.output).toBe(0)
    expect(result.calls.find((call) => call[0] === 'volume' && call[1] === 'rm')).toEqual([
      'volume',
      'rm',
      ANONYMOUS,
      'shop-1a2b3c_db-data',
    ])
    expect(result.output).toContain(
      'shared-pg (docker/compose.yaml could not be read: maybe shared)',
    )
  })

  it('nothing there: says so and removes nothing', async () => {
    const folder = project(ENV)
    const result = await strut(folder, ['services:destroy', '--yes'], { FAKE_CONTAINERS: '' })
    expect(result.code).toBe(0)
    expect(result.output).toContain('Docker holds nothing for shop-1a2b3c')
    expect(result.calls.some((call) => call.includes('rm'))).toBe(false)
  })

  it('what Docker would not remove is listed with its reason and the fix', async () => {
    const folder = project(ENV)
    const result = await strut(folder, ['services:destroy', '--yes'], {
      ...objects,
      FAKE_STICKY: '1',
    })
    expect(result.code).toBe(1)
    expect(result.output).toContain("Some of shop-1a2b3c's Docker data could not be removed")
    expect(result.output).toContain('docker said: volume is in use')
  })
})

describe('Docker names: checked, and a plain name is treated as shared', () => {
  it('a name Docker or strut.js would misread stops every command with the fix', async () => {
    for (const name of ['My_App', 'shop_1', '-shop', 'Shop']) {
      const folder = project(`COMPOSE_PROJECT_NAME=${name}\nDB_CONNECTION=mysql\n`)
      const result = await strut(folder, ['services:up'])
      expect(result.code, name).toBe(1)
      expect(result.output).toContain(`COMPOSE_PROJECT_NAME in .env is "${name}"`)
      expect(result.output).toContain('node strut services:rename')
      expect(result.calls).toEqual([])
    }
  })

  const PLAIN = 'COMPOSE_PROJECT_NAME=shop\nDB_CONNECTION=mysql\n'
  const objects = {
    FAKE_CONTAINERS: containers([
      { service: 'app', state: 'exited' },
      { service: 'db', state: 'exited' },
    ]),
    FAKE_VOLUMES: 'shop_db-data\nshop_node-modules\n',
    FAKE_VOLUME_LABELS: JSON.stringify({ 'shop_db-data': 'shop', 'shop_node-modules': 'shop' }),
    FAKE_CONFIG: JSON.stringify({
      services: { app: { image: 'node:24-alpine' }, db: {} },
      volumes: { 'db-data': {}, 'node-modules': {} },
    }),
  }

  it('services:up says the plain name may be shared, and how to change it keeping the data', async () => {
    const folder = project(PLAIN, 'shop', false)
    const result = await strut(folder, ['services:up'])
    expect(result.code, result.output).toBe(0)
    expect(result.output).toContain(
      'the Docker name "shop" (COMPOSE_PROJECT_NAME in .env) was not made for this project',
    )
    expect(result.output).toContain('keeping its data: node strut services:rename')
  })

  it('destroy and down --volumes under a plain name ignore --yes / --force: the name must be typed', async () => {
    const folder = project(PLAIN, 'shop', false)
    writeFileSync(join(folder, 'docker', 'compose.yaml'), 'services: {}\n')
    for (const command of [
      ['services:destroy', '--yes'],
      ['services:destroy', '--force'],
      ['services:down', '--volumes', '--force'],
    ]) {
      const result = await strut(folder, command, objects)
      expect(result.code, command.join(' ')).toBe(1)
      expect(result.output).toContain('so another project folder may use it too')
      expect(result.output).toContain('--yes and --force are not enough')
      expect(result.calls.some((call) => call.includes('rm') || call.includes('down'))).toBe(false)
    }
  })

  it('services:rename copies each named volume to the new name, then writes .env; the old ones stay', async () => {
    const folder = project(PLAIN, 'shop', false)
    writeFileSync(join(folder, 'docker', 'compose.yaml'), 'services: {}\n')
    const result = await strut(folder, ['services:rename', '--yes'], objects)
    expect(result.code, result.output).toBe(0)
    const fresh = /^COMPOSE_PROJECT_NAME=(shop-[0-9a-f]{6})$/m.exec(
      readFileSync(join(folder, '.env'), 'utf8'),
    )?.[1]
    expect(fresh).toBeDefined()
    expect(readFileSync(join(folder, '.env'), 'utf8')).toContain('DB_CONNECTION=mysql\n')
    expect(composeCalls(result.calls).filter((call) => call[0] === 'down')).toEqual([['down']])
    for (const key of ['db-data', 'node-modules']) {
      expect(result.calls).toContainEqual([
        'volume',
        'create',
        '--label',
        `com.docker.compose.project=${fresh}`,
        '--label',
        `com.docker.compose.volume=${key}`,
        `${fresh}_${key}`,
      ])
      expect(result.calls).toContainEqual([
        'run',
        '--rm',
        '--user',
        '0:0',
        '--entrypoint',
        'sh',
        '-v',
        `shop_${key}:/from:ro`,
        '-v',
        `${fresh}_${key}:/to`,
        'node:24-alpine',
        '-c',
        'cp -a /from/. /to/',
      ])
    }
    expect(result.calls.some((call) => call[0] === 'volume' && call[1] === 'rm')).toBe(false)
    expect(result.output).toContain(
      'The volumes under the old name are kept: shop_db-data, shop_node-modules',
    )
    expect(result.output).not.toContain('docker volume rm')
    // The new name is recorded as generated for this folder: no typed confirmation needed now.
    const saved = JSON.parse(
      readFileSync(join(folder, '.strutvane', 'local', 'docker-name.json'), 'utf8'),
    )
    expect(saved).toEqual({ name: fresh, folder: realpathSync.native(folder), generated: true })
  })

  it('a copy that fails removes the new volumes again and leaves .env as it was', async () => {
    const folder = project(PLAIN, 'shop', false)
    writeFileSync(join(folder, 'docker', 'compose.yaml'), 'services: {}\n')
    const result = await strut(folder, ['services:rename', '--yes'], {
      ...objects,
      FAKE_FAIL_RUN: '1',
    })
    expect(result.code).toBe(1)
    expect(result.output).toContain('Nothing was changed: .env still says shop')
    const removed = result.calls.find((call) => call[0] === 'volume' && call[1] === 'rm')
    expect(removed?.slice(2)).toHaveLength(1)
    expect(removed?.[2]).toMatch(/^shop-[0-9a-f]{6}_db-data$/)
    expect(readFileSync(join(folder, '.env'), 'utf8')).toBe(PLAIN)
  })

  it('rename refuses while the project runs, and never reuses a volume that exists', async () => {
    const folder = project(PLAIN, 'shop', false)
    writeFileSync(join(folder, 'docker', 'compose.yaml'), 'services: {}\n')
    const running = await strut(folder, ['services:rename', '--yes'], {
      ...objects,
      FAKE_CONTAINERS: containers([{ service: 'app' }]),
    })
    expect(running.code).toBe(1)
    expect(running.output).toContain('Stop it first')
    const taken = await strut(folder, ['services:rename', '--yes'], {
      ...objects,
      FAKE_VOLUMES_EXIST_PREFIX: 'shop-',
    })
    expect(taken.code).toBe(1)
    expect(taken.output).toContain('A volume with the new name exists already')
    for (const result of [running, taken]) {
      expect(result.calls.some((call) => call.includes('create') || call.includes('down'))).toBe(
        false,
      )
      expect(readFileSync(join(folder, '.env'), 'utf8')).toBe(PLAIN)
    }
  })

  it('rename: .env that cannot be written removes the copies again; anonymous volumes are named as not copied', async () => {
    const folder = project(PLAIN, 'shop', false)
    writeFileSync(join(folder, 'docker', 'compose.yaml'), 'services: {}\n')
    writeFileSync(join(folder, '.env.lock'), '1 other\n') // another strut.js run holds .env
    const result = await strut(folder, ['services:rename', '--yes'], {
      ...objects,
      FAKE_MOUNTS: `${'cd'.repeat(32)}\n`,
      FAKE_VOLUMES_ALL: `${'cd'.repeat(32)}\n`,
    })
    expect(result.code).toBe(1)
    expect(result.output).toContain(`Anonymous volumes (${'cd'.repeat(32)}) are not copied`)
    const created = result.calls.filter((call) => call[0] === 'volume' && call[1] === 'create')
    const removed = result.calls.find((call) => call[0] === 'volume' && call[1] === 'rm')
    expect(created).toHaveLength(2)
    expect(removed?.slice(2).sort()).toEqual(created.map((call) => call.at(-1)).sort())
    expect(readFileSync(join(folder, '.env'), 'utf8')).toBe(PLAIN)
  })

  it('without --yes and without a terminal: says what it would do, changes nothing', async () => {
    const folder = project(PLAIN, 'shop', false)
    const result = await strut(folder, ['services:rename'], objects)
    expect(result.code).toBe(1)
    expect(result.output).toContain('node strut services:rename --yes')
    expect(readFileSync(join(folder, '.env'), 'utf8')).toBe(PLAIN)
    expect(result.calls.some((call) => call.includes('create') || call.includes('down'))).toBe(
      false,
    )
  })
})

describe('a copied project folder never uses the original’s data', () => {
  const objects = {
    FAKE_CONTAINERS: '',
    FAKE_VOLUMES: 'shop-1a2b3c_db-data\n',
    FAKE_VOLUME_LABELS: JSON.stringify({ 'shop-1a2b3c_db-data': 'shop-1a2b3c' }),
  }

  it('the original folder still exists: services:up and dev refuse, pointing at services:rename', async () => {
    const original = project(ENV)
    const copy = project(ENV, 'shop-v2', false)
    record(copy, 'shop-1a2b3c', original) // `cp -r shop shop-v2` copies the record too
    for (const command of [['services:up'], ['dev'], ['services:up', '--adopt-moved']]) {
      const result = await strut(copy, command, objects)
      expect(result.code, command.join(' ')).toBe(1)
      expect(result.output).toContain('this folder is a copy of it')
      expect(result.output).toContain('node strut services:rename')
      expect(composeCalls(result.calls).filter((call) => call[0] === 'up')).toEqual([])
    }
  })

  it('the original folder is gone: asks moved or copied; without a terminal refuses until --adopt-moved', async () => {
    const copy = project(ENV, 'shop-v2', false)
    const gone = join(root, 'gone-original', 'shop')
    mkdirSync(gone, { recursive: true })
    record(copy, 'shop-1a2b3c', gone)
    rmSync(join(root, 'gone-original'), { recursive: true, force: true })
    const refused = await strut(copy, ['services:up'], objects)
    expect(refused.code).toBe(1)
    expect(refused.output).toContain(
      'If the project was moved here: node strut services:up --adopt-moved',
    )
    expect(composeCalls(refused.calls).filter((call) => call[0] === 'up')).toEqual([])
    const moved = await strut(copy, ['services:up', '--adopt-moved'], objects)
    expect(moved.code, moved.output).toBe(0)
    const saved = JSON.parse(
      readFileSync(join(copy, '.strutvane', 'local', 'docker-name.json'), 'utf8'),
    )
    // Taken over, not generated here: deletes from this folder still need the name typed.
    expect(saved).toEqual({
      name: 'shop-1a2b3c',
      folder: realpathSync.native(copy),
      generated: false,
    })
    for (const command of [
      ['services:destroy', '--yes'],
      ['services:down', '--volumes', '--force'],
    ]) {
      const result = await strut(copy, command, objects)
      expect(result.code, command.join(' ')).toBe(1)
      expect(result.output).toContain('taken over from a moved folder')
      expect(result.output).toContain('--yes and --force are not enough')
      expect(result.calls.some((call) => call.includes('rm') || call.includes('down'))).toBe(false)
    }
  })

  it('an original folder this computer cannot check is refused without asking, until --adopt-moved', async () => {
    // A drive or mount that is not connected looks like a missing folder; so does every folder
    // when strut.js runs inside a dev container or Codespaces.
    const unplugged =
      process.platform === 'win32'
        ? `${[...'QRSTUVWXYZ'].find((letter) => !existsSync(`${letter}:\\`)) ?? 'Q'}:\\apps\\shop`
        : '/Volumes/mp1219-unplugged/shop'
    const gone = join(root, 'gone-original-2', 'shop')
    const cases: [string, Record<string, string>][] = [
      [unplugged, {}],
      [gone, { REMOTE_CONTAINERS: 'true' }],
      [gone, { CODESPACES: 'true' }],
    ]
    for (const [old, extra] of cases) {
      const copy = project(ENV, 'shop-v2', false)
      rawRecord(copy, { name: 'shop-1a2b3c', folder: old, generated: true })
      const refused = await strut(copy, ['services:up'], { ...objects, ...extra })
      expect(refused.code, old).toBe(1)
      expect(refused.output).toContain('a folder this computer cannot check')
      expect(refused.output).toContain('node strut services:up --adopt-moved')
      expect(refused.output).toContain('node strut services:rename')
      expect(composeCalls(refused.calls).filter((call) => call[0] === 'up')).toEqual([])
      const moved = await strut(copy, ['services:up', '--adopt-moved'], { ...objects, ...extra })
      expect(moved.code, moved.output).toBe(0)
      expect(
        JSON.parse(readFileSync(join(copy, '.strutvane', 'local', 'docker-name.json'), 'utf8')),
      ).toEqual({ name: 'shop-1a2b3c', folder: realpathSync.native(copy), generated: false })
    }
  })

  it('destroy and down --volumes in a copy need the name typed (--yes and --force are not enough)', async () => {
    const original = project(ENV)
    const copy = project(ENV, 'shop-v2', false)
    record(copy, 'shop-1a2b3c', original)
    for (const command of [
      ['services:destroy', '--yes'],
      ['services:down', '--volumes', '--force'],
    ]) {
      const result = await strut(copy, command, objects)
      expect(result.code, command.join(' ')).toBe(1)
      expect(result.output).toContain('this may be a copy of that project')
      expect(result.calls.some((call) => call.includes('rm') || call.includes('down'))).toBe(false)
    }
  })

  it('a record git tracks is machine-local: says to remove it from git instead of asking moved or copied', async () => {
    const copy = project(ENV, 'shop-v2', false)
    rawRecord(copy, {
      name: 'shop-1a2b3c',
      folder: join(root, 'other-computer', 'shop'),
      generated: true,
    })
    const git = (gitArgs: string[]) =>
      spawnSync('git', gitArgs, { cwd: copy, encoding: 'utf8', windowsHide: true })
    expect(git(['init', '-q']).status).toBe(0)
    expect(git(['add', '-f', '.strutvane/local/docker-name.json']).status).toBe(0)
    for (const command of [['services:up'], ['services:up', '--adopt-moved']]) {
      const result = await strut(copy, command, objects)
      expect(result.code, command.join(' ')).toBe(1)
      expect(result.output).toContain('git tracks that file')
      expect(result.output).toContain('The file is machine-local')
      expect(result.output).toContain('git rm --cached .strutvane/local/docker-name.json')
      expect(result.output).not.toContain('which no longer exists')
      expect(composeCalls(result.calls).filter((call) => call[0] === 'up')).toEqual([])
    }
  })

  it.skipIf(process.platform !== 'win32')(
    'a record with a path of another system is machine-local too',
    async () => {
      const copy = project(ENV, 'shop-v2', false)
      // WSL's form of C:\apps\shop: absolute for Node on Windows, but not a path Windows opens.
      rawRecord(copy, { name: 'shop-1a2b3c', folder: '/mnt/c/apps/shop', generated: true })
      const result = await strut(copy, ['services:up', '--adopt-moved'], objects)
      expect(result.code).toBe(1)
      expect(result.output).toContain('a path of another system')
      expect(result.output).toContain('The file is machine-local')
      expect(result.output).not.toContain('git rm --cached')
      expect(composeCalls(result.calls).filter((call) => call[0] === 'up')).toEqual([])
    },
  )

  it('a record whose folder is not a full path counts as missing: rewritten for this folder, not generated', async () => {
    const folder = project(ENV, 'shop', false)
    rawRecord(folder, { name: 'shop-1a2b3c', folder: join('apps', 'shop'), generated: true })
    const destroy = await strut(folder, ['services:destroy', '--yes'], objects)
    expect(destroy.code).toBe(1)
    expect(destroy.output).toContain('--yes and --force are not enough')
    const result = await strut(folder, ['services:up'], objects)
    expect(result.code, result.output).toBe(0)
    expect(
      JSON.parse(readFileSync(join(folder, '.strutvane', 'local', 'docker-name.json'), 'utf8')),
    ).toEqual({ name: 'shop-1a2b3c', folder: realpathSync.native(folder), generated: false })
  })

  it('a project without a record (older installer) is recorded at its first start', async () => {
    const folder = project(ENV, 'shop', false)
    const result = await strut(folder, ['services:up'])
    expect(result.code, result.output).toBe(0)
    const saved = JSON.parse(
      readFileSync(join(folder, '.strutvane', 'local', 'docker-name.json'), 'utf8'),
    )
    expect(saved).toEqual({
      name: 'shop-1a2b3c',
      folder: realpathSync.native(folder),
      generated: false,
    })
  })

  it('a name shaped like a generated one proves nothing: without the record, deletes need the name typed', async () => {
    const folder = project('COMPOSE_PROJECT_NAME=cafe-facade\nDB_CONNECTION=mysql\n', 'shop', false)
    const result = await strut(folder, ['services:destroy', '--yes'], {
      FAKE_CONTAINERS: containers([{ service: 'app' }]),
    })
    expect(result.code).toBe(1)
    expect(result.output).toContain('--yes and --force are not enough')
  })
})
