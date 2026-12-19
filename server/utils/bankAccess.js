import crypto from 'node:crypto';
import { isValidCollectionName, RESERVED_COLLECTIONS } from '../db/mongo.js';

export function normalizeVisibility(value) {
  return String(value || '').toUpperCase() === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC';
}

export function canViewBank(creditMeta, authUser) {
  if (!creditMeta) return false;
  const vis = normalizeVisibility(creditMeta.visibility);
  if (vis === 'PUBLIC') return true;
  if (!authUser) return false;
  if (authUser.role === 'ADMIN') return true;
  return Boolean(creditMeta.ownerUserId && creditMeta.ownerUserId === authUser.userId);
}

export function canManageBank(creditMeta, authUser) {
  if (!creditMeta || !authUser) return false;
  if (authUser.role === 'ADMIN') return true;
  return Boolean(creditMeta.ownerUserId && creditMeta.ownerUserId === authUser.userId);
}

export function slugifyBankName(displayName) {
  const slug = String(displayName || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^(\d)/, 'bank_$1')
    .slice(0, 32);
  return slug.length >= 2 ? slug : 'mcq_bank';
}

/**
 * Resolve a safe, collision-free MongoDB collection name for a newly created question bank.
 * Preserves explicit valid names when available; scopes/prefixes automatically on collisions
 * or non-admin multi-user creation.
 */
export async function resolveUniqueCollectionName({
  displayName,
  requestedCollectionName = '',
  ownerUserId = '',
  creditsCol,
}) {
  const cleanRequested = String(requestedCollectionName || '').trim().toLowerCase();

  if (cleanRequested) {
    if (RESERVED_COLLECTIONS.has(cleanRequested) || cleanRequested.startsWith('system.')) {
      const err = new Error(`Collection name "${cleanRequested}" is reserved and cannot be used.`);
      err.statusCode = 400;
      throw err;
    }
    if (!isValidCollectionName(cleanRequested)) {
      const err = new Error(
        'Collection name must start with a lowercase letter and contain only lowercase letters, numbers, and underscores (2-50 chars, no spaces).'
      );
      err.statusCode = 400;
      throw err;
    }

    const existing = await creditsCol.findOne({ collectionName: cleanRequested });
    if (!existing) {
      return cleanRequested;
    }
  }

  const baseSlug = slugifyBankName(cleanRequested || displayName);
  const shortOwner =
    String(ownerUserId || '')
      .replace(/[^a-z0-9]/gi, '')
      .toLowerCase()
      .slice(0, 6) || 'u';

  for (let i = 0; i < 20; i += 1) {
    const suffix = crypto.randomBytes(3).toString('hex');
    const candidate = `qb_${shortOwner}_${baseSlug}`.slice(0, 40) + `_${suffix}`;
    if (!isValidCollectionName(candidate)) continue;
    const existing = await creditsCol.findOne({ collectionName: candidate });
    if (!existing) return candidate;
  }

  return `qb_${crypto.randomBytes(8).toString('hex')}`;
}
