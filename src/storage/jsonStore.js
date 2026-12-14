import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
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
  let queue = Promise.resolve();
  return {
    read: () => structuredClone(committed),
    change(operation) {
      const work = queue.then(async () => {
        const draft = structuredClone(committed);
        const result = await operation(draft);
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
