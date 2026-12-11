# Ajaia Docs

A lightweight collaborative document editor inspired by Google Docs, built for the Ajaia Full Stack Product Engineer assessment.

**Live app:** https://ajaia-docs-cxgp.onrender.com (free tier: first load after idle can take ~50 s)
**Walkthrough video:** see `VIDEO_URL.txt`

## What it does

| Area | What works |
|---|---|
| Documents | Create, rename (click the title), edit in the browser, autosave (0.8 s after you stop typing), reopen, delete |
| Formatting | Headings (H1–H3), bold, italic, underline, strikethrough, bulleted and numbered lists, quotes, links |
| File upload | Upload a **.txt, .md or .docx** file (max 2 MB) and it becomes a new editable document. Headings, bold, and lists are kept for .md and .docx. Other file types are rejected with a clear message. |
| Sharing | Owner shares with another user as **Can edit** or **Can view**, and can remove access. The home page separates **My documents** from **Shared with me**. Viewers get a read-only editor. |
| Persistence | Postgres. Documents, formatting (stored as sanitized HTML) and sharing survive refresh and restart. |
| Extra | Export any document to Markdown (.md). |

## Demo accounts (mocked sign-in)

There are no passwords. On the sign-in screen, pick one of these users:

| Name | Email |
|---|---|
| Alice Khan | alice@ajaia.test |
| Bob Ahmed | bob@ajaia.test |
| Carol Malik | carol@ajaia.test |

**To test sharing:**
1. Sign in as Alice, create a doc, click **Share**, and add Bob as "Can view".
2. Click **Switch user** and sign in as Bob. The doc is under **Shared with me** and is read-only.
3. As Alice, change Bob to "Can edit". Bob can now edit.
4. Carol never sees the doc.

## Run locally

You need Node.js 20 or newer. No database setup is needed.

```bash
npm install
npm start          # http://localhost:3000
npm test           # runs the automated API tests
```

Without `DATABASE_URL`, the app uses **PGlite** (real Postgres compiled to WebAssembly) and stores data in `./data`. With `DATABASE_URL`, it connects to a normal Postgres server.

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | In production | Postgres connection string (e.g. a free Neon or Supabase database) |
| `SESSION_SECRET` | In production | Secret used to sign the session cookie |
| `PORT` | No | Defaults to 3000 |

## Deploy (free: Render + Neon)

1. Create a free Postgres database on [neon.tech](https://neon.tech) and copy the connection string.
2. Push this repo to GitHub.
3. On [render.com](https://render.com), choose **New > Web Service**, select the repo, and use these settings:
   - Build command: `npm install`
   - Start command: `npm start`
   - Environment: `DATABASE_URL` = the Neon string, `SESSION_SECRET` = any long random text
4. Tables and demo users are created automatically on first start.

You can also deploy with `render.yaml` (Blueprint).

## Project structure

```
server.js           entry point
src/app.js          Express routes, validation, error handling
src/access.js       access rules (owner / editor / viewer)
src/db.js           Postgres (pg) or PGlite, schema + seed users
src/importer.js     .txt / .md / .docx → HTML
src/sanitize.js     server-side HTML sanitizing
src/schema.sql      tables
public/             frontend (plain JS + Quill 2 editor)
test/api.test.js    automated tests (node:test + supertest)
```

## Known limits

- Sign-in is mocked with demo users. There is no real authentication.
- There is no real-time co-editing. If two editors edit at once, the last save wins.
- File import creates a new document. Importing into an existing doc and attachments are not built.
