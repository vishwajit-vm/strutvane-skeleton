# fix/multi-project-docker: several projects on one computer, Docker mode (2026-12-14)

## Third review, last items (2026-12-19, session 5; template/strut.js)
- [x] M1 (1293a82): `checkCopied` judges `record.folder` with `hostFolderState` (folderState's
  rules without the Docker-is-local part: native path shape, the drive/share/mount really there
  via rootMounted, insideContainer → unknown). `unknown` is refused without asking unless
  `--adopt-moved`; `present` is refused as before. The moved/copy question says a disconnected
  drive or share means "c". Adoption (m or `--adopt-moved`) writes `generated: false`, so
  destroy / `down --volumes` from this folder still need the name typed.
- [x] L1 (2f1413d): a record whose folder is not a path of this system, or that git tracks
  (`git ls-files --error-unmatch`), stops with "the file is machine-local" and
  `git rm --cached .strutvane/local/docker-name.json` (only when tracked), not the moved/copy text.
  A record whose folder still exists is refused as a copy first.
- [x] L2 (2f1413d): `nameRecord()` requires `isAbsolute(record.folder)`; otherwise the record
  counts as missing (rewritten at the first start with generated: false).
- [x] L3 (67c7689): stale-lock restore: `restoreEnvLock` drops the moved copy only on EEXIST;
  any other link error keeps it and retries (20 × 50 ms), then stops naming the copy. The test
  loads a preload (NODE_OPTIONS --import, `syncBuiltinESMExports`) that simulates the race and
  failing links; it fails on the old code (the other run's lock was deleted and .env written).
- Not tested automatically: the new sentence in the interactive m/c question (no TTY in tests).
- [x] Gate (head 67c7689, slot runner, once): `npm run ci` exit 0: 172 passed / 28 skipped
  (10 files, 1 skipped). Not re-proved with real Docker. PR #18 body updated. Not merged.
- Next: the coordinator's 3× gate; after merge, the installer re-vendors from skeleton `main`.

## Second review (2026-12-15, session 4; order N2, N1, N3, N4, N5, N6, N7, N8, N9)
- [x] N2: `services:down --volumes` runs `compose down` (no -v), then removes only projectObjects'
  volumes and prints the kept ones.
- [x] N1 + N5: `.strutvane/local/docker-name.json` `{ name, folder (real path), generated }`
  (installer writes it when it claims the name; `services:rename` writes generated: true; the
  first start of a project without one writes generated: false). Start in another folder than the
  record: original folder still there → copy → refused (services:rename / new name); gone → asks
  moved/copied in a terminal, else refused until `--adopt-moved` (then the record follows).
  `sharedNameReason` replaces the shape test: deletes need the typed name unless the name was
  generated for this very folder. Rename no longer prints `docker volume rm` for the old volumes.
- [x] N3: "gone" containers are never taken over without `--adopt-moved` or a "y" in a terminal
  (services:up / dev / start included); a POSIX mount root counts only when it is on another
  device than its parent; `/.dockerenv`, REMOTE_CONTAINERS or CODESPACES → every folder unknown.
  (A Linux test run inside a container sees /.dockerenv: the folder tests expect "unknown" there.)
- [x] N4: when docker/compose.yaml cannot be read, only `<project>_*` and anonymous mounted
  volumes are removed; other labelled volumes are kept ("maybe shared").
- [x] N6: the lock holds `<pid> <nonce>`; a stale one is renamed aside under a unique name and
  re-checked (a fresh one is put back); the lock is deleted only while it still holds our nonce.
- [x] N7: samePath resolves each side on its own; both real → exact; else no case on win32/darwin.
- [x] N9: rename refuses while any of its containers runs; refuses when a target volume exists
  (checked with `volume inspect` before anything changes); only volumes this run created are
  removed on failure, also when writing .env fails afterwards (exit handler); anonymous volumes
  are named as not copied.
- [x] Gate (head 675f42c, slot runner): `npm ci` + `npm run ci` exit 0: 167 passed / 28 skipped. Real-Docker proof of N1/N2/N3 green (hub acceptance file, "Second review"). PR body updated.

## Review fixes (2026-12-15, session 3; priority order 2, 3, 1, 4, 6, 5, 7, 8 + exit-137 line)
- [x] 2: `services:destroy` removes a volume only when it is this project's: labelled with this
  Docker name, or `<project>_<key>` for a declared key, or anonymous and mounted by its containers.
  Volumes the compose file marks external or names itself (`name:`), and volumes labelled with
  another project, are listed as kept. Labels come from `docker volume inspect` (JSON).
- [x] 3: a container folder is 'present' (the project folder or its docker folder exists: refused),
  'gone' (native path, drive/mount there, folder missing: a moved project) or 'unknown' (another
  OS's path form, drive/share/mount not connected, remote DOCKER_HOST or context: refused unless
  `--adopt-moved`). Only `services:up`/`dev`/`start` take back 'gone' containers; down, destroy and
  container commands refuse and point at `services:up`. Each old folder is listed.
- [x] 4: a name without its own code (`-<6 hex>`) is treated as shared: a note at services:up /
  dev; destroy and `services:down --volumes` need the name typed (--yes/--force ignored, refused
  without a terminal). New `services:rename [--yes]`: stops the containers, copies each named
  volume to `<new>_<key>` (labelled like Compose's, `cp -a` in the app image), then writes .env;
  old volumes kept (command printed); a failed copy removes the new volumes, .env unchanged.
- [x] 5 (skeleton half): COMPOSE_PROJECT_NAME must match `^[a-z0-9][a-z0-9-]*$` (stop with the
  fix; `services:rename` accepts any, to move away from one). The suggested name is random now
  (`newProjectName`), folderHash is gone; the refusal says the database stays with the other folder.
- [x] 6: setEnvValues: function replacer (no `$&`), exclusive `.env.lock` ('wx', 2 s wait, a lock
  older than 30 s is cleared) around read + rename, temp file always deleted (it holds secrets) and
  a message on a failed rename, a symlinked .env written through its target.
- [x] 7: samePath compares realpathSync.native of both sides when both exist, without case on
  win32 and darwin (a link/junction to this folder is this folder).
- [x] 8 (skeleton half): `docker ps` fields read as JSON (`[[json ...]]` per field, tab between);
  an unreadable listing stops before anything runs.
- [x] exit-137: `execIn` checks the container after a 137/143/signal and prints a "Stopped: the
  app container stopped or was removed" line with `node strut services:up`.
- [x] Gate (slot runner) at 0b22f3e: exit 0, 158 passed / 28 skipped.
- [x] Real-Docker re-proof (hub `_work/_acc1215mp/proof2.log`, `proof3.log`, `proof4.log`):
  - destroy kept a `name:`-shared and an external volume;
  - a moved folder: down and destroy refused, then `services:up` recreated the containers for the new folder;
  - the installer's findLeftovers read the real JSON (running + other folder);
  - `services:rename` copied the data, and Compose took the labelled volume as its own;
  - plain-name destroy `--yes` was refused;
  - the exit-137 line showed after `docker rm -f` and after `services:down`. The first run showed a race (the exec ends before Docker reports the container gone), so strut.js now looks again for up to 3 s.
- [x] Re-gate at 031e057 (slot runner): exit 0, 158 passed / 28 skipped.

create-strutvane issue #20. Branch off `origin/main` 9010c51. PR to `main`, not merged. Does not
touch `template/tests/**` (skeleton#16 owns that).

- **Done (strut.js, host side):**
  - every docker call gets `DOCKER_CLI_HINTS=false` (no "What's next … Gordon" adverts);
  - the Docker name must be this folder's own: `docker ps -a --filter label=com.docker.compose.project=<name>`
    and the `com.docker.compose.project.working_dir` label; containers of another folder under the
    same name stop every command before it runs, with a suggested `COMPOSE_PROJECT_NAME=<base>-<6 hex>`
    (sha256 of the absolute folder, lower-cased on Windows: the same rule as create-strutvane's
    `uniqueComposeName`);
  - `services:up`, `dev`, `start`: `ensureServices()` reads the published ports from
    `docker compose config --format json`, skips the ones a running container of this project already
    publishes, moves a taken one to the next free port (APP_PORT moves APP_URL too; FORWARD_<SERVICE>_PORT
    otherwise), saves it in `.env` (temp file + rename, other lines kept) and prints it; `compose up`
    runs only when something is not running or moved; a port taken during `up` is moved and retried
    (4 tries) and Docker's raw "port is already allocated" line is filtered from the output; a running
    container that lost its binding is recreated alone (`--no-deps --force-recreate <svc>`);
  - `services:destroy [--yes]`: lists the project's containers, every volume they mount, the volumes and
    networks with the exact project label; asks (type the Docker name) or `--yes`; removes with
    `rm -f -v`, `volume rm`, `network rm`; lists again and fails with the fix if anything is left;
  - unknown `services:*` → the list of real ones.
- **Done (strut.js, in the container):** a replacing `dev`/`start` writes `<mark>.replaced`, stops only the
  old server's tree (not its `node strut`), which then prints `Stopped: another "npm run dev" of this
  project took over …` and exits 0. Containers are never restarted by a second dev (no `compose up` when
  everything runs).
- **Tests:** `test/fake-docker.ts` (shared fake engine), `test/strut-multi-project.test.ts` (21), D-04 tests
  extended (takeover note, exit 0, own Ctrl+C keeps no note). Windows: `npm ci` + `npm run ci` exit 0,
  130 passed / 23 skipped. Linux (`node:24` container `mp1214-skeltest`, --rm): strut-docker + multi-project
  37 passed / 1 skipped (the Windows-only case test).
- **2026-12-15 (second session):** reviewed the WIP. Added: containers recorded for a folder that
  no longer exists are this project, moved (`services:up`/`dev` recreate them with
  `--force-recreate`, volumes kept; other commands say to run `services:up`); a folder that still
  has `docker/compose.yaml` is still refused. `services:destroy` keeps only anonymous (64-hex) or
  `<project>_`-prefixed mounted volumes (never another project's) and also removes the compose
  file's declared volumes that lost their labels (`docker volume inspect`, exact names; external
  ones never). Merged origin/main (skeleton#16, a517b6a).
- **Tests:** Windows `npm ci` + `npm run ci` exit 0: 143 passed / 27 skipped. Linux (`node:24`,
  `mp1215-skeltest`, --rm): strut-docker + multi-project 39 passed / 1 skipped.
- **Next:** real-Docker proof (three projects; hub `_acceptance/ACCEPTANCE-2026-12-15-multi-project.md`);
  re-vendored into create-strutvane `fix/multi-project-docker`.
- **How to verify:** `npm ci; npm run ci`; Linux: `docker run --rm -v <worktree>:/src:ro node:24 sh -c
  'cp the tree without node_modules to /w; npm ci; npx vitest run test/strut-docker.test.ts
  test/strut-multi-project.test.ts'`.

# fix/docker-acceptance-1213: strut.js in Docker mode (2026-12-14)

From the Docker-mode acceptance run (hub `packages/_work/_acceptance/ACCEPTANCE-2026-12-13-docker.md`).
Branch off `origin/main` 96006e8. PR to `main`, not merged.

- **D-01 `--password-env`:** on the host, a forwarded framework command's `--<word>-env NAME` /
  `--<word>-env=NAME` flags add `-e NAME` to `docker compose exec` (the name only: docker reads the
  value from this computer's environment, so it is on no command line). Never the whole
  environment; scanning stops at `--`; pass-throughs (`npm|npx|node|shell`) are not scanned; the
  framework's own `--env <name>` (a .env file) does not match. A value that is not a variable name
  stops with a message that never prints it (it may be the password typed by mistake); names the
  container needs (PATH, HOME, NODE_OPTIONS, LD_*, STRUTVANE_*, ...) are refused.
- **D-04 left-over dev server:** inside the container (`STRUTVANE_IN_CONTAINER=1`, Linux /proc),
  `dev` and `start` leave an empty mark `<pid>-<start time>` in the container's `/tmp/strutvane-servers/`;
  the next `dev`/`start` stops a still-running one (its process tree and, if it leads one, its group:
  SIGTERM, SIGKILL after 10 s) and says so. The start time proves the pid was not reused. Host
  side unchanged: works the same from Windows, macOS and Linux because it all runs in the container.
- **D-05:** `test` = `node strut npm exec --no -- vitest run`, `typecheck` = `node strut npm exec --no
  -- tsc --noEmit` (`template/package.json` and the `skeleton.json` rule). Docker mode runs them in
  the container; `--no` means npm never downloads a missing tool.
- **D-09:** `DB_SHELL.pgsql` logs in as the database owner from .env (`STRUT_DB_OWNER` /
  `STRUT_DB_OWNER_PASSWORD` = `DB_MIGRATION_USERNAME/PASSWORD`) on `STRUT_DB_NAME` (`DB_DATABASE`),
  falling back to `POSTGRES_USER`/`PGDATABASE` (create-strutvane PR #18) and then `postgres`.
  Password through `PGPASSWORD` inside the container, never an argument.
- **D-15:** template README: ports come from `.env` (`APP_URL`/`APP_PORT`; with Docker
  `FORWARD_MAILPIT_PORT`, `FORWARD_DB_PORT`), plus a Docker paragraph (`docker is true` block).
- **Tests:** `test/strut-docker.test.ts` (16; fake docker like create-strutvane's
  `strut-forwarding.test.ts`). The D-04 tests (4) need Linux, the D-09 script test needs `sh`, so
  Windows skips 5.
- **Verified (2026-12-14):** `npm ci` + `npm run ci` 3x on Windows: 109 passed, 22 skipped (17
  integration without tarballs + 5 POSIX-only). `test/strut-docker.test.ts` in a throwaway
  `node:24` container: 16/16. By hand with real Docker on Windows: D-01 through a real
  `docker compose exec` (a fake framework saw the variable; bad name refused); D-04 with
  `docker exec` and the host client killed: the server kept running (reproduced), the next `dev`
  stopped it and took the port. Host-mode `npm test` / `npm run typecheck` through `node strut`.
- **Not verified:** a real generated app (real framework `dev`, Vite) in Docker; macOS/Linux hosts;
  `db:shell` against a real PostgreSQL container.
- **After merge:** re-vendor into create-strutvane (`npm run vendor:skeleton -- --ref <main sha>`);
  its `test/env-and-templates.test.ts` expects `test: 'vitest run'` and must follow.

# feat/core-0.5: the skeleton on the 0.5 core train (2026-12-13)

Branch off `origin/main` eae5e15, with `feat/framework-0.5-env` (0d57121, 3ebc7c3: the 0.5.0
query-cancel keys) merged in. PR to `main`, not merged.

- **Ranges:** `skeleton.json` (`framework` and the five package.json rules) and
  `template/package.json`: framework, auth, ui, design-crisp and design-vivid all `^0.5.0` (all five
  0.5.0 on npm, checked 2026-12-13; framework 0.5.1 went live the same day and `^0.5.0` takes it).
  `test/manifest.test.ts` already keeps the train on one line. The repo's own lockfile has no
  `@strutvane/*` entry (dev tools only), so nothing to refresh there.
- **`.env.example`, framework 0.5.1+:** `DB_CLIENT_CHECK_INTERVAL_MS=1000` (PostgreSQL 14+;
  0 behind PgBouncer) and `DB_RELEASE_CEILING_MS=0` (no ceiling), at the framework's defaults, each
  with a comment that says "Framework 0.5.1+" (0.5.0 ignores them); both suffixes in the commented
  `DB_REPORTS_*` example. Source: framework `src/database/config.ts` and CHANGELOG 0.5.1 (worktree
  fw-051, c8f8a42), in `test/framework-env-keys.ts` `CONNECTION_0_5_1_SUFFIXES` / `_DEFAULTS`; new
  test in `test/env.test.ts`. No other new env key in the 0.5.1 changelog.
- **CSRF (framework 0.5):** the UI is served on the app's own origin, so the new `Origin` check on
  cookie writes needs nothing. `bootstrap/app.ts` now shows the `validateCsrfTokens({ origins })`
  form (works from 0.5.0; `config/session.ts` `csrf.origins` only from 0.5.1) with the
  `trustedOrigins` note for auth, and its `except` example says `api/webhooks/*` (patterns match the
  full path; the old `webhooks/*` matched nothing under `/api`).
- **`install:<name>`:** template README "Adding a package" and the `bootstrap/providers.ts` header
  no longer say "from framework 0.5" (the app requires 0.5).
- **Generated types:** `template/.strutvane/types/models.d.ts` regenerated by framework 0.5.0's
  `migrate` (`STRUT_UPDATE_GENERATED=1`): `Tables` now carries each column's `kinds` (aggregates).
  No other `.strutvane/` file changed.
- **README:** status (0.5 core train, vendored by the installer), framework row, and the quality
  gate section shows the integration run against the published packs.
- **Verified:** `npm ci` + `npm run ci` 3× green (98 passed, 17 skipped = the integration suite
  without tarballs). Integration suite with `npm pack @strutvane/framework@0.5.0` +
  `@strutvane/auth@0.5.0`: 17/17 (after the regenerate; again 17/17 from clean).
- **Next:** merge after review; then re-vendor into create-strutvane from skeleton `main`
  (`npm run vendor:skeleton -- --ref <main sha>`), which `feat/core-0.5` there does from this
  branch's head.

# feat/framework-0.5-env: the template's .env for framework 0.5.0 (2026-12-13)

Framework 0.5.0 (`release/0.5.0`, worktree fw-050, 2de2c77; NOT on npm yet) adds query
cancellation keys (RFC-0014 §4), read per connection in `src/database/config.ts`.

- `template/.env.example`: `DB_STATEMENT_TIMEOUT_MS=5000` (0 to 86400000; 0 = none),
  `DB_QUERY_CANCEL=false` (with the PgBouncer transaction pooling / MySQL proxy warning) and
  `DB_MAX_CANCELS=2` (0 to 64), all at the framework's defaults, outside the database `@strut:if`
  blocks (SQLite ignores them). The commented `DB_REPORTS_*` example lists the three suffixes too.
- `test/framework-env-keys.ts`: `QUERY_CANCEL_SUFFIXES` (in `DEFAULT_CONNECTION_KEYS` as `DB_*`
  and in `CONNECTION_SUFFIXES`) and `QUERY_CANCEL_DEFAULTS`, sourced and dated.
  `test/env.test.ts`: new test (defaults, proxy warning, ranges). On the old `.env.example` 3 env
  tests fail (every key listed, every `DB_<NAME>_*` suffix, the new one).
- Add-ons: template `README.md` has "Adding a package" (`node strut add <name>` in every version;
  `node strut install:<name>` from framework 0.5 for a package already in package.json);
  `bootstrap/providers.ts` header says the same. Other comments keep `node strut add <name>`.
- The framework range is still `^0.4.0` on purpose (0.5.0 is not published). Until the bump, a 0.4
  app ignores the three keys.
- **After framework 0.5.0 is on npm:** bump the template's framework dependency (`skeleton.json`
  and `template/package.json`, with auth/ui/designs on the same line), run the integration suite
  with `STRUT_FRAMEWORK_TARBALL` = `npm pack @strutvane/framework@0.5.0`, then re-vendor into
  create-strutvane (`npm run vendor:skeleton`; the installer has no key list of its own, it ships
  the vendored `.env.example`).

## 2026-12-13 ~11:15 IST: the bump is blocked by the rest of the core train (checked with npm)

- Framework 0.5.0 is on npm (`latest`, gitHead f2c0479, published 2026-12-13 05:25 UTC). The
  branch already contains `origin/main` (eae5e15), so there was nothing to merge.
- **Nothing else of the core train has a 0.5 release.** `npm view` on 2026-12-13: auth `latest`
  0.4.1 (peer `@strutvane/framework ^0.4.0`, `strutvane.compat ^0.4.0`), ui 0.4.0 (peer
  `^0.4.0`), design-crisp / design-vivid 0.4.0 (peer `@strutvane/ui ^0.4.0`). No auth 0.5 branch
  on origin either.
- So bumping only the framework breaks every app with sign-in or a UI, the default answers
  included: `npm install` of `{framework ^0.5.0, auth ^0.4.0, ui ^0.4.0}` fails with `ERESOLVE`
  (peer `@strutvane/framework@"^0.4.0"` from `@strutvane/auth@0.4.1`; reproduced 2026-12-13), and
  `test/manifest.test.ts` ("every core-train package on the framework line") rightly fails. The
  range was NOT bumped and no PR was opened.
- **Unblock:** auth, ui, design-crisp and design-vivid release versions whose peer range and
  `strutvane.compat` accept framework 0.5 (the core train releases together). Then bump all five
  to that line here, run the integration suite with `STRUT_FRAMEWORK_TARBALL` = `npm pack
  @strutvane/framework@0.5.0` and `STRUT_AUTH_TARBALL` = `npm pack` of that auth, gate 3×, PR.
- **Framework 0.5.1 follow-up (not published yet; don't add before it is):** it adds
  `DB_CLIENT_CHECK_INTERVAL_MS` and `DB_RELEASE_CEILING_MS`. Add both to `template/.env.example`
  (at the framework's defaults, sourced in `test/framework-env-keys.ts`, also as `DB_<NAME>_*`
  suffixes in the commented example) once 0.5.1 is on npm, then re-vendor into create-strutvane.

# feat/framework-0.4: the skeleton on the 0.4 core train (2026-12-06)

- `skeleton.json` (`framework` and the package.json rules) and `template/package.json`: framework,
  auth, ui, design-crisp and design-vivid all `^0.4.0`. The designs said `^0.2.0-next.0` before,
  which no 0.3 release satisfied; new test in `test/manifest.test.ts` keeps every core-train
  package on the framework line (it fails on origin/main's skeleton.json). README says 0.4.
- Gate with `STRUT_FRAMEWORK_TARBALL` = local `npm pack` of framework 0.4.0 (main 44a8ed5, content
  e9129fa) and `STRUT_AUTH_TARBALL` = `npm pack` of auth `feat/framework-0.4`,
  `STRUTVANE_TEST_DOCKER=off`: the integration suites ran (migrate, seed, the apps' own tests,
  boot) and `template/.strutvane/` matched what 0.4's `migrate` writes, so nothing else changed.
- Merge after framework 0.4.0, ui, the designs and auth are on npm; then re-vendor into
  create-strutvane (`npm run vendor:skeleton`).

# fix/0.3.x-acceptance: what a new 0.3 app shows, its .env, its own tests (2026-12-06)

From the 0.3 acceptance run (hub `packages/_work/_acceptance/ACCEPTANCE-2026-12-05-0.3.md`).

- **G-02 / F-17 `/`:** with a UI, `routes/web.ts` has no `/` route and the welcome controller is
  not rendered, so `/` is the UI (the sign-in screen, then the admin's home page; @strutvane/ui
  0.3.1 sends `/login` there after sign-in). API-only apps keep a welcome page with links
  (`/api/health`, `/up`, next commands). `routes/web.ts` is now a `template` file.
- **G-07 `.env.example`:** the stale "arrive with Strutvane 0.3" text is gone; every `MAIL_*` key
  the framework 0.3.1 reads (`MAIL_MAILER=log`), `QUEUE_CONNECTION=sync`, the `SERVER_*` limits
  commented with their defaults; the `CACHE_STORE` comment names `database` (`cache:table`), and
  `config/cache.ts` configures a `database` store. Key lists sourced in `test/framework-env-keys.ts`.
- **F-25 `npm test`:** `tests/support/test-database.ts` migrates `DB_TEST_DATABASE` (pending
  migrations only; refuses an empty test database, one equal to `DB_DATABASE`, or a `DB_URL` /
  `DB_MIGRATION_URL`) before `tests/feature/health.test.ts` boots the app. The framework CLI
  ignores `APP_ENV=testing` for the database (the `.env` value wins), so a spawned
  `APP_ENV=testing node strut migrate` would hit the dev database: never do that (framework issue).
- **#142:** `config/auth.ts` writes `passwords: { rejectCommon: true }`.
- **F-23:** no skeleton file fails typecheck; the failures are the framework's factories and the
  `queue:table` migration (G-06). The UI variant's `defineRoutes([])` type-checks on 0.3.1.
- Tests: render, env, auth-config (6 new; all 6 fail on efc35f3's template); integration (auth app
  with `testing: 'vitest'` runs its own `npm test`; `auth:user:create --role admin --verified`).
- Integration 2026-12-06 with framework 0.3.1 (npm pack) and auth fix/0.3.x-acceptance (npm pack):
  17/17.
- After merge: re-vendor into create-strutvane (`npm run vendor:skeleton`).

# fix/vapt-config-auth: config files really loaded, auth mail bound, teams seed (2026-12-05)

On top of `fix/api-prefix-laravel` (PR #6). Found on a fresh generated app (2026-12-02).

- **`config/index.ts` registers every config file** (now a `template` file): `auth` (with
  sign-in), `tenancy` and `ui` (with a UI) are wrapped in `defineConfig(() => settings)`. Before,
  only the defineConfig files were listed, so `config/auth.ts` never reached `app.settings.auth`:
  the features, role map and limits chosen at install time were off at runtime. Auth 0.3.0 stops
  the boot (`auth_config_not_loaded`) when the file exists but is not registered.
- **Auth mail is bound**: `app/mail/auth-mailer.ts` + `app/providers/auth-mail.provider.ts` (with
  sign-in), listed before `auth` in `bootstrap/providers.ts`. Real transport: sends. No transport
  in local/testing: `storage/logs/mail.log`. No transport elsewhere: a setup error per mail (no
  link written anywhere) and one warning at boot. Uses the framework 0.3 `MailManagerToken`.
- **`users` is `{ global: true }`** (identity is not team data), so `--teams` apps can seed and
  query users; with teams off nothing changes. `.strutvane/*` regenerated.
- Ranges `^0.3.0` for framework, auth and ui (`skeleton.json`, `template/package.json`); repo
  version 0.3.0 (private, no changesets). Root `allowScripts` denies `fsevents`: macOS CI failed at
  `npm ci` with ESTRICTALLOWSCRIPTS (on `main` too).
- **Design packages**: published design-crisp/vivid 0.2.0-next.1 peer-depend on
  `@strutvane/ui ^0.2.0-next.1`; they need a release for ui 0.3 before apps with a UI install.
- Tests: `test/render.test.ts` (index registers every config file; mail files only with sign-in;
  users global), `test/auth-mailer.test.ts` (the three mailer paths, every mail kind),
  `test/integration.test.ts` (2FA and verification routes 401 not 404; unverified sign-in 403 and
  the mail in `storage/logs/mail.log`; a teams app migrates, seeds twice, serves
  `/api/auth/tenants`). On the old template 4 render tests failed and the mailer suite could not
  load.
- Results (2026-12-05, Windows, Node 24): `npm ci`, then `npm run ci` 3x: green, 90 passed, 16
  skipped (integration needs tarballs). Integration with the PUBLISHED framework 0.3.0 and an
  `npm pack` of auth `fix/vapt-config-auth` (0.3.0): 16 of 16 passed (run 1 regenerated
  `.strutvane/schema.json`, `"global": true` on users; run 2 without regeneration).
- Next: merge after auth 0.3.0 is on npm (re-run the integration with the published auth);
  then the installer re-vendors from the merged `main` commit.

# fix/api-prefix-laravel: the API under /api, like Laravel (2026-12-02)

Decision of the lead (2026-12-02): generated apps serve their API under `/api`, exactly like
Laravel, never `/api/v1`. This undoes the 2026-11-30 `/api/v1` change made for the demo.

- `template/bootstrap/app.ts`: `apiPrefix: '/api'` (stated explicitly so the installer's
  `skeletonApiPrefix()` keeps reading it; it is also the framework's default), comment says how to
  version it (`/api/v2` example) in three places together.
- `routes/api.ts`, `health.controller.ts`, `welcome.controller.ts` (link `/api/health`),
  `bootstrap/providers.ts`, `resources/ui/main.tsx` (`VITE_API_URL ?? '/api'`), template README,
  `tests/feature/health.test.ts` (`/api/health`, `/api/does-not-exist`).
- `test/render.test.ts`: `apiPrefix: '/api'` for three answer sets, and NO rendered file names
  `/api/v1`. `test/integration.test.ts`: `/api/health`, sign-in at `/api/auth/*`, and
  `/api/v1/auth/me` is not the auth API.
- Needs `@strutvane/auth` with the `apiBase()` fix (auth PR `fix/api-prefix-laravel`): published
  auth 0.2.0-next.3..next.5 puts auth at `/api/v1/auth` when the app has no `config/api.ts` (the
  bare skeleton). Generated apps are safe either way: the installer writes `config/api.ts` with
  `version: ''`.
- Gate: `npm ci` + `npm run ci` green, 82 passed, 12 skipped (integration needs tarballs).
- Next: merge the PR; then the installer re-vendors from the MERGED `main` commit.

# release/0.2: everything integrated for the 0.2 train (2026-11-30)

Branch `release/0.2`, cut from `fix/tenant-role-scopes` da1b1d3 (which contains `v2/skeleton`).
`main` is still only the placeholder (README + LICENSE); this branch replaces it.

## Merged (no-ff; the merge commits are local, not pushed)
- 020f64d `origin/chore/copyright-holder` ed49bb3: copyright line + `TRADEMARKS.md` (#136). Clean.
- 610373d `origin/fix/demo` ef0ebff: demo blockers. SKEL-1 re-runnable `UserSeeder`
  (fixed emails `user1..5@example.test`, existing ones skipped); SKEL-3 `template/.gitattributes`
  (`* text=auto eol=lf`); AUTH-2 `bootstrap/providers.ts` registers `@strutvane/auth/provider`
  when sign-in is on; the API under `/api/v1` (`apiPrefix` in `bootstrap/app.ts`, health test,
  UI `VITE_API_URL` default `/api/v1`, `tenancy={false}` without teams); integration suite with
  a sign-in run (`STRUT_AUTH_TARBALL`). Conflict only in `test/render.test.ts`: kept fix/demo's
  four new tests and da1b1d3's SQLite test (SQLite now lists the server keys).
- 6a9678a `origin/feat/env-keys` c7884a9: the EARLIER #132 attempt; da1b1d3 redid it from the
  final framework `v2/env-connections`, so da1b1d3 wins where they overlap. Taken from da1b1d3:
  `template/.env.example`, `config/database.ts` (`connections: {}` + a commented `DB_REPORTS_*`
  example), `config/filesystems.ts`, `README.md`, `NEXT.md`. Dropped from feat/env-keys:
  `QUEUE_*`, `MAIL_*`, `BROADCAST_*`, `AWS_*` and the declared `mysql`/`pgsql`/`sqlite` extra
  connections (`DB_MYSQL_*` ...): framework 0.2.0-next.3 reads none of those service keys
  (checked in its source), and an auto-merge had produced a duplicate `connections` key.
  Kept from feat/env-keys: the template README paragraph on extra connections (rewritten for the
  `reports` example), INSTALLER.md §3 "listed keys are set in place, never appended twice" (and
  the PostgreSQL owner keys are now filled in place, not appended), and tests: "no key nothing
  reads" for SQLite too, "every block of keys starts with a comment", `ACCESS_KEY` in the secret
  pattern, SQLite never only comments `DB_HOST`. NOTE: the merge commit 6a9678a has a broken
  `test/env.test.ts` (a literal newline inside `split('\n')`); the fix is in the working tree.

## Changed on top (uncommitted, for the coordinator to commit)
- `template/.npmrc` (what every app gets): `min-release-age-exclude[]=strutvane`,
  `min-release-age-exclude[]=create-strutvane` (`@strutvane/*` doesn't match our unscoped
  packages, so npm held new versions back a day) and `prefer-online=true` (re-check the registry
  on every install). Mirrors strutvane-tooling 7ea65ab (PR #4, issue tooling#3). The repo's own
  root `.npmrc` is synced from tooling and was not touched.
- `test/render.test.ts`: every rendering's `.npmrc` keeps the guards and exempts exactly these
  three names.
- `template/.strutvane/resources.json`: regenerated against framework 0.2.0-next.3 (see below).
- No changeset: this repo is private, unpublished and has no Changesets setup.

## Verified (this agent, 2026-11-30; coordinator re-run pending)
- Gate: `npm ci`, then `npm run ci` (biome, tsc, vitest) 3x in a row on the final files: green
  each time, 82 passed, 12 skipped (the integration suite: no `STRUT_FRAMEWORK_TARBALL`, and
  `../framework` is 0.2.0-next.2, as in CI).
- Integration against framework 0.2.0-next.3 (`npm pack` of framework `main` d8aea3e's built
  `dist/`, `STRUT_FRAMEWORK_TARBALL=...`): 9 passed, 3 skipped (sign-in run: no auth tarball).
  This includes the compat check (the old "KNOWN BUG compat ^0.1" now passes), key:generate,
  strict tsc, migrate, db:seed twice (SKEL-1), migrate:status, the app's own tests, and boot +
  `/up`, `/api/v1/health`, `/`.
  - `template/.strutvane/resources.json` was regenerated with `STRUT_UPDATE_GENERATED=1`:
    0.2.0-next.3 treats `users` as an internal identity table (`INTERNAL_TABLES`), so it is no
    longer an auto resource: `"resources": []`, `"internal": ["users"]`. Before that, the drift
    check failed. This is the framework's security decision, not a skeleton choice.
- Sign-in run (`STRUT_AUTH_TARBALL` = `npm pack @strutvane/auth@0.2.0-next.2` from npm, the
  live `latest`): 2 of 3 FAIL, both cross-repo, not fixable here:
  1. `node strut install:auth` → `Unknown command "install:auth"`: framework `main` has no
     `install:<name>` commands, only `node strut add <package>`.
  2. Boot fails: `app/policies/user.policy.ts must default-export definePolicy(...)`. Published
     auth (and auth `main`) accept only `definePolicy` files in `app/policies/`; class policies
     are accepted only on the unmerged auth branch `fix/demo` (b732d6d, 2026-11-20).
  So the skeleton's sign-in story needs auth `fix/demo` released and a decision on
  `install:auth` vs `add auth` (the skeleton's docs and comments say `install:*`). The default
  gate skips this run, so it does not block the gate, but the Recommended app (sign-in is on,
  `template/package.json` depends on `@strutvane/auth`) will not boot on auth 0.2.0-next.2:
  fix/demo's AUTH-2 now registers auth's provider, which then loads the class `UserPolicy`.
  Before that merge the provider was never registered, so the clash was hidden.

## Next
- The coordinator: review, commit the working tree on `release/0.2`, push, open the PR
  `release/0.2` → `main` and merge it once CI is green. Then delete the merged side branches
  (`v2/skeleton`, `fix/tenant-role-scopes`, `fix/demo`, `feat/env-keys`, `chore/copyright-holder`).
- Then move create-strutvane's vendored pin (`npm run vendor:skeleton -- --ref <commit>`).
- In CI the integration suite still skips: it needs `STRUT_FRAMEWORK_TARBALL`, and
  @strutvane/framework 0.2.0-next.3 is on framework `main` (d8aea3e) but not on npm yet
  (npm `latest` is 0.2.0-next.2).
- Still open from below: `install:*` commands named in docs don't exist (`add <package>` does);
  the stale "KNOWN BUG compat" notes.

---

# fix/tenant-role-scopes: every `.env` key, decision #132 (2026-11-27; committed as da1b1d3 on 2026-11-30)

Framework side: branch `v2/env-connections` (worktree `strutvane-work/fw-env`, uncommitted),
NEXT.md "Keys the skeleton .env.example and installer env.ts must list". Uncommitted like the
storage fix below (the office git identity was active; no commits today).

## Done
- `template/.env.example`: every key is SET in every rendering (no more commented server keys for
  SQLite), grouped with a comment each, secrets empty:
  - Application + `TRUST_PROXY=0` (the framework refuses an EMPTY `TRUST_PROXY` at boot);
  - the default connection: all 18 `DB_*` keys the framework reads, incl. `DB_MIGRATION_URL/
    USERNAME/PASSWORD` (owner role for migrate/migrate:*/db:seed, with the `ALTER DEFAULT
    PRIVILEGES` lines), `DB_MIGRATION_REPLAY_TIMEOUT=10s`, `DB_UNSAFE_NO_TLS` and
    `DB_UNSAFE_PRIVILEGED_ROLE` (empty, explained as production opt-outs), the TLS rules;
  - a commented extra connection `DB_REPORTS_*` with all 16 per-connection keys;
  - Redis (all 13 `@strutvane/redis` keys, `REDIS_HOST=127.0.0.1`, `REDIS_PORT=6379`, empty
    two-part `REDIS_PREFIX` per #135, "do nothing until @strutvane/redis is installed");
  - mail/queue/broadcast/S3: a comment only. The framework reads none of these keys (Mail/Queue
    facades arrive in 0.3; S3 disks come from @strutvane/files), so no keys were invented.
- `template/config/database.ts`: `connections: {}` with a documented example, and comments on
  what is read from `.env` only (secrets, owner role, timeouts, opt-outs) and "checked on first
  use, never at boot".
- `template/config/app.ts`: `trustProxy: env.integer('TRUST_PROXY', 0)` (the framework reads
  `app.trustProxy`; the key did nothing before).
- `test/framework-env-keys.ts` (new): the framework's and Redis' keys, copied with their source
  and date. `test/env.test.ts`: every key set in every one of the 648 renderings; process keys and
  `STRUT_ENV_KEY` never listed; the `DB_REPORTS_*` example complete and commented; TRUST_PROXY a
  number; opt-outs and owner role empty; timeouts 10s; Redis values and the prefix rule; secrets
  (incl. every `*_URL` except `APP_URL`) empty. `test/render.test.ts` updated (SQLite now lists
  the server keys). INSTALLER.md §3 and README updated.

## Verified (this agent; coordinator re-run pending)
- Integration suite against the framework packed from fw-env (dist built 11:46, newer than its
  src): 6/8 passed, incl. strict type-check of the new configs, migrate, db:seed, migrate:status,
  the app's tests and boot + `/up`. The 2 failures are the same as before (KNOWN BUG reminder;
  `resources.json` drift with the newer framework), not about env.
- Gate `npm ci` + `npm run ci` 3x on the final files: 76 passed, 8 skipped each time (the
  integration suite skips: `../framework/dist` is older than its `src`).

## Next
- Commit + push with the personal identity; then re-vendor into create-strutvane.
- When `v2/env-connections` changes a key, refresh `test/framework-env-keys.ts` (and the
  installer's copy, `test/fixtures/framework-env-keys.ts`).

---

# fix/tenant-role-scopes: storage disk roots (2026-11-27, UNCOMMITTED on d2ed748)

Follow-up from framework `v2/app-runtime` (cd6f01e): the framework now refuses at boot
(`invalid_filesystems_config`) two local disks whose roots are the same folder or nested. The
template had `local` at `storage/app` around `public` at `storage/app/public`, so every new app
would have failed to start on that framework.

## Done (all uncommitted: the office git identity was active, so the lead said no commits today)
- `template/config/filesystems.ts`: `local.root` is `storage/app/private` (Laravel 11's layout);
  the comment says why (the nesting rule). `public` stays `storage/app/public`.
- `template/storage/app/private/.gitignore` (new: `*` + `!.gitignore`), listed in `skeleton.json`.
- `template/storage/app/.gitignore` now also has `!private/`: without it git never looks inside
  the ignored folder, so a fresh clone would lose `storage/app/private/`.
- `README.md` and `template/README.md` name the two folders.
- `test/filesystems-config.test.ts` (new, 7 tests): reads the disks from the file's syntax tree
  (the template imports the unpublished framework, so it can't be run here); a mirror of the
  framework's `assertSeparateRoot` (case-folded, trailing slash, `./`, sibling-prefix cases) that
  refuses the old layout; the rendered config for all 648 answer combinations has no shared or
  nested root; every disk folder ships its `.gitignore` in every rendering; `storage/app/.gitignore`
  un-ignores each disk folder.

## Verified (2026-11-27, by this agent; coordinator re-run pending)
- Gate `npm ci` + `npm run ci` 3x green: 72 passed, 8 skipped (the integration suite skips because
  `../framework/dist` is older than its `src`).
- Integration suite against the framework packed from `v2/app-runtime` cd6f01e
  (`STRUT_FRAMEWORK_TARBALL=...`): 6 of 8 passed, including boot + `/up`, `/api/health`, `/`.
  The 2 failures are not about storage: (1) the "KNOWN BUG compat ^0.1" reminder test now fails
  because the framework fixed that bug (delete that test once the framework is released);
  (2) `template/.strutvane/resources.json` differs from what that framework generates (rerun with
  `STRUT_UPDATE_GENERATED=1` once that framework is on `main`/npm, not before).
- By hand in the rendered app with that framework: the old `storage/app` root stops
  `node strut route:list` with the `invalid_filesystems_config` message; the new config boots.

## Next
- Commit (personal identity, `node scripts/identity-check.mjs` OK first), push, merge.
- Then move create-strutvane's vendored pin (`npm run vendor:skeleton -- --ref <commit>`): the
  installer still vendors ea31741 with the old `local: storage/app`, so apps it creates will fail to
  boot on the new framework until the pin moves. Never hand-edit the installer's `skeleton/`.
- The skeleton still names `node strut install:auth|files|redis` (README / config comments): no
  `install:*` command exists in the framework yet (blueprint §3.3 convention; the framework has
  `add <package>`).

---

# fix/tenant-role-scopes (2026-11-25, from v2/skeleton ea31741)

Compatibility with `@strutvane/auth` 0.2.0-next.2 (auth branch `fix/hardening-2026-11-20`): role
map entries without a `scope` are platform roles, team roles say `scope: 'tenant'`, the team
creator holds the reserved `owner`, `admin` is platform-only.

## Done
- `template/config/auth.ts` (Recommended answers: teams off, registration off, as before) now
  holds the role map: `admin` (`scope: 'global'`, `*` + exact user grants) and `member`
  (`scope: 'global'`, view/create + own update/delete), the complete `wildcardExclude` list of
  hub docs/07 §4.4, `newModelDefaults: 'inherit-role-patterns'`, `defaultRoles: []`, and a comment
  on scopes, `owner` and the platform-only `admin` (with the teams-on shape as an example).
  The installer's `configAuth` generates the same shape per answer (create-strutvane branch
  `fix/tenant-role-scopes`).
- `@strutvane/auth` range `^0.2.0-next.2` in `skeleton.json` and `template/package.json`.
- `skeleton.json` notes and `INSTALLER.md` §2 say `config/auth.ts` carries the role map.
- Tests: `test/auth-config.test.ts` (rendered verbatim; teams/registration off; explicit scopes;
  admin global, no team roles while teams are off; no widening permission scope; patterns;
  wildcard exclusions; only admin manages users; members change only their own records).
- Checked once by hand (not in CI): the template map compiles with auth
  `fix/hardening-2026-11-20` (da3c6f5) `compileRoleMap` / `engineConfigFrom` / `defineAuthConfig`.
- No changeset: this repo is private, unpublished and has no Changesets setup.

## Next
- Merge into `v2/skeleton` / `main`, then move create-strutvane's vendored pin
  (`npm run vendor:skeleton -- --ref <commit>`).
- Hub docs/07 §4.4 still says a role's default scope is `'any'` (auth next.2: `'global'`).

---

# v2/skeleton: where this branch stands

The first build of `strutvane-skeleton`: the app template (`template/`), the manifest
(`skeleton.json`), the reference renderer (`src/`), tests, and the plan for create-strutvane
(`INSTALLER.md`). Not pushed; not used by the installer yet.

## Done
- `template/`: a minimal Laravel-like app for the Recommended answers (layout in README.md),
  checked against framework `main` 0.2.0-next.0 source and booted by the integration test.
- `skeleton.json`: 11 answers, 11 placeholders, every template file with its mode and condition,
  package.json rules, and the files the installer still writes itself.
- `src/manifest.ts`, `src/render.ts`, `scripts/render.ts`: validation (all problems at once),
  answer resolution (unknown answers refused), `@strut:if` blocks, placeholders (only safe
  characters), package.json rules.
- Tests: manifest validity and file inventory, placeholders over all 648 answer combinations,
  `.env.example` coverage and "no secrets", app `.gitignore`, no Docker files, and the
  integration test (render → install framework tarball → key:generate → tsc → migrate →
  `.strutvane/` drift → db:seed → migrate:status → the app's own Vitest → boot → `/up`).

- Reviewed by the `strutvane-ecosystem-guardian` agent (2026-11-18); fixed: `UserPolicy` grants
  no `update`, `Object.hasOwn` for answer lookups, safe paths and structured conditions for
  installer-only files (`whenText` is informational), stable `ManifestError` codes, no
  `console.*` allowed by Biome, `public/storage` ignored, `LOG_LEVEL=info` in the example.
  Not fixed here: the 0.2 packages are not on npm yet, so the default app cannot be installed
  from the registry until the core train is published.

## Open (in order)
1. **Framework bugs found here (report to the framework; not fixable in this repo):**
   - `package.json` `strutvane.compat` is `^0.1.0-next.0` in 0.2.0-next.0, so its own CLI refuses
     the framework's commands (`migrate`, `db:seed`, `sync`, `start`, `dev`, `build`). Release
     blocker. The integration test works around it inside `.work` only and has a `KNOWN BUG` test
     that turns red once fixed: then delete `acceptCompatOnce()` and that test.
   - `.strutvane/resources.json` lists internal tables (sessions, password_reset_tokens, cache,
     cache_locks) as visible sidebar resources, against blueprint §5 "internal tables never get an
     auto API or UI", and gives tables with a string primary key `primaryKey: "id"`. (The skeleton
     now ships only `users`, so it does not trigger this.)
   - `resources.json` takes `fillable` from the migration, not from the model: `users` gets
     `email_verified_at` as fillable although `User` allows only name and email. If the generated
     CRUD API trusts the manifest, a user could verify their own email. The skeleton's
     `UserPolicy` therefore grants no `update`; the framework must use the model's list.
   - The v2 `Application` opens no database connection: models work in `node strut` commands
     (seeders), not yet in request handlers. No provider calls `useConnection` at boot.
   - `ConfigOf` and `RoutesOf` are not exported, so an app cannot write the typed-registry
     augmentation that `foundation/registry.ts` documents. The skeleton leaves it out.
   - The migration replay sandbox has a fixed 10 s timeout (`DEFAULT_SANDBOX_TIMEOUT_MS`) that
     the CLI cannot raise: on a heavily loaded machine `migrate:status` failed with "Replaying the
     migrations took longer than 10000 ms" (gate run 2 of 2026-11-18). Needs a flag or env key.
   - ADR-0022 logging is not wired: nothing reads `config/logging.ts` or `LOG_*` yet, and the
     logger's levels (trace…fatal) differ from ADR-0022's RFC 5424 levels.
2. **Auth overlap:** `@strutvane/auth` (v2/native-engine) ships SQL migrations that
   `CREATE TABLE IF NOT EXISTS users` / `sessions`, and reads `config/app.ts` and
   `config/database.ts` as plain objects, while the v2 framework uses `defineConfig` files.
   Blueprint §6 says auth tables are app migrations. Decide who owns `users` before
   `install:auth` runs against this skeleton.
3. **UI variant not integration-tested:** `@strutvane/ui` and the designs are not on npm and their
   peer range is `^0.1.0-next.1`, so for the full app only the rendering is tested (files,
   placeholders, package.json rules); `resources/ui` has never been type-checked or built with
   Vite. Add a second integration run once they publish. `@tanstack/*` as direct dependencies
   follows what `@strutvane/ui/react` imports today *(unverified at runtime)*. Whether `node strut dev` mounts Vite for v2 `bootstrap/app.ts` apps is unverified.
4. **Installer switch** (in create-strutvane, later): INSTALLER.md, including vendoring
   `template/` + `src/` at a pinned tag with `.gitignore`/`.npmrc` renamed.
5. **Move installer-appended `.env` keys** (Docker, mail, first admin, AI) into the template with
   `@strut:if` blocks, so `.env.example` has one source.

## Synced from strutvane-tooling (`app-template` profile)
This repo is the `skeleton` target of strutvane-tooling's new `app-template` profile (tooling
branch `feat/npx-and-app-template`, not merged yet). Synced, never edit here: `.editorconfig`,
`.gitattributes`, `.gitignore` (library rules + `/.work/`, `*.tgz`), `.npmrc`, `biome.base.json`,
`tsconfig.base.json` (app variant: no `isolatedDeclarations` / `declaration` /
`declarationMap`), `.claude/ECOSYSTEM.md` + guardian agent + contribute skill,
`.github/workflows/ci.yml` (verify on Linux/Windows/macOS × Node 24/26 with check-deps,
check-code-rules, `npm audit signatures`, `npm run ci`; tests 3×; `npm audit --omit=dev` +
TruffleHog), `.github/workflows/scorecard.yml`, `.github/dependabot.yml`,
`.github/scripts/check-deps.mjs`, `.github/scripts/check-code-rules.mjs`. No release workflow,
publint/attw or `RELEASE-READINESS.md`: nothing here is published.
`tsconfig.json` and `biome.json` now extend the synced bases (`noConsole` stays `error` here).
After the first sync: biome, tsc, vitest green (54 passed, 8 skipped: the integration suite,
skipped with `STRUT_FRAMEWORK_TARBALL` pointing nowhere), check-deps and check-code-rules clean,
`npm audit --omit=dev --audit-level=high` 0 *(agent-reported)*.
Open: Dependabot watches only `/`, not `template/package.json` (the app's dependencies are bumped
by hand with the framework train); the integration suite skips in CI until the framework is on npm.

## How to verify
```bash
npm ci
npm run ci                      # biome, tsc, vitest; 3x in a row
# integration test, locally (needs packages/framework with dist built: npx tsdown there)
npx vitest run test/integration.test.ts
# after changing a migration: refresh template/.strutvane
STRUT_UPDATE_GENERATED=1 npx vitest run test/integration.test.ts
```
