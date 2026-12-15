/**
 * A fake `docker` for the strut.js tests (a .cjs file run by node, see STRUT_CONTAINER_CLI in
 * strut.js). It records every call in FAKE_LOG (one JSON array per line) and answers the calls
 * strut.js makes from environment variables, so a test describes the Docker state it needs:
 *
 * - `docker ps -a --filter label=...`: FAKE_CONTAINERS (tab-separated lines: name, service,
 *   state, project folder, ports). Default: app, db and mailpit running in THIS folder's
 *   `docker/` (the fake runs in the project folder), publishing nothing.
 * - `docker compose ... config --format json`: FAKE_CONFIG (JSON), or built from FAKE_PORTS
 *   (`{ "db": "FORWARD_DB_PORT:3306" }`: service, the .env key it publishes, its default), read
 *   from the project's .env at call time like Compose does. Default: app, db, mailpit, no ports.
 * - after a successful `up`, `docker ps` answers every configured service running and publishing
 *   its ports (as a real engine would), unless FAKE_UP_UNBOUND names a service that stays
 *   running without its port (a container that lost its binding).
 * - `docker compose ... up ...`: answers from FAKE_UP (a JSON array of `{ code, output }`, one per
 *   call, the last one repeats; `{KEY}` in the output is the .env value now). Default: exit 0.
 * - `docker inspect`, `volume ls`, `network ls`: FAKE_MOUNTS, FAKE_VOLUMES, FAKE_NETWORKS (one
 *   name per line). After any `rm` / `volume rm` / `network rm` they answer empty, unless
 *   FAKE_STICKY=1 (Docker refused to remove them).
 * - `docker volume inspect <names>`: a JSON array of the given volumes that exist: the names in
 *   FAKE_VOLUMES_ALL (unlabelled, one per line) and the keys of FAKE_VOLUME_LABELS (a JSON object
 *   name → Compose project label).
 * - FAKE_HINTS_LOG: each call appends the DOCKER_CLI_HINTS it was given.
 * - FAKE_FAIL_PS=1: `docker ps` fails like a stopped Docker Desktop.
 *
 * State between calls (which `up` answer comes next, whether something was removed) lives in
 * FAKE_STATE, a JSON file.
 */
export const FAKE_DOCKER = `
const { appendFileSync, existsSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const args = process.argv.slice(2)
appendFileSync(process.env.FAKE_LOG, JSON.stringify(args) + '\\n')
if (process.env.FAKE_HINTS_LOG) appendFileSync(process.env.FAKE_HINTS_LOG, String(process.env.DOCKER_CLI_HINTS) + '\\n')
const stateFile = process.env.FAKE_STATE
const state = stateFile && existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : { up: 0, removed: false }
const save = () => { if (stateFile) writeFileSync(stateFile, JSON.stringify(state)) }
const rest = args[0] === 'compose' ? args.slice(7) : args
const out = (text) => process.stdout.write(text)
const env = () => {
  const file = join(process.cwd(), '.env')
  const values = {}
  if (!existsSync(file)) return values
  for (const line of readFileSync(file, 'utf8').split(/\\r?\\n/)) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line)
    if (match) values[match[1]] = match[2]
  }
  return values
}
const configured = () => {
  if (process.env.FAKE_CONFIG) return JSON.parse(process.env.FAKE_CONFIG)
  if (!process.env.FAKE_PORTS) return { services: { app: {}, db: {}, mailpit: {} } }
  const values = env()
  const services = {}
  for (const [service, spec] of Object.entries(JSON.parse(process.env.FAKE_PORTS))) {
    const [key, fallback] = spec.split(':')
    const port = values[key] || fallback
    services[service] = port ? { ports: [{ host_ip: '127.0.0.1', target: 1, published: String(port) }] } : {}
  }
  return { services }
}
if (args[0] === 'ps') {
  if (process.env.FAKE_FAIL_PS === '1') { process.stderr.write('Cannot connect to the Docker daemon'); process.exit(1) }
  const folder = join(process.cwd(), 'docker')
  const fallback = ['app', 'db', 'mailpit'].map((s) => 'p-' + s + '-1\\t' + s + '\\trunning\\t' + folder + '\\t').join('\\n') + '\\n'
  let listing = (process.env.FAKE_CONTAINERS ?? fallback).split('{folder}').join(folder)
  if (state.upOk) {
    const unbound = (process.env.FAKE_UP_UNBOUND ?? '').split(',')
    listing = Object.entries(configured().services)
      .map(([service, spec]) => {
        const ports = unbound.includes(service) ? '' : (spec.ports ?? []).map((p) => '127.0.0.1:' + p.published + '->' + p.target + '/tcp').join(', ')
        return 'p-' + service + '-1\\t' + service + '\\trunning\\t' + folder + '\\t' + ports
      })
      .join('\\n') + '\\n'
  }
  // Like Docker with --format "{{json .Field}}\t...": each field as JSON.
  listing = listing
    .split('\\n')
    .map((line) => (line === '' ? '' : line.split('\\t').map((field) => JSON.stringify(field)).join('\\t')))
    .join('\\n')
  if (process.env.FAKE_PS_RAW) listing = process.env.FAKE_PS_RAW
  out(state.removed && process.env.FAKE_STICKY !== '1' ? '' : listing)
} else if (rest[0] === 'exec' && process.env.FAKE_EXEC_CODE) {
  // The container is killed under the command (services:destroy in another terminal).
  state.removed = true
  save()
  process.exit(Number(process.env.FAKE_EXEC_CODE))
} else if (rest[0] === 'config') {
  out(JSON.stringify(configured()))
} else if (rest[0] === 'up') {
  const answers = JSON.parse(process.env.FAKE_UP ?? '[{"code":0,"output":""}]')
  const answer = answers[Math.min(state.up, answers.length - 1)]
  state.up += 1
  if (answer.code === 0) state.upOk = true
  save()
  const values = env()
  process.stderr.write(answer.output.replace(/\\{([A-Z0-9_]+)\\}/g, (all, key) => values[key] ?? all))
  process.exit(answer.code)
} else if (args[0] === 'inspect') {
  out(state.removed && process.env.FAKE_STICKY !== '1' ? '' : (process.env.FAKE_MOUNTS ?? ''))
} else if (args[0] === 'volume' && args[1] === 'ls') {
  out(state.removed && process.env.FAKE_STICKY !== '1' ? '' : (process.env.FAKE_VOLUMES ?? ''))
} else if (args[0] === 'volume' && args[1] === 'inspect') {
  // JSON like Docker: the given volumes that exist, with their Compose project label.
  const labels = JSON.parse(process.env.FAKE_VOLUME_LABELS ?? '{}')
  const all = new Set([...(process.env.FAKE_VOLUMES_ALL ?? '').split('\\n').filter(Boolean), ...Object.keys(labels)])
  const prefix = process.env.FAKE_VOLUMES_EXIST_PREFIX
  const found = state.removed && process.env.FAKE_STICKY !== '1' ? [] : args.slice(2).filter((name) => all.has(name) || (prefix !== undefined && name.startsWith(prefix)))
  out(JSON.stringify(found.map((name) => ({ Name: name, Labels: labels[name] ? { 'com.docker.compose.project': labels[name] } : null }))))
  if (found.length < args.length - 2) process.exitCode = 1
} else if (args[0] === 'run' && process.env.FAKE_FAIL_RUN === '1') {
  process.stderr.write('no space left on device')
  process.exit(1)
} else if (args[0] === 'context' && args[1] === 'inspect') {
  out((process.env.FAKE_DOCKER_ENDPOINT ?? 'unix:///var/run/docker.sock') + '\\n')
} else if (args[0] === 'network' && args[1] === 'ls') {
  out(state.removed && process.env.FAKE_STICKY !== '1' ? '' : (process.env.FAKE_NETWORKS ?? ''))
} else if (args[0] === 'rm' || args[1] === 'rm') {
  state.removed = true
  save()
  if (process.env.FAKE_STICKY === '1') { process.stderr.write('volume is in use'); process.exit(1) }
}
`
