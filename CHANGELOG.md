# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project adheres to
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- **`db.js` — `loadRequests()` never loaded**: the request-approvals panel used
  `.limit(5000)`, but PostgREST caps a single request at 1000 rows, so the query always
  errored and the panel silently stayed empty. Requests are now paged through a new
  `selectAll()` helper (1000 rows per request), which also fixes `loadState()`,
  `loadOlderAudit()`, `memberSubscriptions()` and `memberAttendance()` so they no longer
  silently truncate at 1000 rows.
- **`app.js` — `ask()` could throw `InvalidStateError`**: the shared `#ask-dialog` was shown
  again with no guard, so clicking a second action before answering the first prompt threw.
  A prompt that is already open now resolves to `null` (treated as cancelled).
- **`db.js` — `friendlyError()` misclassified errors**: any error message containing the word
  "fetch" was reported as a network error. The check now matches real network-failure patterns
  only.
- **`model.js` — `normalize()` discarded real payments**: a backup with the v2 payment shape
  but a missing `schemaVersion` was treated as legacy, rebuilding `payments` from member
  paid amounts and throwing away real payment records. Legacy is now detected precisely
  (`schemaVersion === 1`, or a v1-shaped payload with no `payments`).
- **`demo-supabase.js` — `admin_update_member` diverged from SQL**: it threw when the notes
  row was missing, unlike the real `ON CONFLICT DO UPDATE`. It now upserts the notes row.
- **`app.js` — `hasLegacyVault()` spuriously prompted migration**: when the browser lacked
  `indexedDB.databases()` it returned `true`, showing the migration prompt with nothing to
  migrate. It now probes the legacy database directly.
- **`account.js` — native `confirm()` removed**: the check-in cancel used a native
  `confirm()`, which some browsers/embedders block. It now uses a styled `<dialog>`
  (`confirmAction()`), consistent with the dashboard.

### Security

- **Supabase project rotated**: the app now points at the production project
  `giggyhdcpdgvsgayaqho.supabase.co` (publishable key only). The CSP in `_headers`,
  `admin.html`, `account.html`, the generated pages and the test fixtures were updated to the
  new host. No secret/`service_role` key is present anywhere in the repo.

### Changed

- **WhatsApp number centralised**: the academy's WhatsApp digits were hardcoded in
  `content.js`, `account.js` and `src/site-data.mjs`. They now come from one shared runtime
  constant (`ACADEMY_WHATSAPP` in `supabase-config.js`) while `src/site-data.mjs` remains the
  build-time source of truth.
- **`storage.js` — audit archive retention cap**: archived audit chunks were never pruned and
  every `readArchive()` unsealed every chunk. At most 50 chunks are kept now, dropping the
  oldest.
- **`package.json` — `check` script**: the hardcoded `node --check` file list is replaced by
  `scripts/check.mjs`, which globs every JS/MJS/CJS file so it can't go stale on add/rename.

### Added

- **CI**: `scripts/ci.yml` is now active at `.github/workflows/ci.yml` (`npm ci`, `npm test`,
  `npm run test:sql` on push/PR to `main`).
- **Tests**: added coverage for `db.js` (`loadRequests` paging + the requests shape),
  `demo-supabase.js` (the fake Supabase itself) and `content.js`/`gallery.js`, which were
  previously untested.
- **Docs**: demo mode (`?demo`) is now documented in `README.md`.
- **`LICENSE`** (MIT) and this `CHANGELOG.md`.

### Tests

- All 103 tests pass (`npm test`).
