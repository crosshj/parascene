import { validateInputBindings, creationInputParentId } from '../../shared.js';
import { groupV2Items, groupActionSupportedForMeta, parseMeta } from './groupV2.js';
import { extractFilenameFromCreatedImagePath } from './resolveCreatedImageStorageFilename.js';
import { creationEligibleForLatestCommentsStream } from './latestCommentsVisibility.js';
import { getCdnOrigin } from './url.js';

// Comments already shows unpublished challenge results. A visible image can be a source.
const allowed = (row, user) => row && (Number(row.user_id) === Number(user.id) || user.role === 'admin' ||
 (creationEligibleForLatestCommentsStream(row) && (row.status || 'completed') === 'completed'));
const failure = (code, status = 404) => Object.assign(new Error(code), { code, status });

function coverMemberId(meta) {
 const group = meta?.group;
 if (group?.kind === 'group_v2') {
  const items = groupV2Items(meta);
  const cover = items.find(item => item?.cover) || items[0];
  const id = Number(cover?.pointer?.creationId);
  return Number.isFinite(id) && id > 0 ? id : null;
 }
 if (group?.kind !== 'group_creations') return null;
 const preferred = Number(group.cover_source_id);
 if (Number.isFinite(preferred) && preferred > 0) return preferred;
 const listed = Number(group.source_creation_ids?.[0] ?? group.source_creations?.[0]?.id);
 return Number.isFinite(listed) && listed > 0 ? listed : null;
}

function containsCreation(meta, creationId) {
 const group = meta?.group;
 if (group?.kind === 'group_v2') return groupV2Items(meta).some(item => item.pointer?.kind === 'creation' && Number(item.pointer.creationId) === creationId);
 if (group?.kind !== 'group_creations') return false;
 return (group.source_creation_ids || []).some(id => Number(id) === creationId) ||
  (group.source_creations || []).some(item => Number(item?.id) === creationId);
}

function groupSnapshot(meta, creationId) {
 const group = meta?.group;
 if (group?.kind === 'group_creations') {
  return (group.source_creations || []).find(item => Number(item?.id) === creationId) || null;
 }
 if (group?.kind === 'group_v2') {
  const item = groupV2Items(meta).find(item => item.pointer?.kind === 'creation' && Number(item.pointer.creationId) === creationId);
  if (!item) return null;
  const view = item.view || {};
  return { filename: view.filename, file_path: view.filePath || view.url,
   status: view.status, meta: { media_type: view.mediaType || 'image' } };
 }
 return null;
}

function storageFilename(record) {
 const filename = typeof record?.filename === 'string' ? record.filename.trim() : '';
 if (filename && !/^(?:group|group_v2|project)\//.test(filename)) return filename;
 const fromPath = extractFilenameFromCreatedImagePath(record?.file_path);
 return fromPath && !/^(?:group|group_v2|project)\//.test(fromPath) ? fromPath : null;
}

export function isArchivedV1GroupMember({ groupRow, sourceRow, snapshot, groupMeta }) {
 if (groupMeta?.group?.kind !== 'group_creations' || !groupRow || !sourceRow || !snapshot) return false;
 if (Number(sourceRow.user_id) !== Number(groupRow.user_id)) return false;
 if (Number(snapshot.id) !== Number(sourceRow.id)) return false;
 const rowFilename = storageFilename(sourceRow);
 const snapshotFilename = storageFilename(snapshot);
 return Boolean(rowFilename && snapshotFilename && rowFilename === snapshotFilename);
}

export async function resolveCreationInputs({ inputs, bindings, fields, args, queries, user, shareUrlForImage, providerBase, resolveInternalUrl, materializeArchived }) {
 const normalized = validateInputBindings(inputs, bindings, fields);
 const byId = new Map(normalized.map(input => [input.id, input]));
 const resolved = new Map();
 const providerArgs = { ...args };
 const recipeInputs = [];
 const directParentIds = [];
 for (const binding of bindings) {
  const urls = [];
  for (const id of binding.attachmentIds) {
   const input = byId.get(id);
   if (!resolved.has(id)) {
    const source = input.source;
    let active = source;
    let url;
    let revision = null;
    if (source.kind === 'creation' || source.kind === 'group-member') {
     // A grouped card's id is the group. The image on that card is its cover,
     // or the member the drag selected. The group row itself has no image file.
     let creationId = creationInputParentId({ source: active });
     if (active.kind === 'creation' || Number(active.member?.creationId) === Number(active.groupId)) {
      const containerId = active.kind === 'group-member' ? active.groupId : creationId;
      const container = await queries.selectCreatedImageByIdAnyUser?.get(containerId);
      const coverId = coverMemberId(parseMeta(container?.meta));
      if (coverId && coverId !== containerId) {
       active = { kind: 'group-member', groupId: containerId, member: { kind: 'creation', creationId: coverId } };
       creationId = coverId;
      }
     }
     let groupMeta = null;
     let groupRow = null;
     if (active.kind === 'group-member') {
      groupRow = await queries.selectCreatedImageByIdAnyUser?.get(active.groupId);
      if (!allowed(groupRow, user)) throw failure('source_unavailable');
      groupMeta = parseMeta(groupRow.meta);
      if (!groupActionSupportedForMeta(groupMeta, 'remix')) throw failure('source_kind_unsupported', 403);
      if (!containsCreation(groupMeta, creationId)) throw failure('member_not_in_group');
     }
     const row = await queries.selectCreatedImageByIdAnyUser?.get(creationId);
     const snapshot = active.kind === 'group-member' ? groupSnapshot(groupMeta, creationId) : null;
     if (row && (row.status || '') !== 'completed') throw failure('source_not_ready', 409);
     if (!row && snapshot?.status && snapshot.status !== 'completed') throw failure('source_not_ready', 409);
     if (parseMeta(row?.meta)?.media_type === 'video' || snapshot?.meta?.media_type === 'video') throw failure('source_unavailable');
     if (active.kind === 'creation' && !allowed(row, user)) throw failure('source_unavailable');
     const liveFilename = storageFilename(row);
     // A v2 view can identify the file while the row still exists. It cannot
     // authorize a storage read after that row disappears.
     const snapshotFilename = active.kind === 'group-member' && (groupMeta?.group?.kind === 'group_creations' || row)
      ? storageFilename(snapshot) : null;
     if (row?.unavailable_at) {
      const archivedV1 = isArchivedV1GroupMember({ groupRow, sourceRow: row, snapshot, groupMeta });
      const snapshotAgrees = Boolean(snapshotFilename && (!liveFilename || liveFilename === snapshotFilename));
      if (!archivedV1 && !snapshotAgrees) throw failure('source_unavailable');
     }
     const filename = liveFilename || snapshotFilename;
     if (!filename) throw failure('source_unavailable');
     revision = `${filename}:${row?.updated_at || row?.created_at || snapshot?.updated_at || snapshot?.created_at || ''}`;
     if (input.media?.revision && input.media.revision !== revision) throw failure('source_changed', 409);
     if (row && liveFilename && row.filename === liveFilename) {
      url = shareUrlForImage(creationId, user.id);
     } else if (active.kind === 'group-member' && materializeArchived) {
      url = await materializeArchived({ groupId: active.groupId, creationId, filename });
     }
     if (!url) throw failure('source_unavailable');
     if (input.media?.revision && input.media.revision !== revision) throw failure('source_changed', 409);
     if (!directParentIds.includes(creationId)) directParentIds.push(creationId);
    } else if (source.kind === 'external-image' || source.kind === 'upload' || source.kind === 'derived-still') {
     url = source.url;
     if (!/^https?:\/\//i.test(url) && !url.startsWith('/api/images/generic/')) throw failure('source_kind_unsupported', 400);
     const parsed = new URL(url, url.startsWith('/api/images/generic/') ? getCdnOrigin() : providerBase);
     const ownOrigin = new URL(providerBase).origin;
     const parasceneHost = parsed.hostname === 'parascene.com' || parsed.hostname.endsWith('.parascene.com');
     const internalMediaPath = /^\/(?:api\/images\/created|images\/created|api\/creations\/media|api\/share)\//.test(parsed.pathname);
     if (parasceneHost && internalMediaPath) throw failure('source_kind_unsupported', 400);
     // Queue-from-frame uses the default image upload, which stores files under profile/<user>/generic_... .
     const ownedFrameUpload = new RegExp(`^/api/images/generic/profile/${Number(user.id)}/generic_\\d+_[A-Za-z0-9_-]+\\.[a-z0-9]{1,10}$`).test(parsed.pathname);
     if (source.kind === 'derived-still' &&
      (!(parsed.pathname.startsWith('/api/images/generic/edited/') || ownedFrameUpload) || ![getCdnOrigin(), ownOrigin].includes(parsed.origin))) {
      throw failure('source_kind_unsupported', 400);
     }
     if (parsed.origin === ownOrigin && !parsed.pathname.startsWith('/api/images/generic/')) throw failure('source_kind_unsupported', 400);
     if (await resolveInternalUrl?.(url)) throw failure('source_kind_unsupported', 400);
     url = parsed.href;
     if (source.kind === 'derived-still' && source.parentCreationId) {
      const parent = await queries.selectCreatedImageByIdAnyUser?.get(source.parentCreationId);
      if (!allowed(parent, user)) throw failure('source_unavailable');
      if (!directParentIds.includes(source.parentCreationId)) directParentIds.push(source.parentCreationId);
     }
    } else throw failure('source_kind_unsupported', 400);
    resolved.set(id, { url, revision });
     recipeInputs.push({ id, source: active, media: input.media, revision });
   }
   urls.push(resolved.get(id).url);
  }
  providerArgs[binding.field] = fields[binding.field]?.type === 'image_url_array' || binding.field === 'input_images' ? urls : urls[0];
 }
 return { args: providerArgs, recipe: { version: 1, inputs: recipeInputs, bindings }, directParentIds };
}
