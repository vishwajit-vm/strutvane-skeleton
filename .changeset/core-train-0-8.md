---
"strutvane-skeleton": minor
---

New apps start on framework 0.8:

- `@strutvane/framework` `^0.8.0`, `@strutvane/auth` `^0.5.11` and `@strutvane/ui` `^0.6.3` (the first auth and ui releases that accept framework 0.8), and the designs `@strutvane/design-strata` `^0.5.3` (the default), `@strutvane/design-crisp` `^0.5.2` and `@strutvane/design-vivid` `^0.6.0`. The core-train packages no longer share one 0.x line; their published peer ranges keep them installable together.
- `.env.example` says `APP_URL` must be the https address in production (framework 0.6 refuses anything else, `http://localhost` included) and shows the `APP_REQUIRE_HTTPS=false` opt-out, commented out, for a proxy that makes the cookies Secure itself. The README's "Deploying" section says the same.
- `.env.example` lists `DB_SERVER_PUBLIC_KEY` and `DB_ALLOW_PUBLIC_KEY_RETRIEVAL` (framework 0.5.9+), the two ways to sign in to MySQL 8 without TLS.
- `config/filesystems.ts` explains framework 0.8's file modes (private files `0o600`, folders `0o700`, and the `permissions` setting for a second OS account), read-only, scoped and read-through disks, and `node strut storage:unlink`.
