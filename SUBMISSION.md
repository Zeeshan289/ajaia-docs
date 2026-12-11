# Submission – Zeeshan Haider

## Links
- **Live app:** https://ajaia-docs-cxgp.onrender.com
- **Walkthrough video:** `<VIDEO_URL>` (also in `VIDEO_URL.txt`)
- **Source code:** this folder (also on GitHub: https://github.com/Zeeshan289/ajaia-docs)

## Test accounts
No passwords. Pick a user on the sign-in screen:
- Alice Khan: alice@ajaia.test
- Bob Ahmed: bob@ajaia.test
- Carol Malik: carol@ajaia.test

**Sharing test:** sign in as Alice, create a doc, share it with Bob ("Can view"), then click **Switch user** and sign in as Bob. The doc is in "Shared with me" and is read-only.

## What is included
| File / folder | What it is |
|---|---|
| `README.md` | Features, local setup and run instructions, deploy steps |
| `ARCHITECTURE.md` | Architecture note: stack, data model, access rules, priorities and tradeoffs |
| `AI_WORKFLOW.md` | AI tools used, where they helped, what I changed or rejected, how I verified |
| `SUBMISSION.md` | This file |
| `VIDEO_URL.txt` | Walkthrough video link |
| `screenshots/` | Screenshots of the main screens |
| `server.js`, `src/`, `public/` | Source code (backend and frontend) |
| `test/api.test.js` | Automated tests (`npm test`) |
| `package.json`, `package-lock.json`, `render.yaml` | Dependencies and deploy config |

## Status
**Working end to end:** create, rename, edit, autosave, reopen and delete documents; rich text (headings, bold, italic, underline, strikethrough, lists, quotes, links); .txt/.md/.docx upload into a new document; owner/editor/viewer sharing with add and remove; "My documents" vs "Shared with me"; Postgres persistence; Markdown export; validation and error messages; 6 automated tests.

**Not built / partial:** real authentication (sign-in is mocked); real-time co-editing (last save wins); comments; version history; file attachments.

**Next 2–4 hours:** version history with restore, a conflict warning for simultaneous edits, real sign-in, and a "who is viewing" indicator.
