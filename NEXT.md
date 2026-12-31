# fix/mysql2-peer-a01: database drivers satisfy the framework's peer ranges (2026-12-29)

Branch off `origin/main` fd1c2e2. PR to `main`, not merged. Private package: no changeset.

- **Why (acceptance 2026-12-29 A-01, blocker):** framework 0.5.9 raised its `mysql2` peer to
  `>=3.27.0` (security advisory); the template pinned `mysql2 3.24.6`, so `npm install` of every
  new MySQL app (the installer's default database) failed with ERESOLVE.
- **Done:** `mysql2` is `^3.27.0` and `pg` `^8.23.1` in skeleton.json and template/package.json.
  Drivers are framework peers: a caret floor at the peer floor lets npm satisfy both, and the
  framework raising a floor for an advisory no longer breaks installs (the app's lockfile still
  pins, and its `.npmrc` `min-release-age` still holds new releases back a day).
  `test/peer-ranges.test.ts` checks every template dependency against the published peer ranges
  of the newest `@strutvane/*` releases, with npm's own semver (`npm view`); proved to fail on
  the old pin. `npmCli()` moved to test/helpers.ts (shared with the integration test).
- **Why nothing caught it:** the manifest tests only compare core-train ranges with each other, and
  the integration suite installs a given framework tarball, never what npm resolves for a new app.
- **skeleton#26 (A-17):** `config/logging.ts` gave the single/daily channels `path: storage/logs/strutvane.log`; the
  framework reads `path` as the folder and `name` as the base name, so logs went to
  `storage/logs/strutvane.log/strutvane-<day>.log`. Now `path` (folder) + `name: 'strutvane'`.
  `test/logging-config.test.ts` runs the file with the defaults (proved red before the fix).
- **Next:** re-vendor into create-strutvane (its own driver ranges in src/version.ts must match).
- **Verify:** `npm ci && npm run ci` (needs the npm registry).

# feat/strata-design: Strata is the default design (2026-12-29)

Hub ADR-0024 / RFC-0028 §4 (decision #156). PR strutvane-skeleton#22, not merged (the coordinator
merges; create-strutvane#33 then re-vendors from the merge commit).

- **Done (02db4be):** `skeleton.json` `design.values` strata, crisp, vivid with `default: "strata"`,
  `DESIGN_PACKAGE` maps strata to `@strutvane/design-strata`, a `^0.5.0` package entry for it;
  `template/package.json` defaults to `@strutvane/design-strata`; `template/config/ui.ts` hint
  lists `<strata|crisp|vivid>`; INSTALLER.md, README, tests (render per design).
- **2026-12-29:** merged `origin/main` fd1c2e2 (run hygiene, tooling sync; no template change).
  `@strutvane/design-strata` 0.5.0 is on npm (`latest`), so the `^0.5.0` range resolves (the
  RFC-0028 release-order gate for re-vendoring).
- **Open elsewhere:** the framework's `node strut design:use` knows only crisp and vivid until
  strutvane-framework#110 ships; the hint in `config/ui.ts` already names strata.
- **Verify:** `npm ci && npm run ci` (3x).

---

# fix/test-cleanup: the skeleton's test runs leave nothing in the temp folder (2026-12-15)

Branch off `origin/main` a517b6a. PR to `main`, not merged. Test-only: no changeset.

- **Why:** a developer's machine collected thousands of temp folders from Strutvane test runs
  (tests that forgot to clean up, runs killed half-way).
- **Done:** `test/support/run-hygiene.ts` (first `globalSetup`): every run gets its own temp root
  (`skel-run-*`), `TMPDIR`/`TMP`/`TEMP` point at it, teardown removes it and **fails the run** if a
  test left anything inside; roots of killed runs (owner pid gone) are swept by the next run.
  Unit tests in `test/run-hygiene.test.ts`. `template/**` untouched (an open PR works there).
- **Proof (Windows, 2026-12-15):** `npx vitest run` before: 0 leftover temp entries; `npm run ci`
  after: 0 (127 passed, 26 skipped). The Linux-only D-04 tests and the tarball integration suite
  were skipped here.
- **Next / verify:** `npm ci && npm run ci` (3x); on Linux CI the D-04 suite runs under the guard.

2026-12-28: merged `origin/main` 6ce501a (through fix/api-comment-https, skeleton#21); only NEXT.md conflicted (this
section on top, main's notes below).

---

# fix/api-comment-https: the apiPrefix comment per stack, APP_REQUIRE_HTTPS, 0.5.7 / 0.5.4 floors (2026-12-20)

Branch off `origin/main` 6e60400 (after PR #19, `npm run setup` right after an installer release).

## Done
- **#20 (acceptance 2026-12-15 B-18):** `template/bootstrap/app.ts` is now a template-mode file.
  The apiPrefix comment says, for every app, "The API lives under /api, like Laravel. To version
  it (for example /api/v2), change it here and in config/api.ts, together." It names
  `@strutvane/auth` (`/api/auth`) only when `auth` is not `none`, and `VITE_API_URL` only when
  `ui` is not `none` (an API-only app has no Vite). Same `@strut:if` blocks as `config/index.ts`
  and `routes/web.ts`. The installer reads `apiPrefix` from non-comment lines only, so its
  `skeletonApiPrefix` is unaffected.
- **APP_REQUIRE_HTTPS** (framework 0.5.7+) is documented in `template/.env.example`, commented out,
  right below `TRUST_PROXY`, with create-strutvane 0.5.5's wording word for word (its env renderer
  skips a key the skeleton already mentions, so the two must agree).
- **Ranges:** `@strutvane/framework` `^0.5.7` and `@strutvane/auth` `^0.5.4` in `skeleton.json`
  (`framework` + the dependency rules) and `template/package.json` (both live on npm, checked
  2026-12-20: `dist-tags.latest` 0.5.7 / 0.5.4). ui and the designs stay `^0.5.0` (their newest,
  0.5.0). The root `package-lock.json` does not change: the skeleton repo itself depends on none
  of them (the template has no lockfile).
- Tests:
  - `test/render.test.ts` "#20 (B-18)": every answer combination; the comment names VITE_API_URL
    iff there is a UI and @strutvane/auth iff there is sign-in; an API-only app's comment has no
    VITE/UI at all.
  - `test/env.test.ts` "framework 0.5.7": every combination; `# APP_REQUIRE_HTTPS=true` once,
    never set, the exact comment line above it, `TRUST_PROXY=<n>` above that.
  - `test/manifest.test.ts`: the core-train test now checks the shared 0.x line (each package has
    the floor of its own newest release, like create-strutvane's `CORE_RANGES`) and that
    template/package.json matches skeleton.json; a new test pins framework ^0.5.7 / auth ^0.5.4.
  - Mutation check: with main's `bootstrap/app.ts` and `.env.example` the two new tests fail
    (2 failed), and pass with this branch's files.
- `test/integration.test.ts`: `STRUT_FRAMEWORK_TARBALL` / `STRUT_AUTH_TARBALL` are resolved to
  absolute paths. The README's relative `.work/packs/...` example was accepted by `existsSync` (repo
  cwd) and then failed in `npm install` inside the rendered app (ENOENT); test-only.

## Results (agent-reported, Windows, slot runner, 2026-12-20)
- `npm ci && npm run ci`: exit 0, 183 passed / 28 skipped (12 files, 1 skipped: integration).
- Integration against the PUBLISHED framework 0.5.7 + auth 0.5.4 (`npm pack` into `.work/packs`):
  21/21 passed (rendered app type-checks, migrates, seeds, tests, boots; sign-in; teams).

## Next
- Coordinator: gate 3x, review, merge. Then create-strutvane re-vendors from skeleton `main`
  (`npm run vendor:skeleton`); its own `apiConfigComment` already matches (create-strutvane#24).

## How to verify
`npm ci && npm run ci`; integration against the published versions (README "Quality gate"):
`npm pack @strutvane/framework@0.5.7 @strutvane/auth@0.5.4 --pack-destination .work/packs`, then
`STRUT_FRAMEWORK_TARBALL=… STRUT_AUTH_TARBALL=… npx vitest run test/integration.test.ts`.
