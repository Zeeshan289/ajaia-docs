// Access rules in one place, so they are easy to read and to test.
//   owner  -> read, edit, rename, delete, manage sharing
//   editor -> read, edit, rename
//   viewer -> read only
//   none   -> 404 (we do not reveal that the document exists)

async function getRole(db, docId, userId) {
  const rows = await db.query(
    `SELECT d.owner_id, s.role AS share_role
       FROM documents d
       LEFT JOIN document_shares s ON s.document_id = d.id AND s.user_id = $2
      WHERE d.id = $1`,
    [docId, userId]
  );
  if (!rows.length) return null;
  if (rows[0].owner_id === userId) return 'owner';
  return rows[0].share_role || null;
}

const can = {
  read: (role) => ['owner', 'editor', 'viewer'].includes(role),
  edit: (role) => ['owner', 'editor'].includes(role),
  manage: (role) => role === 'owner',
};

module.exports = { getRole, can };
