# Changesets

Every change that reaches new apps (anything under `template/`, `skeleton.json` or `src/`) adds a changeset: run `npx changeset`, pick patch or minor (never major before 1.0), and write one or two sentences a user of a new app would understand. Tests, docs and CI changes need none.

The skeleton is never published. Before create-strutvane re-vendors it, run `npx changeset version` here: it bumps `version` in package.json and writes the notes into `CHANGELOG.md`, so each installer release can say which skeleton version it ships.
