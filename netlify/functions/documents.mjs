// netlify/functions/documents.mjs
// ════════════════════════════════════════════════════════════════════════════
// Documents capability — CRUD + bidirectional links + versioning + visibility,
// with presigned direct-to-bucket uploads/downloads on CLOUDFLARE R2.
//
// WHY PRESIGNED URLS: Netlify Functions cap the request/response body at ~6 MB.
// The spec allows files up to 50 MB, so blob bytes must NOT pass through this
// function. The browser PUTs bytes straight to R2 using a short-lived presigned
// URL this function mints, then POSTs only metadata back here. Downloads/
// previews are short-lived presigned GET URLs (R2 egress is free).
//
// This function still runs on Netlify exactly as your others do — R2 is only
// the object store the bytes live in. @aws-sdk/client-s3 is just the standard
// S3-API client library; R2 speaks the S3 API. No AWS account/service involved.
//
// REQUIRED ENV (Netlify UI):
//   R2_ENDPOINT           https://<ACCOUNT_ID>.r2.cloudflarestorage.com
//   R2_BUCKET             your bucket name
//   R2_ACCESS_KEY_ID      from an R2 API token
//   R2_SECRET_ACCESS_KEY  from an R2 API token
//
// DEPENDENCIES: npm i @aws-sdk/client-s3 @aws-sdk/s3-request-presigner
//
// R2 NOTES baked into the client below:
//   • region is hardcoded 'auto' — R2 ignores region but the SDK requires one.
//   • forcePathStyle: true — required for the R2 account endpoint.
//   • requestChecksumCalculation/responseChecksumValidation: 'WHEN_REQUIRED' —
//     aws-sdk-js >= 3.729 adds default CRC checksums that aren't part of the
//     signed presigned URL, which makes R2 reject the PUT ("headers not
//     signed"). WHEN_REQUIRED turns that off. Without it, uploads fail.
//
// CONTRACT ASSUMPTIONS (correct me if your real files differ):
//   • verifyAuth(event) → { userId, orgId, userRole, managedReps, userName?, error?, status? }
//   • serverErrorBody(err, label) + allowOrigin(event) live in ./_lib.mjs
//   • db from ../../db/index.js ; tables from ../../db/schema.js
// ════════════════════════════════════════════════════════════════════════════

import { db } from '../../db/index.js';
import { documents, documentLinks, documentVersions, users, accounts, contacts, opportunities, tasks, activities } from '../../db/schema.js';
import { eq, and, inArray, desc } from 'drizzle-orm';
import { verifyAuth, requireWrite } from './auth.mjs';
import { isRecordId, fitRefusal } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
import { serverErrorBody, allowOrigin, auditAs, getCallerName, getCallerId } from './_lib.mjs';
import { faultOf } from './_faults.mjs';
import { ownIdTaken } from './_lib.mjs';   // a create's taken id, this org's (state §0.261)
import { fitColumn } from '../../src/utils/columnFit.js';   // text the app builds, cut to its column (state §0.335)
import { isAdmin, crmReadScope, dealVisibleTo } from '../../src/utils/roles.js';
import { dealReadContext } from './_dealAccess.mjs';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

// ─── Config ──────────────────────────────────────────────────────────────────
const MAX_SIZE_KB = 50 * 1024; // 50 MB
const ALLOWED_EXT = new Set([
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'csv', 'txt',
]);
// What each type is served and stored as (state §0.393): by the file's own ending, never the type a request names — a page
// stored as x.pdf would open as one.
const TYPE_OF = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  csv: 'text/csv', txt: 'text/plain',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const typeOf = (ext) => TYPE_OF[ext] || 'application/octet-stream';
// And back, for a file whose key lost its ending; never from vnd.ms-excel, which is what Windows calls a .csv.
const EXT_OF = Object.fromEntries(Object.entries({ ...TYPE_OF, xls: null }).filter(([, type]) => type).reverse().map(([ext, type]) => [type, ext]));
const PUT_TTL = 600; // presigned upload URL lifetime (s)
const GET_TTL = 300; // presigned download URL lifetime (s)
const RECORD_TYPES = new Set(['account', 'contact', 'opportunity', 'task', 'activity']);

// ─── Cloudflare R2 client (S3 API) ───────────────────────────────────────────
let _r2;
function r2() {
  if (_r2) return _r2;
  _r2 = new S3Client({
    region: 'auto',
    endpoint: process.env.R2_ENDPOINT,
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',  // see R2 NOTES above — required
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    },
  });
  return _r2;
}
const BUCKET = () => process.env.R2_BUCKET;

// ─── Helpers ─────────────────────────────────────────────────────────────────
const extOf = (filename = '') => (filename.split('.').pop() || '').toLowerCase();
const safeName = (s = '') => s.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 180);

// Blob key is namespaced by orgId FIRST — so even a leaked/forged key can never
// reach another tenant's bytes; every mutation re-checks the key it is given.
// The file's ending is kept whatever the name's length: the key is where a version's type is read (state §0.393).
const buildKey = (orgId, docId, v, filename) => {
  const ext = extOf(filename);
  return `${orgId}/${docId}/v${v}/${safeName(filename.slice(0, -(ext.length + 1))).slice(0, 170)}.${ext}`;
};
// A stored file's ending: its key's. A name 180 long was cut before §0.393, its ending with it (.docx to .doc): that one's is
// the type its version was stored as, else the document's.
const fileExt = (key, fallback, storedAs) => {
  const ext = extOf(key || '');
  const cut = String(key || '').split('/').pop().length >= 180;
  return ALLOWED_EXT.has(ext) && !cut ? ext : (EXT_OF[storedAs] || fallback || '');
};
// The key must be one upload-url could have issued — buildKey's exact shape, for
// this org, this document and this version — never a client's own path under
// the prefix (state §0.166: the check took any key below it).
const KEY_SHAPE = /^[^/]+\/[^/]+\/v\d+\/[A-Za-z0-9._-]+$/;
const keyIs = (key, orgId, docId, v) =>
  typeof key === 'string' && key.startsWith(`${orgId}/${docId}/v${v}/`) && KEY_SHAPE.test(key);

// A document's own id is part of its files' key: letters, digits, _ and - alone, as the app makes one (state §0.419). A list, or
// an id holding a slash, named another document's file — an upload address over it.
const isDocId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id);
// The size the caller states: whole kilobytes up to the limit, none read as 0. The limit was asked of the upload address alone,
// and a size that was no number passed it.
const statedSize = (kb) => kb ?? 0;
const sizeRefusal = (kb, headers) => {
  const size = statedSize(kb);
  if (!Number.isInteger(size) || size < 0) return { statusCode: 400, headers, body: JSON.stringify({ error: 'File size must be a whole number.', field: 'sizeKb' }) };
  return size > MAX_SIZE_KB ? { statusCode: 413, headers, body: JSON.stringify({ error: 'File exceeds the 50 MB limit' }) } : null;
};
// A version's number as asked for: a whole number from 1, or 0 — which no version has, so it is "Version not found".
const versionOf = (v) => (/^[1-9][0-9]{0,8}$/.test(String(v)) ? Number(v) : 0);

async function presignPut(key) {
  return getSignedUrl(r2(), new PutObjectCommand({ Bucket: BUCKET(), Key: key, ContentType: typeOf(extOf(key)) }), { expiresIn: PUT_TTL });
}
// The type is said on the way out too, so a file stored under another before §0.393 is served by its ending.
async function presignGet(key, name, ext, disposition = 'attachment') {
  const cd = `${disposition}; filename="${safeName(name)}.${ext || 'bin'}"`;
  return getSignedUrl(r2(), new GetObjectCommand({ Bucket: BUCKET(), Key: key, ResponseContentDisposition: cd, ResponseContentType: typeOf(ext) }), { expiresIn: GET_TTL });
}

// Visibility: a doc is visible to a requester when it's team-wide, owned by
// them, or 'specific' and lists them. Visibility is a property of the DOCUMENT
// and is independent of who can see a linked record — a Private file stays
// private even on a shared Account. (No admin bypass by default; flip here if
// you want admins to see everything for governance.)
//
// The viewer is who asks (state §0.183): their Clerk id — a document's owner is stored
// by it — their role, and their app id (users.id), which a Specific document lists the
// people it is shared with by: the roster's id, the one the picker offers.
function canSee(doc, viewer) {
  if (doc.visibilityKind === 'team') return true;
  if (doc.ownerId && doc.ownerId === viewer.userId) return true;
  if (doc.visibilityKind === 'specific') {
    const ids = Array.isArray(doc.visibilityUserIds) ? doc.visibilityUserIds : [];
    return !!viewer.appId && ids.includes(viewer.appId);
  }
  return false; // 'private' and not owner
}

// Who may change who sees a document, or delete it (state §0.183; Jeff: "Owner or an
// Admin"): its owner, or an Admin — one who can see it, since every write reads the
// document through writableDoc first. Anyone else who can see it may still change its
// name, category and description, its links and its versions.
const mayManage = (doc, viewer) => (!!doc.ownerId && doc.ownerId === viewer.userId) || isAdmin(viewer.userRole);

// The document a write acts on — in this org, and only when the caller may see it
// (state §0.182). Every read asked canSee; no write did, so a document a user could not
// see could still be changed, versioned, restored, linked, unlinked or deleted by its id.
// Returns { doc }, or { refusal } — the answer to send, in the reads' own words.
async function writableDoc(id, orgId, viewer, headers, missing = 'Not found') {
  if (!id) return { refusal: { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) } };
  const [doc] = await db.select().from(documents)
    .where(and(eq(documents.id, id), eq(documents.orgId, orgId)));
  if (!doc) return { refusal: { statusCode: 404, headers, body: JSON.stringify({ error: missing }) } };
  if (!canSee(doc, viewer)) return { refusal: { statusCode: 403, headers, body: JSON.stringify({ error: 'Forbidden' }) } };
  return { doc };
}

// Whom a document is shown to besides its owner (state §0.183): for 'specific', the people
// it names — this org's members, by their app id, at least one; for 'private' and 'team',
// no one listed. The list was taken unchecked, and no screen could fill it (§0.182 found
// (b)), so a Specific document was its owner's alone.
const VISIBILITY_KINDS = new Set(['private', 'team', 'specific']);
async function whoMaySee(orgId, kind, ids, headers) {
  const refuse = (error) => ({ refusal: { statusCode: 400, headers, body: JSON.stringify({ error }) } });
  if (!VISIBILITY_KINDS.has(kind)) return refuse('Unknown visibility.');
  if (kind !== 'specific') return { ids: [] };
  const wanted = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter(Boolean))];
  if (!wanted.length) return refuse('Choose at least one person to share it with.');
  const found = await db.select({ id: users.id }).from(users)
    .where(and(eq(users.orgId, orgId), inArray(users.id, wanted)));
  if (found.length !== wanted.length) return refuse('Choose people from this organization.');
  return { ids: wanted };
}

// The records a document is linked to (state §0.183): each one of this org's that the
// caller can see — the read rule of its own list: a deal by dealVisibleTo, the others by
// crmReadScope (a rep's own and the unassigned) — and stored under its own name. A link
// took the record id, name and line the browser sent, unchecked (§0.182 found (d)). A
// record that is not there and one the caller cannot see answer alike: 404.
const LINKABLE = {
  account:     { table: accounts,      name: (r) => r.name },
  contact:     { table: contacts,      name: (r) => `${r.firstName || ''} ${r.lastName || ''}`.trim() },
  opportunity: { table: opportunities, name: (r) => r.opportunityName || r.account },
  task:        { table: tasks,         name: (r) => r.title },
  activity:    { table: activities,    name: (r) => r.subject || r.type },
};
async function resolveLinks(auth, viewer, links, headers) {
  const notFound = { refusal: { statusCode: 404, headers, body: JSON.stringify({ error: 'A record to link was not found.' }) } };
  const rows = [];
  let dealCtx = null;
  for (const l of Array.isArray(links) ? links : []) {
    const type = l && l.type;
    const recordId = l ? String(l.recordId || l.id || '') : '';
    if (!RECORD_TYPES.has(type) || !recordId) return { refusal: { statusCode: 400, headers, body: JSON.stringify({ error: 'A link needs a record type and id.' }) } };
    const { table, name } = LINKABLE[type];
    const [row] = await db.select().from(table).where(and(eq(table.id, recordId), eq(table.orgId, auth.orgId)));
    if (!row) return notFound;
    let visible;
    if (type === 'opportunity') {
      dealCtx = dealCtx || await dealReadContext(auth);
      visible = dealVisibleTo(row, dealCtx);
    } else {
      const scope = crmReadScope(auth.userRole);
      visible = scope === 'all' || (scope === 'own' && (!row.ownerId || row.ownerId === viewer.appId));
    }
    if (!visible) return notFound;
    rows.push({ type, recordId, name: name(row) || null, sub: null });
  }
  return { rows };
}

// A document as a screen is given it: where its file is kept is the server's own (state §0.393) — a file is asked for by id —
// and its type is that file's, where a version of another type was added before §0.393 too.
const shown = ({ storageKey, ...row }) => ({ ...row, ext: fileExt(storageKey, row.ext, row.contentType) });
// A record's link as the caller reads it (Jeff, 15 Dec, Q35 A): a Technician reads none of the CRM, so theirs says a link is
// there and of what kind — never which record, or its name. Everyone else keeps the stored name.
const linkShown = (l, viewer) => (crmReadScope(viewer.userRole) === 'none'
  ? { id: l.id, type: l.recordType, recordId: null, name: null, sub: null, withheld: true }
  : { id: l.id, type: l.recordType, recordId: l.recordId, name: l.recordName, sub: l.recordSub });

// Attach each document's links (one query for the whole page, grouped in JS).
async function withLinks(orgId, docs, viewer) {
  if (!docs.length) return [];
  const ids = docs.map((d) => d.id);
  const links = await db.select().from(documentLinks)
    .where(and(eq(documentLinks.orgId, orgId), inArray(documentLinks.documentId, ids)));
  const byDoc = new Map();
  for (const l of links) {
    if (!byDoc.has(l.documentId)) byDoc.set(l.documentId, []);
    byDoc.get(l.documentId).push(linkShown(l, viewer));
  }
  return docs.map((d) => ({
    ...shown(d),
    visibility: d.visibilityKind, // flatten for the UI's VisibilityControl
    canManage: mayManage(d, viewer), // the screens offer Visibility and Delete by it (state §0.183)
    links: byDoc.get(d.id) || [],
  }));
}

export const handler = async (event) => {
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': allowOrigin(event) || '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  };
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };

  const auth = await verifyAuth(event);
  if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error, ...(auth.code ? { code: auth.code } : {}) }) };
  const { userId, orgId, userRole } = auth;

  // The role gate for every write; then canSee() decides each read and — through
  // writableDoc() — each write to an existing document (state §0.182).
  const forbidden = requireWrite(auth, event, headers);
  if (forbidden) return forbidden;

  const qs = event.queryStringParameters || {};
  const action = qs.action || '';

  try {
    // Who asks (state §0.183): the app id is the roster's — null for a caller with no row
    // in this org, who then matches no Specific document.
    const viewer = { userId, userRole, appId: await getCallerId(userId, orgId) };

    // ── GET ──────────────────────────────────────────────────────────────────
    if (event.httpMethod === 'GET') {
      // Presigned download / preview for one document (or a specific version)
      if (action === 'download') {
        if (!qs.id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
        const [doc] = await db.select().from(documents)
          .where(and(eq(documents.id, qs.id), eq(documents.orgId, orgId)));
        if (!doc) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
        if (!canSee(doc, viewer)) return { statusCode: 403, headers, body: JSON.stringify({ error: 'Forbidden' }) };

        let key = doc.storageKey, storedAs = doc.contentType;
        let fname = doc.name;
        if (qs.v) {
          const [ver] = await db.select().from(documentVersions)
            .where(and(eq(documentVersions.orgId, orgId), eq(documentVersions.documentId, doc.id), eq(documentVersions.v, versionOf(qs.v))));
          if (!ver) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Version not found' }) };
          key = ver.storageKey; storedAs = ver.contentType;
          fname = `${doc.name}-v${ver.v}`;
        }
        const disposition = qs.disposition === 'inline' ? 'inline' : 'attachment';
        const url = await presignGet(key, fname, fileExt(key, doc.ext, storedAs), disposition);
        return { statusCode: 200, headers, body: JSON.stringify({ url, expiresIn: GET_TTL }) };
      }

      // Version history for one document (detail rail)
      if (action === 'versions') {
        if (!qs.id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
        const [doc] = await db.select().from(documents)
          .where(and(eq(documents.id, qs.id), eq(documents.orgId, orgId)));
        if (!doc) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
        if (!canSee(doc, viewer)) return { statusCode: 403, headers, body: JSON.stringify({ error: 'Forbidden' }) };
        const vers = await db.select().from(documentVersions)
          .where(and(eq(documentVersions.orgId, orgId), eq(documentVersions.documentId, qs.id)))
          .orderBy(desc(documentVersions.v));
        return { statusCode: 200, headers, body: JSON.stringify({ versions: vers.map(({ storageKey, ...v }) => v) }) };
      }

      // A record's documents (reverse view: a tab or attachments strip)
      if (qs.linkedTo) {
        // Which documents a record holds says the record is there: none to a caller who reads no record (state §0.393).
        if (crmReadScope(userRole) === 'none') return { statusCode: 200, headers, body: JSON.stringify({ documents: [] }) };
        const recType = qs.type;
        if (recType && !RECORD_TYPES.has(recType)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'bad type' }) };
        const linkWhere = recType
          ? and(eq(documentLinks.orgId, orgId), eq(documentLinks.recordType, recType), eq(documentLinks.recordId, qs.linkedTo))
          : and(eq(documentLinks.orgId, orgId), eq(documentLinks.recordId, qs.linkedTo));
        const links = await db.select().from(documentLinks).where(linkWhere);
        const docIds = [...new Set(links.map((l) => l.documentId))];
        if (!docIds.length) return { statusCode: 200, headers, body: JSON.stringify({ documents: [] }) };
        const docs = await db.select().from(documents)
          .where(and(eq(documents.orgId, orgId), inArray(documents.id, docIds)));
        const visible = docs.filter((d) => canSee(d, viewer));
        return { statusCode: 200, headers, body: JSON.stringify({ documents: await withLinks(orgId, visible, viewer) }) };
      }

      // Global library — all docs for org the requester may see.
      // NOTE: visibility 'specific' is filtered in JS; revisit with a SQL
      // predicate + cursor pagination once an org passes a few thousand files.
      const docs = await db.select().from(documents)
        .where(eq(documents.orgId, orgId)).orderBy(desc(documents.modifiedAt));
      const visible = docs.filter((d) => canSee(d, viewer));
      return { statusCode: 200, headers, body: JSON.stringify({ documents: await withLinks(orgId, visible, viewer) }) };
    }

    // ── POST ─────────────────────────────────────────────────────────────────
    if (event.httpMethod === 'POST') {
      const data = JSON.parse(event.body || '{}');

      // 1) Mint a presigned PUT URL (client uploads bytes straight to R2)
      if (action === 'upload-url') {
        const { documentId, filename, sizeKb, kind = 'new' } = data;
        if (!isDocId(documentId) || typeof filename !== 'string' || !filename) return { statusCode: 400, headers, body: JSON.stringify({ error: 'documentId and filename required' }) };
        const ext = extOf(filename);
        if (!ALLOWED_EXT.has(ext)) return { statusCode: 415, headers, body: JSON.stringify({ error: `Unsupported file type: .${ext}` }) };
        const size = sizeRefusal(sizeKb, headers);
        if (size) return size;

        let v = 1;
        if (kind === 'version') {
          const { doc, refusal } = await writableDoc(documentId, orgId, viewer, headers, 'Document not found');
          if (refusal) return refusal;
          v = (doc.version || 1) + 1;
        } else {
          // A new document's id is new (state §0.182): an id a document already holds —
          // this org's or another's — is refused, so an upload URL is never minted for an
          // existing document's version-1 object, which a PUT to it would overwrite.
          const [taken] = await db.select({ id: documents.id }).from(documents).where(eq(documents.id, documentId));
          if (taken) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That document id is already in use.' }) };
        }
        const key = buildKey(orgId, documentId, v, filename);
        const uploadUrl = await presignPut(key);
        // The type of the file's own ending, for the browser to send it under. R2 stores what it is sent as — the signature
        // covers no type — so every way out names the type again (presignGet).
        return { statusCode: 200, headers, body: JSON.stringify({ storageKey: key, uploadUrl, contentType: typeOf(extOf(key)), version: v, expiresIn: PUT_TTL }) };
      }

      // 2) Create the document row (after bytes are uploaded to storageKey)
      if (!action || action === 'create') {
        const { id, name, ext, category, sizeKb, storageKey, visibility, visibilityUserIds, note, links: asked } = data;
        if (!isDocId(id) || typeof name !== 'string' || !name.trim()) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id and name required' }) };
        const size = sizeRefusal(sizeKb, headers);
        if (size) return size;
        if (!keyIs(storageKey, orgId, id, 1)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'storageKey/org mismatch' }) };
        if (ext && !ALLOWED_EXT.has(String(ext).toLowerCase())) return { statusCode: 415, headers, body: JSON.stringify({ error: 'Unsupported file type' }) };
        // Who sees it, and what it is linked to, are checked before anything is written
        // (state §0.183): the people this org's, the records ones the caller can see.
        const who = await whoMaySee(orgId, visibility || 'team', visibilityUserIds, headers);
        if (who.refusal) return who.refusal;
        const linked = await resolveLinks(auth, viewer, asked, headers);
        if (linked.refusal) return linked.refusal;
        const links = linked.rows;

        const now = new Date();
        const own = fileExt(storageKey, String(ext || '').toLowerCase());   // the file's, as stored
        const row = {
          id, orgId, name, ext: own, category: category || 'Note',
          // The caller's roster name (state §0.166). verifyAuth has never carried a
          // userName, so every document and version read "Unknown"; a name the
          // client sends is not taken for who did it.
          sizeKb: statedSize(sizeKb), ownerId: userId, ownerName: (await getCallerName(userId, orgId, { fresh: true })) || 'Unknown',
          visibilityKind: visibility || 'team', visibilityUserIds: who.ids,
          version: 1, storageKey, contentType: typeOf(own), note: note || null,
          uploadedAt: now, modifiedAt: now, createdAt: now, updatedAt: now,
        };
        const misfit = fitRefusal(documents, row, headers);
        if (misfit) return misfit;
        // A create never takes over an id (state §0.166): an id a document holds — another org's, or this org's (a create
        // resets a document to version 1; changing one is PUT, a new file is new-version) — is refused before anything is
        // written. Held in THIS org: an earlier press of this create landed (state §0.261, the unknown-save rule's Part 6) —
        // said with code 'idInUse', which the screen reads as landed. Another org's id: the words alone.
        const [taken] = await db.select({ id: documents.id }).from(documents).where(eq(documents.id, row.id));
        if (taken && await ownIdTaken(documents, row.id, orgId)) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That document id is already in use.', code: 'idInUse' }) };
        if (taken) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That document id is already in use.' }) };

        // The document, its version 1 and its links: one batch, all of them or none (state §0.267). They were three
        // statements, and a failure after the first left a document with no version or no links, answered 500 — and a
        // retry was refused "already in use" over the half-made row (census-D §2B-C). A plain insert: an id taken between
        // the read and the batch fails the whole batch, nothing written — never the version and links of another's row.
        const linkRows = linkRowsOf(orgId, id, links);
        let made;
        try { made = await db.batch([
          db.insert(documents).values(row),
          db.insert(documentVersions).values({
            id: 'dvr_' + crypto.randomUUID(), orgId, documentId: id, v: 1,
            storageKey, sizeKb: statedSize(sizeKb), contentType: row.contentType,
            byId: userId, byName: row.ownerName, note: 'Initial upload', createdAt: now,
          }),
          ...(linkRows.length ? [insertLinkRows(linkRows)] : []),
        ]);
        } catch (err) {
          // Two presses of one create at once (state §0.419): the second met the first's row — nothing written, answered as the read above answers it.
          if ((err?.cause?.code || err?.code) !== '23505' || !(await ownIdTaken(documents, row.id, orgId))) throw err;
          return { statusCode: 409, headers, body: JSON.stringify({ error: 'That document id is already in use.', code: 'idInUse' }) };
        }
        const inserted = linkRows.length ? linksAnswered(made[2]) : [];
        await auditAs(orgId, userId, { action: 'document.created', entityType: 'document', entityId: id, entityName: name, detail: `${row.category} · ${row.ext || 'file'} · ${row.sizeKb} KB · ${row.visibilityKind}${inserted.length ? ` · linked to ${inserted.length}` : ''}` });
        return { statusCode: 201, headers, body: JSON.stringify({ document: { ...shown(row), visibility: row.visibilityKind, canManage: mayManage(row, viewer), links: inserted } }) };
      }

      // 3) Append a new version
      if (action === 'new-version') {
        const { id, storageKey, sizeKb, note } = data;
        const size = sizeRefusal(sizeKb, headers);
        if (size) return size;
        if (!isRecordId(id)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
        const misfit = fitRefusal(documentVersions, { note: note || null }, headers);
        if (misfit) return misfit;
        const { doc, refusal } = await writableDoc(id, orgId, viewer, headers);
        if (refusal) return refusal;
        const v = (doc.version || 1) + 1;
        if (!keyIs(storageKey, orgId, id, v)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'storageKey/org mismatch' }) };
        const now = new Date();
        // The document's type is its current file's (state §0.393): a Word file added to a PDF was handed out as .pdf.
        const ext = fileExt(storageKey, doc.ext);
        const byName = (await getCallerName(userId, orgId, { fresh: true })) || 'Unknown';
        // The version row and the document's move to it: one batch (state §0.267). Two statements before, a failure
        // between them left a version the document never pointed at — and the next new-version read the old number and
        // stored a second v (census-D §5).
        await db.batch([
          db.insert(documentVersions).values({
            id: 'dvr_' + crypto.randomUUID(), orgId, documentId: id, v,
            storageKey, sizeKb: statedSize(sizeKb), contentType: typeOf(ext),
            byId: userId, byName, note: note || null, createdAt: now,
          }),
          db.update(documents)
            .set({ version: v, storageKey, ext, sizeKb: statedSize(sizeKb), contentType: typeOf(ext), modifiedAt: now, updatedAt: now })
            .where(and(eq(documents.id, id), eq(documents.orgId, orgId))),
        ]);
        await auditAs(orgId, userId, { action: 'document.version_added', entityType: 'document', entityId: id, entityName: doc.name, detail: `v${v} · ${Number(sizeKb) || 0} KB${note ? ' · ' + String(note).slice(0, 120) : ''}` });
        return { statusCode: 200, headers, body: JSON.stringify({ ok: true, version: v }) };
      }

      // 4) Restore a prior version (creates a NEW version pointing at the old blob)
      if (action === 'restore-version') {
        const { id, v: targetV } = data;
        if (!isRecordId(id)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
        const { doc, refusal } = await writableDoc(id, orgId, viewer, headers);
        if (refusal) return refusal;
        const [src] = await db.select().from(documentVersions)
          .where(and(eq(documentVersions.orgId, orgId), eq(documentVersions.documentId, id), eq(documentVersions.v, versionOf(targetV))));
        if (!src) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Version not found' }) };
        const v = (doc.version || 1) + 1;
        const now = new Date();
        const ext = fileExt(src.storageKey, doc.ext, src.contentType);
        const byName = (await getCallerName(userId, orgId, { fresh: true })) || 'Unknown';
        // The restored version and the document's move to it: one batch (state §0.267), as a new version is.
        const [, [restored]] = await db.batch([
          db.insert(documentVersions).values({
            id: 'dvr_' + crypto.randomUUID(), orgId, documentId: id, v,
            storageKey: src.storageKey, sizeKb: src.sizeKb, contentType: typeOf(ext),
            byId: userId, byName, note: `Restored from v${src.v}`, createdAt: now,
          }),
          db.update(documents)
            .set({ version: v, storageKey: src.storageKey, ext, sizeKb: src.sizeKb, contentType: typeOf(ext), modifiedAt: now, updatedAt: now })
            .where(and(eq(documents.id, id), eq(documents.orgId, orgId))).returning(),
        ]);
        await auditAs(orgId, userId, { action: 'document.version_restored', entityType: 'document', entityId: id, entityName: doc.name, detail: `v${v} restored from v${src.v}` });
        // The document as the restore left it (state §0.183): its size and file are the
        // restored version's — the answer was the number alone, and the screens kept the
        // size of the version restored over.
        return { statusCode: 200, headers, body: JSON.stringify({ ok: true, version: v, document: restored ? { ...shown(restored), visibility: restored.visibilityKind } : null }) };
      }

      // 5) Add one or more links to an existing document
      if (action === 'link') {
        const { id, links: asked } = data;
        if (!isRecordId(id)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
        const { doc, refusal } = await writableDoc(id, orgId, viewer, headers);
        if (refusal) return refusal;
        const linked = await resolveLinks(auth, viewer, asked, headers);
        if (linked.refusal) return linked.refusal;
        const inserted = await insertLinks(orgId, id, linked.rows);
        if (inserted.length) await auditAs(orgId, userId, { action: 'document.linked', entityType: 'document', entityId: id, entityName: doc.name, detail: inserted.map(l => `${l.type} ${l.name || l.recordId}`).join(', ').slice(0, 300) });
        return { statusCode: 200, headers, body: JSON.stringify({ links: inserted }) };
      }

      return { statusCode: 400, headers, body: JSON.stringify({ error: 'Unknown action' }) };
    }

    // ── PUT — update metadata (name / category / note / visibility) ───────────
    if (event.httpMethod === 'PUT') {
      const data = JSON.parse(event.body || '{}');
      if (!isRecordId(data?.id)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
      const { doc, refusal } = await writableDoc(data.id, orgId, viewer, headers);
      if (refusal) return refusal;
      const set = { updatedAt: new Date() };
      if ('name' in data) set.name = data.name;
      if ('name' in data && !String(data.name ?? '').trim()) return { statusCode: 400, headers, body: JSON.stringify({ error: 'Name cannot be blank.', field: 'name' }) };
      if ('category' in data) set.category = data.category;
      if ('note' in data) set.note = data.note;
      // Who sees it is changed by its owner or an Admin (state §0.183), to a list this
      // org's members fill — and a kind other than Specific keeps no list.
      if ('visibility' in data || 'visibilityUserIds' in data) {
        if (!mayManage(doc, viewer)) return { statusCode: 403, headers, body: JSON.stringify({ error: 'Only the document\'s owner or an Admin can change who sees it.' }) };
        const kind = 'visibility' in data ? data.visibility : doc.visibilityKind;
        const who = await whoMaySee(orgId, kind, 'visibilityUserIds' in data ? data.visibilityUserIds : doc.visibilityUserIds, headers);
        if (who.refusal) return who.refusal;
        set.visibilityKind = kind;
        set.visibilityUserIds = who.ids;
      }
      const misfit = fitRefusal(documents, set, headers);
      if (misfit) return misfit;
      const [updated] = await db.update(documents).set(set)
        .where(and(eq(documents.id, data.id), eq(documents.orgId, orgId))).returning();
      if (!updated) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
      await auditAs(orgId, userId, { action: 'document.updated', entityType: 'document', entityId: updated.id, entityName: updated.name, detail: Object.keys(set).filter(k => k !== 'updatedAt').join(', ') || null });
      return { statusCode: 200, headers, body: JSON.stringify({ document: { ...shown(updated), visibility: updated.visibilityKind, canManage: mayManage(updated, viewer) } }) };
    }

    // ── DELETE — remove a link, or the whole document ─────────────────────────
    if (event.httpMethod === 'DELETE') {
      if (action === 'link') {
        const linkId = qs.linkId || (JSON.parse(event.body || '{}').linkId);
        if (!linkId) return { statusCode: 400, headers, body: JSON.stringify({ error: 'linkId required' }) };
        // The link's document must be one the caller may see (state §0.182); a link that
        // is not there is not refused — it is unlinked already.
        const [link] = await db.select({ documentId: documentLinks.documentId }).from(documentLinks)
          .where(and(eq(documentLinks.id, linkId), eq(documentLinks.orgId, orgId)));
        if (link) {
          const { refusal } = await writableDoc(link.documentId, orgId, viewer, headers);
          if (refusal) return refusal;
        }
        const [unlinked] = await db.delete(documentLinks).where(and(eq(documentLinks.id, linkId), eq(documentLinks.orgId, orgId)))
          .returning({ documentId: documentLinks.documentId, recordType: documentLinks.recordType, recordName: documentLinks.recordName, recordId: documentLinks.recordId });
        if (unlinked) await auditAs(orgId, userId, { action: 'document.unlinked', entityType: 'document', entityId: unlinked.documentId, entityName: null, detail: `${unlinked.recordType} ${unlinked.recordName || unlinked.recordId}` });
        return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
      }
      const id = qs.id;
      if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
      // Only a document the caller may see is deleted (state §0.182); one that is not
      // there is not refused — it is deleted already, as before.
      const { doc: doomed, refusal } = await writableDoc(id, orgId, viewer, headers);
      if (refusal && refusal.statusCode !== 404) return refusal;
      // ...by its owner or an Admin (state §0.183; Jeff: "Owner or an Admin").
      if (doomed && !mayManage(doomed, viewer)) return { statusCode: 403, headers, body: JSON.stringify({ error: 'Only the document\'s owner or an Admin can delete it.' }) };
      // The versions, the links and the document: one batch, all or none (state §0.267) — three statements before, a
      // failure between them left a document with no versions, or links to none. The files after, best effort, from the
      // keys the batch deleted: before, they went first, and a delete that then failed left a document whose files were
      // gone.
      const [goneVersions] = await db.batch([
        db.delete(documentVersions).where(and(eq(documentVersions.orgId, orgId), eq(documentVersions.documentId, id)))
          .returning({ storageKey: documentVersions.storageKey }),
        db.delete(documentLinks).where(and(eq(documentLinks.orgId, orgId), eq(documentLinks.documentId, id))),
        db.delete(documents).where(and(eq(documents.id, id), eq(documents.orgId, orgId))),
      ]);
      try {
        await Promise.allSettled([...new Set(goneVersions.map((ver) => ver.storageKey).filter(Boolean))].map((key) =>
          r2().send(new DeleteObjectCommand({ Bucket: BUCKET(), Key: key }))));
      } catch (e) { console.warn('[documents] R2 cleanup failed', faultOf(e)); }
      if (doomed) await auditAs(orgId, userId, { action: 'document.deleted', entityType: 'document', entityId: id, entityName: doomed.name, detail: `${doomed.version || 1} version${(doomed.version || 1) === 1 ? '' : 's'} removed` });
      return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
    }

    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  } catch (err) {
    return { statusCode: 500, headers, body: await serverErrorBody(err, 'documents') };
  }
};

// A document's link rows, the insert of them (de-duplicating against the unique (documentId, recordType, recordId)
// index) and its answer as the screens read it — apart, so a create's batch can carry the insert (state §0.267).
function linkRowsOf(orgId, documentId, links) {
  if (!Array.isArray(links) || !links.length) return [];
  return links
    .filter((l) => l && RECORD_TYPES.has(l.type) && (l.recordId || l.id))
    .map((l) => ({
      id: 'dlk_' + crypto.randomUUID(), orgId, documentId,
      recordType: l.type, recordId: String(l.recordId || l.id),
      // A record's name as the screen sent it — a deal's or task's up to 500, a contact's first and last — cut to the
      // link's column (state §0.335): a longer one failed the upload whole.
      recordName: fitColumn(documentLinks.recordName, l.name || null), recordSub: fitColumn(documentLinks.recordSub, l.sub || null), createdAt: new Date(),
    }));
}
const insertLinkRows = (rows) => db.insert(documentLinks).values(rows)
  .onConflictDoNothing({ target: [documentLinks.documentId, documentLinks.recordType, documentLinks.recordId] })
  .returning();
const linksAnswered = (inserted) => (inserted || []).map((l) => ({ id: l.id, type: l.recordType, recordId: l.recordId, name: l.recordName, sub: l.recordSub }));
async function insertLinks(orgId, documentId, links) {
  const rows = linkRowsOf(orgId, documentId, links);
  return rows.length ? linksAnswered(await insertLinkRows(rows)) : [];
}
