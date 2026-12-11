// Turns an uploaded file into editor-ready HTML.
// Supported: .txt, .md, .docx (max 2 MB). Anything else is rejected with a clear message.

const path = require('path');
const mammoth = require('mammoth');
const { marked } = require('marked');

const SUPPORTED = ['.txt', '.md', '.docx'];
const MAX_BYTES = 2 * 1024 * 1024;

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function textToHtml(text) {
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((para) => `<p>${escapeHtml(para).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

async function fileToHtml(originalName, buffer) {
  const ext = path.extname(originalName || '').toLowerCase();
  if (!SUPPORTED.includes(ext)) {
    const err = new Error(`Unsupported file type "${ext || 'none'}". Please upload .txt, .md or .docx.`);
    err.status = 400;
    throw err;
  }
  if (ext === '.txt') return textToHtml(buffer.toString('utf8'));
  if (ext === '.md') return marked.parse(buffer.toString('utf8'));
  // .docx
  const result = await mammoth.convertToHtml({ buffer });
  return result.value;
}

function titleFromFilename(name) {
  const base = path.basename(name || 'Imported document', path.extname(name || ''));
  return base.trim().slice(0, 120) || 'Imported document';
}

module.exports = { fileToHtml, titleFromFilename, SUPPORTED, MAX_BYTES };
