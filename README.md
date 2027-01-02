# strutvane-skeleton

> **Status: on the 0.5 core train.** `npm create strutvane` (the [create-strutvane](https://github.com/vishwajit-vm/create-strutvane) installer) vendors this template and writes it into every new app. [INSTALLER.md](INSTALLER.md) records how the installer took it over, and [NEXT.md](NEXT.md) what changed last.

**The application template that `npm create strutvane` installs**, the role [laravel/laravel](https://github.com/laravel/laravel) plays for Laravel. It is an app, not an npm package.

| | |
|---|---|
| Package | none: an app template (`template/`) plus a manifest (`skeleton.json`) |
| Part of | [Strutvane](https://github.com/vishwajit-vm/strutvane), a TypeScript framework and package ecosystem for B2B apps, in the spirit of Laravel |
| Framework | `@strutvane/framework` `^0.8.0`, with `@strutvane/auth` (`^0.5.11`), `@strutvane/ui` (`^0.6.3`) and the designs (`@strutvane/design-strata` `^0.5.3`, the default, plus `@strutvane/design-crisp` `^0.5.2` and `@strutvane/design-vivid` `^0.6.0`). Each package keeps its own 0.x line; their published peer ranges keep them installable together (`test/peer-ranges.test.ts`) |
| License | MIT © Vishwajit Mall |

## What is in here

```text
template/        the app: a working Strutvane app for the default (Recommended) installer answers
skeleton.json    which files change with which answers: conditions, placeholders, package.json rules
src/             the manifest reader and the reference renderer (what the installer does with it)
scripts/         render.ts: render the template into a new folder
test/            the manifest, placeholders, .env.example and "no Docker files" checks, strut.js in
                 Docker mode (a fake docker records what it forwards), and an integration test that
                 installs the real framework and boots a rendered app
INSTALLER.md     how create-strutvane switches from its inline templates to this skeleton
```

The app layout follows the v2 blueprint (hub `docs/18-v2-blueprint.md` §3.1) and Laravel:

```text
strut.js                     node strut <command> (our php artisan)
bootstrap/app.ts             Application.configure(...).withConfig().withProviders().withRouting().create()
bootstrap/providers.ts       the providers that run at boot
app/http/controllers/        health controller (invokable); a welcome page with links only without a UI
app/http/middleware/, requests/
app/models/user.ts           class User extends Model('users', { fillable, hidden })
app/policies/user.policy.ts  deny by default
app/providers/app.provider.ts
app/providers/auth-mail.provider.ts, app/mail/auth-mailer.ts  (with sign-in) where auth's mail goes:
                             framework mail, storage/logs/mail.log in local, a setup error in production
config/                      app, database, logging (ADR-0022), filesystems, cache, session (defineConfig);
                             tenancy, auth, ui (plain data the CLI reads too); index.ts registers them all
database/migrations/         users (sessions, cache and queue use files/sync; sign-in tables come with node strut add auth)
database/seeders/, factories/  DatabaseSeeder (strut:seeders markers) -> UserSeeder -> UserFactory
routes/web.ts, routes/api.ts defineRoutes(...); the API is served under /api, GET /up is built in;
                             with a UI, / is the UI (sign-in screen, then the admin's home page)
resources/ui/                React entry with @strutvane/ui and the chosen design (Strata by default)
storage/{app/private,app/public,framework,logs}/, bootstrap/cache/  kept empty with .gitignore files, like Laravel
.strutvane/                  generated from the migrations by node strut migrate; committed
tests/feature, tests/unit    Vitest; tests/support/test-database.ts migrates DB_TEST_DATABASE first
.env.example                 every key the framework, the config files and @strutvane/redis read; no secrets
```

No Docker file is ever committed here (ADR-0006). The local compose file and the opt-in production `Dockerfile` / `.devcontainer/` (ADR-0021) stay installer steps.

## Try it

```bash
npm ci
node scripts/render.ts .work/demo name=demo database=sqlite ui=none auth=none
```

Answers are listed in `skeleton.json` (`answers`); anything left out takes its default. Rendering writes files only: no `.env`, no install, no git (those are installer steps).

## Quality gate

```bash
npm ci
npm run ci        # biome check, tsc --noEmit, vitest run
```

`test/peer-ranges.test.ts` asks the npm registry (`npm view`) for the peer ranges of the newest `@strutvane/*` releases the template installs, and fails when a template dependency does not satisfy one (acceptance 2026-12-29 A-01: framework 0.5.9 raised its `mysql2` peer while the template pinned an older driver). It needs the registry and fails, never skips, without it.

The integration test (`test/integration.test.ts`) installs the real framework into a rendered app, then type-checks, migrates, seeds, runs the app's own tests and boots it. It needs a framework tarball: `STRUT_FRAMEWORK_TARBALL=<path>`, or `npm pack` of a sibling `../framework` checkout (the hub's local layout, with `dist/` built). The sign-in suite also needs `STRUT_AUTH_TARBALL=<path>`. Without them the suites are skipped, and their titles say why. Before a merge, run it against the **published** versions the template depends on:

```bash
mkdir .work/packs
npm pack @strutvane/framework@0.8.0 @strutvane/auth@0.5.11 --pack-destination .work/packs
STRUT_FRAMEWORK_TARBALL=.work/packs/strutvane-framework-0.8.0.tgz \
STRUT_AUTH_TARBALL=.work/packs/strutvane-auth-0.5.11.tgz npx vitest run test/integration.test.ts
```

## Changelog

[CHANGELOG.md](CHANGELOG.md) says what changed in the template, version by version, and which create-strutvane release shipped it. Every change that reaches new apps (`template/`, `skeleton.json`, `src/`) adds a changeset (`npx changeset`); run `npx changeset version` before create-strutvane re-vendors the skeleton. See [.changeset/README.md](.changeset/README.md).

## Author

Strutvane is created and maintained by **Vishwajit Mall** — [@vishwajitvm](https://github.com/vishwajitvm) · vishwajitmall50@gmail.com

Trademarks: see [TRADEMARKS.md](TRADEMARKS.md).
