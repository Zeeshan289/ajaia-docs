// Run with: npm test
// Uses an in-memory Postgres (PGlite), so no setup is needed.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createDb } = require('../src/db');
const { createApp } = require('../src/app');

let db, app;

async function login(email) {
  const agent = request.agent(app);
  const res = await agent.post('/api/login').send({ email });
  assert.equal(res.status, 200);
  return agent;
}

before(async () => {
  db = await createDb({ url: '' }); // in-memory
  app = createApp(db, { secret: 'test' });
});
after(async () => db.close());

test('requests without a session are rejected', async () => {
  const res = await request(app).get('/api/documents');
  assert.equal(res.status, 401);
});

test('owner can create, rename, edit and reopen a document with formatting', async () => {
  const alice = await login('alice@ajaia.test');
  const created = await alice.post('/api/documents').send({ title: 'Plan' });
  assert.equal(created.status, 201);

  const html = '<h1>Q1 Plan</h1><p><strong>Bold</strong> <em>italic</em> <u>under</u></p><ol><li data-list="bullet">one</li></ol>';
  await alice.patch(`/api/documents/${created.body.id}`).send({ title: 'Q1 Plan', content: html }).expect(200);

  const reopened = await alice.get(`/api/documents/${created.body.id}`).expect(200);
  assert.equal(reopened.body.title, 'Q1 Plan');
  assert.equal(reopened.body.role, 'owner');
  assert.match(reopened.body.content, /<h1>Q1 Plan<\/h1>/);
  assert.match(reopened.body.content, /<strong>Bold<\/strong>/);
  assert.match(reopened.body.content, /data-list="bullet"/);
});

test('stored HTML is sanitized (no scripts or event handlers)', async () => {
  const alice = await login('alice@ajaia.test');
  const { body } = await alice.post('/api/documents').send({});
  await alice.patch(`/api/documents/${body.id}`)
    .send({ content: '<p onclick="steal()">hi</p><script>alert(1)</script>' }).expect(200);
  const doc = await alice.get(`/api/documents/${body.id}`);
  assert.equal(doc.body.content, '<p>hi</p>');
});

test('sharing: viewer can read but not edit, stranger cannot see it, editor can edit', async () => {
  const alice = await login('alice@ajaia.test');
  const bob = await login('bob@ajaia.test');
  const carol = await login('carol@ajaia.test');

  const { body: doc } = await alice.post('/api/documents').send({ title: 'Shared spec' });

  // Before sharing, Bob cannot see it (404, not 403, so existence is not leaked)
  await bob.get(`/api/documents/${doc.id}`).expect(404);

  // Share with Bob as viewer
  await alice.post(`/api/documents/${doc.id}/shares`).send({ email: 'bob@ajaia.test', role: 'viewer' }).expect(201);
  const bobView = await bob.get(`/api/documents/${doc.id}`).expect(200);
  assert.equal(bobView.body.role, 'viewer');
  await bob.patch(`/api/documents/${doc.id}`).send({ content: '<p>hack</p>' }).expect(403);

  // Bob sees it under "shared with me", not "owned"
  const bobList = await bob.get('/api/documents').expect(200);
  assert.ok(bobList.body.shared.some((d) => d.id === doc.id));
  assert.ok(!bobList.body.owned.some((d) => d.id === doc.id));

  // Non-owners cannot share
  await bob.post(`/api/documents/${doc.id}/shares`).send({ email: 'carol@ajaia.test' }).expect(403);
  await carol.get(`/api/documents/${doc.id}`).expect(404);

  // Upgrade Bob to editor -> can edit
  await alice.post(`/api/documents/${doc.id}/shares`).send({ email: 'bob@ajaia.test', role: 'editor' }).expect(201);
  await bob.patch(`/api/documents/${doc.id}`).send({ content: '<p>edited by bob</p>' }).expect(200);

  // Revoke -> gone again
  const [{ id: bobId }] = await db.query("SELECT id FROM users WHERE email = 'bob@ajaia.test'");
  await alice.delete(`/api/documents/${doc.id}/shares/${bobId}`).expect(200);
  await bob.get(`/api/documents/${doc.id}`).expect(404);
});

test('import: .md becomes a formatted document, unsupported types are rejected', async () => {
  const alice = await login('alice@ajaia.test');
  const res = await alice.post('/api/documents/import')
    .attach('file', Buffer.from('# Meeting notes\n\n- item one\n- **item two**'), 'notes.md')
    .expect(201);
  assert.equal(res.body.title, 'notes');
  const doc = await alice.get(`/api/documents/${res.body.id}`);
  assert.match(doc.body.content, /<h1>Meeting notes<\/h1>/);
  assert.match(doc.body.content, /<strong>item two<\/strong>/);

  const bad = await alice.post('/api/documents/import')
    .attach('file', Buffer.from('x'), 'virus.exe').expect(400);
  assert.match(bad.body.error, /Unsupported file type/);
});

test('validation: empty title and bad ids are rejected', async () => {
  const alice = await login('alice@ajaia.test');
  const { body } = await alice.post('/api/documents').send({});
  await alice.patch(`/api/documents/${body.id}`).send({ title: '   ' }).expect(400);
  await alice.get('/api/documents/abc').expect(400);
});
