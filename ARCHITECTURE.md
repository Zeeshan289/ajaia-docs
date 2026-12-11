# Architecture Note

## Goal for the timebox
I wanted to ship a small slice that works end to end and that a reviewer can test in 2 minutes: write a doc, format it, upload a file, share it, and see the other user's view. I chose depth in **editing, sharing rules and persistence** over a long feature list.

## Stack and why

| Choice | Why | Tradeoff |
|---|---|---|
| **Node.js + Express** | Simple, fast to build, easy to read. One server serves both the API and the frontend, so there is one deploy. | Less structure than a framework like Next.js, but that is fine at this size. |
| **Plain JS frontend + Quill 2** | Quill gives solid rich text (headings, bold, lists) with no build step. Quill is served from our own server, not a CDN. | No React. The UI is small enough that plain JS stays readable. |
| **Postgres** (Neon in prod, **PGlite** locally and in tests) | Real relational data with foreign keys and constraints for sharing. PGlite runs the same Postgres SQL in-process, so local setup and tests need zero install. | Two drivers behind one small `query()` function. |
| **HTML as the stored format** | Keeps formatting exactly, and import (.md/.docx → HTML) and export are simple. | HTML must be sanitized. Every save and import goes through `sanitize-html` on the server. |
| **Mocked sign-in** (3 seeded users, signed HttpOnly cookie) | The task allows it, and it keeps the time on product logic. The cookie is HMAC-signed so the user id cannot simply be edited. | Not real security. Real auth (e.g. OAuth) is the first thing to add for production. |

## Data model

```
users(id, email, name)
documents(id, owner_id → users, title, content, source_file, created_at, updated_at)
document_shares(document_id → documents, user_id → users, role 'editor'|'viewer', PK(document_id, user_id))
```

Ownership is a column on the document, so there is always exactly one owner. Sharing is a separate table with a role. Deleting a document removes its shares (cascade).

## Access rules (`src/access.js`)
- **owner**: read, edit, rename, delete, manage sharing
- **editor**: read, edit, rename
- **viewer**: read only (the editor is disabled in the UI, and the API returns 403 on edit)
- **no access**: **404**, not 403, so other users cannot learn that a document exists

The rules are enforced on the **server** for every request. The UI only reflects them.

## Validation and errors
- Titles: trimmed, not empty, max 120 characters. Content: string, max ~1 MB, sanitized.
- Upload: only .txt/.md/.docx, max 2 MB. The limit is checked in the browser and on the server.
- All errors return JSON `{ error }` with a clear message, which the UI shows as a toast. Unknown errors are logged and return a generic 500.

## What I deprioritized (on purpose)
- **Real-time co-editing** (CRDT/OT): the biggest feature in Google Docs, but too large for this timebox. Autosave plus last-write-wins is honest and works.
- **Real authentication**: mocked, as the brief allows.
- **Comments, version history, attachments**: not built. I added Markdown export instead because it was cheap and useful.

## Next 2–4 hours
1. Version history: save a snapshot on each save, and let the user view and restore.
2. A conflict warning when someone else saved the doc while you were editing (compare `updated_at`).
3. Real auth (email magic link or Google OAuth).
4. Presence indicator ("Bob is viewing") using polling or WebSocket.
