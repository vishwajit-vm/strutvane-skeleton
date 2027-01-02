# strutvane-skeleton

## 0.4.0

### Minor Changes

- c64072d: New apps start on framework 0.8:
  
  - `@strutvane/framework` `^0.8.0`, `@strutvane/auth` `^0.5.11` and `@strutvane/ui` `^0.6.3` (the first auth and ui releases that accept framework 0.8), and the designs `@strutvane/design-strata` `^0.5.3` (the default), `@strutvane/design-crisp` `^0.5.2` and `@strutvane/design-vivid` `^0.6.0`. The core-train packages no longer share one 0.x line; their published peer ranges keep them installable together.
  - `.env.example` says `APP_URL` must be the https address in production (framework 0.6 refuses anything else, `http://localhost` included) and shows the `APP_REQUIRE_HTTPS=false` opt-out, commented out, for a proxy that makes the cookies Secure itself. The README's "Deploying" section says the same.
  - `.env.example` lists `DB_SERVER_PUBLIC_KEY` and `DB_ALLOW_PUBLIC_KEY_RETRIEVAL` (framework 0.5.9+), the two ways to sign in to MySQL 8 without TLS.
  - `config/filesystems.ts` explains framework 0.8's file modes (private files `0o600`, folders `0o700`, and the `permissions` setting for a second OS account), read-only, scoped and read-through disks, and `node strut storage:unlink`.
- 96e5afb: Changes merged after create-strutvane 0.5.8 pinned skeleton 5df9f92:
  
  - Teams apps: the generated README explains the three steps a newcomer needs: create a first team (`node strut tenant:create`), add a policy (`node strut make:policy`) so the menu entry shows, and seed team tables with `node strut db:seed --tenant <team id>` (or make a table shared with `--global`) (#40).
  - Template comments name the cloud-disk add-on by its new name, `@strutvane/storage`, and `node strut add storage` (#41).
  - `INSTALLER.md` states that `config/tenancy.ts` keeps bare keys, never JSON, because add-on installers read it as text; a test pins the template's form (#34).

## Before versioned releases (2026-11-17 to 2027-01-01)

The skeleton is not published on npm. create-strutvane copies it in at a pinned commit (`skeleton/vendor.json` there), so until 2027-01-01 its changes reached users only through an installer release. This history was rebuilt from the merged pull requests and the commit each installer release pinned. From 2027-01-02 every change that reaches new apps adds a changeset, and `npx changeset version` writes a numbered section above this one.

### create-strutvane 0.5.8 (2027-01-01), skeleton 5df9f92

- MySQL apps install again: `mysql2` is `^3.27.0` and `pg` `^8.23.1`, matching the framework's peer ranges after a security advisory raised them. A new test asks npm for every template dependency's peers (#28, acceptance A-01).
- Daily logs go to `storage/logs/strutvane-<day>.log` instead of a `strutvane.log` folder (#28, #26).
- Strata is the default design: the `design` answer offers `strata`, `crisp` and `vivid`, and `node strut design:use` switches (#22).
- `bootstrap/app.ts` explains the `/api` prefix for each stack and how to version it; `APP_REQUIRE_HTTPS` is documented in `.env.example`; framework `^0.5.7`, auth `^0.5.4` (#21, #20).
- Repository only: every test run cleans its own temp folder and fails if a test leaks one (#17); tooling syncs (#23, #31, #32).

### create-strutvane 0.5.4 to 0.5.7 (2026-12-20 to 2026-12-28), skeleton 6e60400

- `npm run setup` in a fresh clone works on the day an installer is released: `strut.js` fetches the exact recorded installer version with `npm pack`, which honours the `.npmrc` exemptions (#19, acceptance B-23).

### create-strutvane 0.5.3 (2026-12-20), skeleton c69671f

- Several projects on one computer in Docker mode: each project keeps its own Docker name, taken ports move to free ones (saved in `.env`), a second `npm run dev` restarts nothing, and the new `services:destroy` removes only this project's containers, volumes and network (#18).
- A half-migrated test database (MySQL and MariaDB commit each schema change on its own) is rebuilt instead of failing every `npm test` (#16, acceptance S-01).

### create-strutvane 0.5.1 and 0.5.2 (2026-12-14), skeleton 9010c51

- Docker-mode fixes from the 2026-12-13 acceptance run (#15):
  - `--<word>-env NAME` flags pass that variable into the container (`auth:user:password <email> --password-env ADMIN_PASSWORD` works); values that are not variable names are refused without printing them (D-01).
  - `npm run dev` / `npm start` stop a server left running in the container instead of failing with "port in use" (D-04).
  - `npm test` and `npm run typecheck` run in the container (D-05); `db:shell` on PostgreSQL logs in as the database owner; the README takes its ports from `.env` (D-15).

### create-strutvane 0.5.0 (2026-12-13), skeleton c48511e

- The 0.5 core train: framework, auth, ui and both designs `^0.5.0` (#14).
- `.env.example` lists framework 0.5's query-cancel keys, and `DB_CLIENT_CHECK_INTERVAL_MS` / `DB_RELEASE_CEILING_MS` marked "framework 0.5.1+" (#14).
- `bootstrap/app.ts` shows how to trust a front end on another origin now that signed-in writes check `Origin` (#14).

### create-strutvane 0.4.1 (2026-12-08), skeleton eae5e15

- Comments and docs name `node strut add <name>`, the command that exists, instead of `install:<name>` (#10, #11).
- `theme.css` describes `--density` as a number (1 = the design's normal size) (#12).

### create-strutvane 0.4.0 (2026-12-06), skeleton 562a253

- The 0.4 core train (framework 0.4.0, RFC-0009 relations): framework, auth, ui and both designs `^0.4.0`. The designs had been left on `^0.2.0-next.0`; a test now keeps the whole train on one line (#9).

### create-strutvane 0.3.1 (2026-12-06), skeleton 4fd8990

- Apps with a UI serve the UI at `/` (sign-in, then the admin's home page); API-only apps keep a welcome page with links (#8, G-02).
- A complete 0.3 `.env.example` (mail, queue, server limits), and `npm test` migrates the test database first (#8).

### create-strutvane 0.3.0 (2026-12-05), skeleton efc35f3

- The API is served under `/api`, like Laravel, instead of `/api/v1` (#6, #5).
- `config/index.ts` registers every config file, so `config/auth.ts`, `config/tenancy.ts` and `config/ui.ts` take effect (#7).
- With sign-in, auth mail goes through the framework 0.3 mailer: sent with a real transport, written to `storage/logs/mail.log` locally, and a setup error elsewhere (#7).
- `users` is global, so teams apps can seed and query users (#7).
- framework, auth and ui `^0.3.0` (plain 0.x versions); the template's own version is 0.3.0 (#7).

### create-strutvane 0.2.0-next.6 (2026-12-01), skeleton ad1fe26

- The first v2 template, integrated for 0.2 (#1): the role map states every role's scope; `.env.example` lists every framework key with a comment; the sample-user seeder can run twice; `bootstrap/providers.ts` registers `@strutvane/auth/provider` in apps with sign-in; `.gitattributes` keeps line endings stable; `storage/app/private`; an `.npmrc` that installs `strutvane` and `create-strutvane` as soon as they are released.
- Copyright holder and trademark policy (decision #136).
