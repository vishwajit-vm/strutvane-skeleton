---
"strutvane-skeleton": minor
---

Changes merged after create-strutvane 0.5.8 pinned skeleton 5df9f92:

- Teams apps: the generated README explains the three steps a newcomer needs: create a first team (`node strut tenant:create`), add a policy (`node strut make:policy`) so the menu entry shows, and seed team tables with `node strut db:seed --tenant <team id>` (or make a table shared with `--global`) (#40).
- Template comments name the cloud-disk add-on by its new name, `@strutvane/storage`, and `node strut add storage` (#41).
- `INSTALLER.md` states that `config/tenancy.ts` keeps bare keys, never JSON, because add-on installers read it as text; a test pins the template's form (#34).
