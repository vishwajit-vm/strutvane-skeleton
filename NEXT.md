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
