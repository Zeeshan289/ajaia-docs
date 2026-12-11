# AI Workflow Note

## Tools used
- **Claude (Anthropic)** as my main AI coding assistant: planning, scaffolding, writing most of the first-draft code, tests and docs.
- I reviewed the plan and the output, ran the app and tests, and made the product decisions.

## Where AI sped things up the most
- **Breaking down the brief**: turning the task into a scoped plan (data model, API routes, access rules, what to cut) in minutes.
- **Boilerplate**: Express routes, validation, the Quill toolbar setup, CSS layout, and the Markdown export helper.
- **Tests**: writing API tests for the sharing rules (viewer vs editor vs stranger), sanitizing, and import.
- **Docs**: first drafts of the README and this note, which I then edited.

## What I changed or rejected
- **Rejected SQLite on Render**: the free Render disk is wiped on restart, so data would not persist. I switched to Postgres (Neon) for production and PGlite for local and tests, so it is the same SQL everywhere.
- **Rejected `getSemanticHTML()` for saving**: it can turn spaces into `&nbsp;`. I save Quill's own HTML instead and sanitize it on the server, with list markers (`data-list`) allowed.
- **Changed the access response**: a user with no access gets **404 instead of 403**, so a doc's existence is not leaked.
- **Fixed the test script**: the first `node --test test/` command did not find the tests on Node 22. I changed it to an explicit glob.
- **Cut real-time collaboration** even though it was suggested as a stretch goal. It is risky in the timebox, and a working core matters more.

## How I verified it
- **Automated tests** (`npm test`, 6 tests): auth required; create, rename, edit and reopen keep formatting; HTML is sanitized (scripts and `onclick` removed); sharing rules (viewer can't edit, stranger gets 404, non-owner can't share, upgrade to editor works, revoke works); .md import keeps headings and bold; unsupported files are rejected; validation errors.
- **End-to-end browser check** (Playwright): sign in as Alice, create a doc, format text, share with Bob as viewer, reload (content and formatting persist), import a .md file, switch to Bob, and confirm the doc shows under "Shared with me" in read-only mode. No console errors except the expected 401 before sign-in.
- **Manual UX pass**: checked the screens for clarity (role badges, save status, empty states, error toasts).
