const express = require('express');
const crypto = require('crypto');
const path = require('path');
const multer = require('multer');
const { getRole, can } = require('./access');
const { cleanHtml } = require('./sanitize');
const { fileToHtml, titleFromFilename, MAX_BYTES } = require('./importer');

const MAX_TITLE = 120;
const MAX_CONTENT = 1_000_000; // ~1 MB of HTML per document

function createApp(db, { secret = process.env.SESSION_SECRET || 'dev-secret-change-me' } = {}) {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(express.static(path.join(__dirname, '..', 'public')));
  // Serve the editor library from our own server (no third-party CDN needed)
  app.use('/vendor/quill', express.static(path.join(__dirname, '..', 'node_modules', 'quill', 'dist')));

  // ---------- Mock auth: signed cookie holding the user id ----------
  const sign = (v) => `${v}.${crypto.createHmac('sha256', secret).update(String(v)).digest('hex').slice(0, 32)}`;
  const unsign = (s) => {
    if (!s || !s.includes('.')) return null;
    const v = s.slice(0, s.lastIndexOf('.'));
    return sign(v) === s ? v : null;
  };
  const readCookie = (req, name) => {
    const m = (req.headers.cookie || '').split(';').map((c) => c.trim()).find((c) => c.startsWith(name + '='));
    return m ? decodeURIComponent(m.slice(name.length + 1)) : null;
  };

  async function auth(req, res, next) {
    const uid = Number(unsign(readCookie(req, 'session')));
    if (!uid) return res.status(401).json({ error: 'Please sign in.' });
    const [user] = await db.query('SELECT id, email, name FROM users WHERE id = $1', [uid]);
    if (!user) return res.status(401).json({ error: 'Please sign in.' });
    req.user = user;
    next();
  }

  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  function parseId(req, res) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid document id.' });
      return null;
    }
    return id;
  }

  // ---------- Auth routes ----------
  app.get('/api/users', wrap(async (req, res) => {
    res.json(await db.query('SELECT id, email, name FROM users ORDER BY id'));
  }));

  app.post('/api/login', wrap(async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const [user] = await db.query('SELECT id, email, name FROM users WHERE email = $1', [email]);
    if (!user) return res.status(404).json({ error: 'No account with that email. Use one of the demo users.' });
    res.setHeader('Set-Cookie', `session=${encodeURIComponent(sign(user.id))}; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800`);
    res.json(user);
  }));

  app.post('/api/logout', (req, res) => {
    res.setHeader('Set-Cookie', 'session=; HttpOnly; Path=/; Max-Age=0');
    res.json({ ok: true });
  });

  app.get('/api/me', auth, (req, res) => res.json(req.user));

  // ---------- Documents ----------
  app.get('/api/documents', auth, wrap(async (req, res) => {
    const owned = await db.query(
      `SELECT d.id, d.title, d.updated_at,
              (SELECT COUNT(*)::int FROM document_shares s WHERE s.document_id = d.id) AS share_count
         FROM documents d WHERE d.owner_id = $1 ORDER BY d.updated_at DESC`,
      [req.user.id]
    );
    const shared = await db.query(
      `SELECT d.id, d.title, d.updated_at, s.role, u.name AS owner_name, u.email AS owner_email
         FROM document_shares s
         JOIN documents d ON d.id = s.document_id
         JOIN users u ON u.id = d.owner_id
        WHERE s.user_id = $1 ORDER BY d.updated_at DESC`,
      [req.user.id]
    );
    res.json({ owned, shared });
  }));

  app.post('/api/documents', auth, wrap(async (req, res) => {
    const title = String(req.body?.title || 'Untitled document').trim().slice(0, MAX_TITLE) || 'Untitled document';
    const [doc] = await db.query(
      'INSERT INTO documents (owner_id, title) VALUES ($1, $2) RETURNING id, title, content, updated_at',
      [req.user.id, title]
    );
    res.status(201).json({ ...doc, role: 'owner' });
  }));

  app.get('/api/documents/:id', auth, wrap(async (req, res) => {
    const id = parseId(req, res); if (!id) return;
    const role = await getRole(db, id, req.user.id);
    if (!can.read(role)) return res.status(404).json({ error: 'Document not found.' });
    const [doc] = await db.query(
      `SELECT d.id, d.title, d.content, d.source_file, d.updated_at, u.name AS owner_name, u.email AS owner_email
         FROM documents d JOIN users u ON u.id = d.owner_id WHERE d.id = $1`, [id]
    );
    let shares = [];
    if (can.manage(role)) {
      shares = await db.query(
        `SELECT u.id AS user_id, u.email, u.name, s.role FROM document_shares s
           JOIN users u ON u.id = s.user_id WHERE s.document_id = $1 ORDER BY u.name`, [id]
      );
    }
    res.json({ ...doc, role, shares });
  }));

  app.patch('/api/documents/:id', auth, wrap(async (req, res) => {
    const id = parseId(req, res); if (!id) return;
    const role = await getRole(db, id, req.user.id);
    if (!can.read(role)) return res.status(404).json({ error: 'Document not found.' });
    if (!can.edit(role)) return res.status(403).json({ error: 'You have view-only access to this document.' });

    const { title, content } = req.body || {};
    if (title === undefined && content === undefined) {
      return res.status(400).json({ error: 'Nothing to update.' });
    }
    if (title !== undefined) {
      const t = String(title).trim();
      if (!t) return res.status(400).json({ error: 'Title cannot be empty.' });
      if (t.length > MAX_TITLE) return res.status(400).json({ error: `Title must be ${MAX_TITLE} characters or less.` });
      await db.query('UPDATE documents SET title = $1, updated_at = NOW() WHERE id = $2', [t, id]);
    }
    if (content !== undefined) {
      if (typeof content !== 'string') return res.status(400).json({ error: 'Content must be a string.' });
      if (content.length > MAX_CONTENT) return res.status(413).json({ error: 'Document is too large.' });
      await db.query('UPDATE documents SET content = $1, updated_at = NOW() WHERE id = $2', [cleanHtml(content), id]);
    }
    const [doc] = await db.query('SELECT id, title, updated_at FROM documents WHERE id = $1', [id]);
    res.json(doc);
  }));

  app.delete('/api/documents/:id', auth, wrap(async (req, res) => {
    const id = parseId(req, res); if (!id) return;
    const role = await getRole(db, id, req.user.id);
    if (!can.read(role)) return res.status(404).json({ error: 'Document not found.' });
    if (!can.manage(role)) return res.status(403).json({ error: 'Only the owner can delete this document.' });
    await db.query('DELETE FROM documents WHERE id = $1', [id]);
    res.json({ ok: true });
  }));

  // ---------- Sharing ----------
  app.post('/api/documents/:id/shares', auth, wrap(async (req, res) => {
    const id = parseId(req, res); if (!id) return;
    const role = await getRole(db, id, req.user.id);
    if (!can.read(role)) return res.status(404).json({ error: 'Document not found.' });
    if (!can.manage(role)) return res.status(403).json({ error: 'Only the owner can share this document.' });

    const email = String(req.body?.email || '').trim().toLowerCase();
    const shareRole = req.body?.role || 'editor';
    if (!['editor', 'viewer'].includes(shareRole)) return res.status(400).json({ error: 'Role must be editor or viewer.' });
    const [target] = await db.query('SELECT id, email, name FROM users WHERE email = $1', [email]);
    if (!target) return res.status(404).json({ error: 'No user with that email.' });
    if (target.id === req.user.id) return res.status(400).json({ error: 'You already own this document.' });

    await db.query(
      `INSERT INTO document_shares (document_id, user_id, role) VALUES ($1, $2, $3)
       ON CONFLICT (document_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
      [id, target.id, shareRole]
    );
    res.status(201).json({ user_id: target.id, email: target.email, name: target.name, role: shareRole });
  }));

  app.delete('/api/documents/:id/shares/:userId', auth, wrap(async (req, res) => {
    const id = parseId(req, res); if (!id) return;
    const role = await getRole(db, id, req.user.id);
    if (!can.read(role)) return res.status(404).json({ error: 'Document not found.' });
    if (!can.manage(role)) return res.status(403).json({ error: 'Only the owner can change sharing.' });
    await db.query('DELETE FROM document_shares WHERE document_id = $1 AND user_id = $2', [id, Number(req.params.userId)]);
    res.json({ ok: true });
  }));

  // ---------- File import ----------
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES } });

  app.post('/api/documents/import', auth, (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        const msg = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (max 2 MB).' : 'Upload failed.';
        return res.status(400).json({ error: msg });
      }
      next();
    });
  }, wrap(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Please choose a file to upload.' });
    const html = cleanHtml(await fileToHtml(req.file.originalname, req.file.buffer));
    const title = titleFromFilename(req.file.originalname);
    const [doc] = await db.query(
      `INSERT INTO documents (owner_id, title, content, source_file) VALUES ($1, $2, $3, $4)
       RETURNING id, title, updated_at`,
      [req.user.id, title, html, req.file.originalname]
    );
    res.status(201).json({ ...doc, role: 'owner' });
  }));

  // ---------- Errors ----------
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

  return app;
}

module.exports = { createApp };
