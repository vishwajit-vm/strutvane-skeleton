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
