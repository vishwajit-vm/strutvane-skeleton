# fix/setup-release-age: `npm run setup` in a fresh clone right after an installer release (2026-12-20)

Branch off `origin/main` c69671f. Acceptance 2026-12-15 (hub
`packages/_work/_acceptance/ACCEPTANCE-2026-12-15-nodocker-api-teams.md`) B-23: a teammate's
`git clone` + `npm run setup` failed for a day after every create-strutvane release with
`No matching version found for create-strutvane@x.y.z with a date before …`. The docs told users
to run `npm_config_min_release_age=0 npm run setup`, which switches the guard off for everything.

## Cause (checked in npm 11.19.0's source and by hand)
`strut.js setup()` ran `npm exec --package=create-strutvane@<v>`. libnpmexec resolves that spec
with `pacote.manifest(spec, flatOptions)`: the `before` date from `min-release-age` applies, but
`min-release-age-exclude` does not (only arborist, `npm pack` and `npm outdated` read it).

## Done
- `installerFromNpm` (template/strut.js): `npm pack create-strutvane@<exact version>` into a
  `mkdtemp` folder (pack honours the exemptions), then `npm exec --yes --package=<tarball>`
  (a tarball is not age-checked; the installer's dependencies are still installed under the
  project's `.npmrc`, so third-party packages still wait a day). The temp folder is removed in a
  `finally`; no `process.exit` inside the try. A failed download stops with what to do.
- Tests: `test/strut-setup.test.ts` (fake `npm-cli.js` through `npm_execpath`; 2 of its 5 tests
  fail on the old strut.js).
- Proof against the real registry (scratch folders, skeleton `.npmrc` with a larger window):
  - `min-release-age=6`, `createdWith` 0.5.2 (5.1 days old): old strut.js → `notarget … create-strutvane@0.5.2`, exit 1;
    new → the installer itself starts (its own message about the test's minimal strutvane.json).
  - `min-release-age=100000`: new → refused at `@clack/prompts@1.9.0` (third-party guard kept).
  - no `strutvane-setup-*` folders left in the temp folder.

## macOS CI fix (2026-12-20)
- PR #19's first CI run failed on macOS only: `strut-setup.test.ts` compared the `--resume`
  folder with a `/var/...` temp path while `strut.js` passes `process.cwd()` (`/private/var/...`).
  The test now uses the real path of its temp folder (test-only; `template/` unchanged, so the
  vendored copy in create-strutvane is unaffected).
- Gate once (Windows, slot runner): exit 0, 177 passed / 28 skipped (12 files, 1 skipped).

## Security review follow-up (2026-12-20, low finding, test-only)
`test/strut-setup.test.ts` now locks in that setup weakens no `.npmrc` guard for the installer it
fetches:
- the fake npm records its `npm_config_*` variables; neither call (pack, exec) gets one for
  min-release-age, before, ignore-scripts, allow-git or strict-allow-scripts (the test drops the
  ones `npm run ci` itself passes down, so any it sees came from strut.js);
- neither call's args hold `--min-release-age`, `--before`, `--ignore-scripts`, `--allow-git`,
  `--strict-allow-scripts` (also `--x=…` and `--no-x`);
- `template/.npmrc` keeps exactly the three exclude entries (@strutvane/*, strutvane,
  create-strutvane), and min-release-age=1, ignore-scripts=true, strict-allow-scripts=true,
  allow-git=none each exactly once (a later duplicate would override).
- Mutation check: 13 mutations (env on pack, env on exec ×2, flags on pack/exec ×3, `.npmrc`
  age 0 / extra exclude / exclude removed / strict off / allow-git all / ignore-scripts off /
  later override) each fail exactly 1 test; restored afterwards.

## Next
- Coordinator: gate 3×, PR review, merge; then create-strutvane re-vendors from skeleton `main`
  (create-strutvane `fix/acceptance-flags` vendors this branch's commit until then).
- Docs: drop the "fresh clone in the first day" caution from installation.mdx once released.

## How to verify
`npm ci && npm run ci`; `npx vitest run test/strut-setup.test.ts`.
