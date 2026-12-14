import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

export class ApiError extends Error {
  constructor(status, code, message, details, options) {
    super(message, options);
    Object.assign(this, { status, code, details });
  }
}

export async function persist(file, data) {
  await mkdir(dirname(file), { recursive: true });
  const temporary = file + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temporary, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch(() => {});
  }
}

export function emptyData(scenario, clock) {
  return { metadata: { scenario, schemaVersion: 1, initializedAt: clock().toISOString() },
    users: [], categories: [], listings: [], availability: [], transactions: [], reviews: [],
    ...(scenario === 'skill-swap' ? { skills: [] } : {}) };
}

export async function openStore({ file, scenario, clock, seed = emptyData, save = persist }) {
  let committed;
  try {
    committed = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('Cannot load data file: ' + file, { cause: error });
    committed = seed(scenario, clock);
    await save(file, committed);
  }
  if (committed?.metadata?.schemaVersion !== 1 || committed.metadata.scenario !== scenario ||
      !Number.isFinite(Date.parse(committed.metadata.initializedAt)) ||
      Object.keys(emptyData(scenario, clock)).some(key => key !== 'metadata' && !Array.isArray(committed[key]))) {
    throw new Error('Incompatible data file: ' + file);
  }
  validateReferences(committed, file);
  let queue = Promise.resolve();
  return {
    read: () => structuredClone(committed),
    change(operation) {
      const work = queue.then(async () => {
        const draft = structuredClone(committed);
        const result = await operation(draft);
        validateReferences(draft, file);
        try {
          await save(file, draft);
        } catch (error) {
          throw new ApiError(500, 'STORAGE_ERROR', 'Could not save changes.', undefined, { cause: error });
        }
        committed = draft;
        return structuredClone(result);
      });
      queue = work.catch(() => {});
      return work;
    },
  };
}


function validateReferences(db, file) {
  const collections = ['users', 'categories', 'listings', 'availability', 'transactions', 'reviews'];
  if (db.metadata.scenario === 'skill-swap') collections.push('skills');
  const indexes = {};
  const incompatible = (collection, reason) => { throw new Error('Incompatible data file: ' + file + ' (' + collection + ': ' + reason + ')'); };
  for (const collection of collections) {
    const index = new Map();
    for (const row of db[collection]) {
      if (typeof row?.id !== 'string' || !row.id || index.has(row.id)) incompatible(collection, 'invalid or duplicate ID');
      index.set(row.id, row);
    }
    indexes[collection] = index;
  }
  for (const row of indexes.skills?.values() ?? []) {
    if (!indexes.categories.has(row.categoryId)) incompatible('skills', 'unknown category');
  }
  for (const row of db.listings) {
    if (!indexes.users.get(row.providerId)?.roles?.includes('provider') || !indexes.categories.has(row.categoryId)) {
      incompatible('listings', 'unknown provider or category');
    }
    if (indexes.skills && !indexes.skills.has(row.attributes?.skillId)) incompatible('listings', 'unknown skill');
  }
  for (const row of db.availability) {
    if (!indexes.listings.has(row.listingId)) incompatible('availability', 'unknown listing');
  }
  for (const row of db.transactions) {
    const listing = indexes.listings.get(row.listingId);
    if (!listing || listing.providerId !== row.providerId || !indexes.users.get(row.consumerId)?.roles?.includes('consumer') ||
        row.providerId === row.consumerId || indexes.availability.get(row.availabilityId)?.listingId !== row.listingId ||
        !Array.isArray(row.statusHistory) || row.statusHistory.at(-1)?.status !== row.status ||
        row.statusHistory.some(entry => !indexes.users.has(entry?.changedBy))) {
      incompatible('transactions', 'invalid relationship or status history');
    }
  }
  const reviewed = new Set();
  for (const row of db.reviews) {
    const transaction = indexes.transactions.get(row.transactionId);
    if (!transaction || transaction.status !== 'completed' || transaction.listingId !== row.listingId ||
        transaction.providerId !== row.providerId || transaction.consumerId !== row.authorId || reviewed.has(row.transactionId)) {
      incompatible('reviews', 'invalid or duplicate transaction relationship');
    }
    reviewed.add(row.transactionId);
  }
}
