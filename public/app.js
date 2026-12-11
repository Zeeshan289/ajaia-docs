// Ajaia Docs frontend: plain JS, hash routing (#/ and #/doc/:id), Quill 2 editor.
const $ = (id) => document.getElementById(id);
const state = { me: null, doc: null, quill: null, saveTimer: null, dirty: false };

// ---------- helpers ----------
async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: opts.body instanceof FormData ? {} : { 'Content-Type': 'application/json' },
    body: opts.body instanceof FormData ? opts.body : opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function toast(msg, isError = false) {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'toast' + (isError ? ' err' : '');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add('hidden'), 3000);
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function timeAgo(iso) {
  const s = Math.floor((Date.now() - new Date(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
}

function show(view) {
  ['loginView', 'listView', 'editorView'].forEach((v) => $(v).classList.toggle('hidden', v !== view));
}

// ---------- auth ----------
async function renderLogin() {
  show('loginView');
  $('userbox').classList.add('hidden');
  const users = await api('/api/users');
  $('userList').innerHTML = users.map((u) =>
    `<button class="user-option" data-email="${esc(u.email)}">${esc(u.name)}<small>${esc(u.email)}</small></button>`).join('');
}

$('userList').addEventListener('click', async (e) => {
  const btn = e.target.closest('.user-option');
  if (!btn) return;
  try {
    state.me = await api('/api/login', { method: 'POST', body: { email: btn.dataset.email } });
    location.hash = '#/';
    route();
  } catch (err) { toast(err.message, true); }
});

$('logoutBtn').addEventListener('click', async () => {
  await flushSave();
  await api('/api/logout', { method: 'POST' });
  state.me = null;
  location.hash = '#/';
  route();
});

// ---------- document list ----------
async function renderList() {
  show('listView');
  const { owned, shared } = await api('/api/documents');
  $('ownedList').innerHTML = owned.length
    ? owned.map((d) => `<a class="doc-card" href="#/doc/${d.id}">
        <div class="t">${esc(d.title)}</div>
        <div class="m">Edited ${timeAgo(d.updated_at)}${d.share_count ? ` · Shared with ${d.share_count}` : ''}</div></a>`).join('')
    : '<p class="empty">No documents yet. Create one or upload a file.</p>';
  $('sharedList').innerHTML = shared.length
    ? shared.map((d) => `<a class="doc-card" href="#/doc/${d.id}">
        <div class="t">${esc(d.title)}</div>
        <div class="m">From ${esc(d.owner_name)} · <span class="badge ${d.role}">${d.role === 'editor' ? 'Can edit' : 'View only'}</span></div>
        <div class="m">Edited ${timeAgo(d.updated_at)}</div></a>`).join('')
    : '<p class="empty">Nothing has been shared with you yet.</p>';
}

$('newDocBtn').addEventListener('click', async () => {
  try {
    const doc = await api('/api/documents', { method: 'POST', body: {} });
    location.hash = `#/doc/${doc.id}`;
  } catch (err) { toast(err.message, true); }
});

$('importInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (!/\.(txt|md|docx)$/i.test(file.name)) return toast('Please upload a .txt, .md or .docx file.', true);
  if (file.size > 2 * 1024 * 1024) return toast('File is too large (max 2 MB).', true);
  const fd = new FormData();
  fd.append('file', file);
  try {
    toast('Importing…');
    const doc = await api('/api/documents/import', { method: 'POST', body: fd });
    toast(`Imported "${doc.title}"`);
    location.hash = `#/doc/${doc.id}`;
  } catch (err) { toast(err.message, true); }
});

// ---------- editor ----------
function ensureQuill() {
  if (state.quill) return state.quill;
  state.quill = new Quill('#editor', {
    theme: 'snow',
    placeholder: 'Start writing…',
    modules: {
      toolbar: [
        [{ header: [1, 2, 3, false] }],
        ['bold', 'italic', 'underline', 'strike'],
        [{ list: 'ordered' }, { list: 'bullet' }],
        ['blockquote', 'link'],
        ['clean'],
      ],
    },
  });
  state.quill.on('text-change', (delta, old, source) => {
    if (source !== 'user') return;
    scheduleSave();
  });
  return state.quill;
}

function setStatus(text) { $('saveStatus').textContent = text; }

function scheduleSave() {
  state.dirty = true;
  setStatus('Unsaved changes…');
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(flushSave, 800);
}

async function flushSave() {
  clearTimeout(state.saveTimer);
  if (!state.dirty || !state.doc) return;
  state.dirty = false;
  setStatus('Saving…');
  try {
    await api(`/api/documents/${state.doc.id}`, { method: 'PATCH', body: { content: state.quill.root.innerHTML } });
    setStatus('All changes saved');
  } catch (err) {
    state.dirty = true;
    setStatus('Not saved');
    toast(err.message, true);
  }
}

async function renderEditor(id) {
  show('editorView');
  const quill = ensureQuill();
  let doc;
  try {
    doc = await api(`/api/documents/${id}`);
  } catch (err) {
    toast(err.message, true);
    location.hash = '#/';
    return;
  }
  state.doc = doc;
  state.dirty = false;

  $('titleInput').value = doc.title;
  quill.setContents(quill.clipboard.convert({ html: doc.content || '' }), 'silent');
  quill.history.clear();

  const canEdit = doc.role === 'owner' || doc.role === 'editor';
  quill.enable(canEdit);
  document.querySelector('.ql-toolbar').classList.toggle('hidden', !canEdit);
  $('titleInput').disabled = !canEdit;

  const labels = { owner: 'Owner', editor: 'Can edit', viewer: 'View only' };
  $('roleBadge').textContent = labels[doc.role];
  $('roleBadge').className = `badge ${doc.role}`;
  $('shareBtn').classList.toggle('hidden', doc.role !== 'owner');
  $('deleteBtn').classList.toggle('hidden', doc.role !== 'owner');
  $('docMeta').textContent = [
    doc.role !== 'owner' ? `Owned by ${doc.owner_name}` : null,
    doc.source_file ? `Imported from ${doc.source_file}` : null,
    `Last edited ${timeAgo(doc.updated_at)}`,
  ].filter(Boolean).join(' · ');
  setStatus(canEdit ? 'All changes saved' : '');
  if (canEdit && !doc.content) quill.focus();
}

async function saveTitle() {
  const title = $('titleInput').value.trim();
  if (!state.doc || title === state.doc.title) return;
  if (!title) { $('titleInput').value = state.doc.title; return toast('Title cannot be empty.', true); }
  try {
    await api(`/api/documents/${state.doc.id}`, { method: 'PATCH', body: { title } });
    state.doc.title = title;
    setStatus('Renamed');
  } catch (err) { toast(err.message, true); $('titleInput').value = state.doc.title; }
}
$('titleInput').addEventListener('blur', saveTitle);
$('titleInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });

$('deleteBtn').addEventListener('click', async () => {
  if (!confirm(`Delete "${state.doc.title}"? This cannot be undone.`)) return;
  try {
    await api(`/api/documents/${state.doc.id}`, { method: 'DELETE' });
    state.doc = null;
    toast('Document deleted');
    location.hash = '#/';
  } catch (err) { toast(err.message, true); }
});

// ---------- export to Markdown (stretch) ----------
function htmlToMarkdown(root) {
  const inline = (node) => [...node.childNodes].map((n) => {
    if (n.nodeType === 3) return n.textContent;
    if (n.nodeType !== 1 || n.classList.contains('ql-ui')) return '';
    const t = inline(n);
    switch (n.tagName) {
      case 'STRONG': case 'B': return t ? `**${t}**` : '';
      case 'EM': case 'I': return t ? `*${t}*` : '';
      case 'S': return t ? `~~${t}~~` : '';
      case 'U': return t;
      case 'A': return `[${t}](${n.getAttribute('href')})`;
      case 'BR': return '\n';
      default: return t;
    }
  }).join('');
  const out = [];
  for (const el of root.children) {
    const tag = el.tagName;
    if (/^H[1-3]$/.test(tag)) out.push('#'.repeat(+tag[1]) + ' ' + inline(el));
    else if (tag === 'OL' || tag === 'UL') {
      let n = 0;
      for (const li of el.children) {
        const bullet = (li.dataset.list || (tag === 'UL' ? 'bullet' : 'ordered')) === 'bullet';
        out.push((bullet ? '- ' : `${++n}. `) + inline(li));
      }
    } else if (tag === 'BLOCKQUOTE') out.push('> ' + inline(el));
    else out.push(inline(el));
  }
  return out.join('\n\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

$('exportBtn').addEventListener('click', () => {
  const md = htmlToMarkdown(state.quill.root);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
  a.download = `${state.doc.title.replace(/[^\w\- ]+/g, '').trim() || 'document'}.md`;
  a.click();
  URL.revokeObjectURL(a.href);
});

// ---------- sharing ----------
async function renderShareDialog() {
  const users = await api('/api/users');
  const sharedIds = new Set(state.doc.shares.map((s) => s.user_id));
  const options = users.filter((u) => u.id !== state.me.id && !sharedIds.has(u.id));
  $('shareEmail').innerHTML = options.length
    ? options.map((u) => `<option value="${esc(u.email)}">${esc(u.name)} (${esc(u.email)})</option>`).join('')
    : '<option value="">Everyone already has access</option>';
  $('shareAddBtn').disabled = !options.length;
  $('shareList').innerHTML = `<li><span>${esc(state.me.name)} (you)</span><span class="badge owner">Owner</span></li>` +
    state.doc.shares.map((s) => `<li><span>${esc(s.name)} <span class="muted small">${esc(s.email)}</span></span>
      <span><span class="badge ${s.role}">${s.role === 'editor' ? 'Can edit' : 'Can view'}</span>
      <button type="button" class="btn ghost small" data-remove="${s.user_id}">Remove</button></span></li>`).join('');
  $('shareError').textContent = '';
}

$('shareBtn').addEventListener('click', async () => {
  await renderShareDialog();
  $('shareDialog').showModal();
});

$('shareAddBtn').addEventListener('click', async () => {
  try {
    const share = await api(`/api/documents/${state.doc.id}/shares`, {
      method: 'POST', body: { email: $('shareEmail').value, role: $('shareRole').value },
    });
    state.doc.shares.push(share);
    await renderShareDialog();
    toast(`Shared with ${share.name}`);
  } catch (err) { $('shareError').textContent = err.message; }
});

$('shareList').addEventListener('click', async (e) => {
  const id = e.target.dataset.remove;
  if (!id) return;
  try {
    await api(`/api/documents/${state.doc.id}/shares/${id}`, { method: 'DELETE' });
    state.doc.shares = state.doc.shares.filter((s) => String(s.user_id) !== id);
    await renderShareDialog();
  } catch (err) { $('shareError').textContent = err.message; }
});

// ---------- router ----------
async function route() {
  await flushSave();
  if (!state.me) {
    try { state.me = await api('/api/me'); } catch { return renderLogin(); }
  }
  $('userbox').classList.remove('hidden');
  $('userName').textContent = `${state.me.name} (${state.me.email})`;
  const m = location.hash.match(/^#\/doc\/(\d+)/);
  if (m) return renderEditor(m[1]);
  state.doc = null;
  return renderList();
}

window.addEventListener('hashchange', route);
window.addEventListener('beforeunload', (e) => { if (state.dirty) { flushSave(); e.preventDefault(); } });
route();
