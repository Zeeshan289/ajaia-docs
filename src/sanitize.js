// All document HTML is sanitized on the server before it is stored,
// so a crafted request cannot save scripts or event handlers.
const sanitizeHtml = require('sanitize-html');

const OPTIONS = {
  allowedTags: ['p', 'br', 'h1', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'u', 's',
    'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'a', 'span'],
  allowedAttributes: {
    a: ['href', 'target', 'rel'],
    li: ['data-list', 'class'],   // Quill 2 marks bullet/ordered items with data-list
    p: ['class'],
    h1: ['class'], h2: ['class'], h3: ['class'],
    span: ['class'],
  },
  allowedClasses: {
    '*': [/^ql-indent-\d$/, /^ql-align-(center|right|justify)$/, 'ql-ui'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
};

function cleanHtml(html) {
  return sanitizeHtml(String(html || ''), OPTIONS);
}

module.exports = { cleanHtml };
