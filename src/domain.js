import { randomUUID } from 'node:crypto';
import { ApiError } from './storage/jsonStore.js';

export const fail = (status, code, message, details) => { throw new ApiError(status, code, message, details); };
export const invalid = (field, message = 'Invalid value.') => fail(422, 'VALIDATION_ERROR', message, { [field]: message });
export const conflict = (code, message, details) => fail(409, code, message, details);
export const forbidden = () => fail(403, 'FORBIDDEN', 'This user cannot perform this action.');
export const find = (rows, id) => rows.find(row => row.id === id);
export const get = (rows, id) => find(rows, id) ?? fail(404, 'NOT_FOUND', 'Record not found.');
export const ref = (rows, id, field) => find(rows, id) ?? invalid(field, 'Unknown reference.');
export const id = prefix => prefix + '-' + randomUUID();
export const live = row => ['pending', 'confirmed', 'in_progress'].includes(row.status);
export const committed = row => ['confirmed', 'in_progress'].includes(row.status);
export const statuses = ['pending', 'confirmed', 'in_progress', 'rejected', 'withdrawn', 'cancelled', 'completed'];
export const day = 86400000;
export const dateMs = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) return NaN;
  const ms = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value ? ms : NaN;
};
export const timeMs = value => typeof value === 'string' &&
  /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value) &&
  Number.isFinite(dateMs(value.slice(0, 10))) ? Date.parse(value) : NaN;
export const todayAt = (now, timezone) => new Intl.DateTimeFormat('sv-SE', { timeZone: timezone }).format(now);
export const integer = (value, min = 0, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(value) && value >= min && value <= max;
export const string = (value, min = 1, max = 2000) => typeof value === 'string' && value.trim().length >= min && value.length <= max;
export const required = (ok, field) => { if (!ok) invalid(field); };
export const fields = (body, allowed) => {
  required(body && typeof body === 'object' && !Array.isArray(body), 'body');
  for (const key of Object.keys(body)) required(allowed.includes(key), key);
  return body;
};
export const optionalText = (value, key) => { if (value != null) required(typeof value === 'string' && value.length <= 2000, key); };
export const listOf = (value, predicate) => Array.isArray(value) && new Set(value).size === value.length && value.every(predicate);
export const product = (...values) => {
  const total = values.reduce((a, b) => a * b, 1);
  required(integer(total), 'totalPrice');
  return total;
};
export const image = value => typeof value === 'string' && (/^\/images\/[^?#]+$/.test(value) || URL.canParse(value) && /^https?:\/\//i.test(value));
export const between = (a, b, c, d) => a < d && c < b;
export const oneOf = (...values) => value => values.includes(value);
export const queryInt = (min = 0, max) => value => /^\d+$/.test(value) && integer(Number(value), min, max);
export function query(input, rules) {
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(rules, key) || typeof value !== 'string' || !rules[key](value)) {
      fail(400, 'BAD_REQUEST', 'Invalid query parameter.', { [key]: 'Invalid value.' });
    }
  }
  return input;
}
export const pageRules = { page: queryInt(1), limit: queryInt(1, 100), order: oneOf('asc', 'desc') };
export function paginate(rows, q, fallback = 'createdAt') {
  const { sort = fallback, order = 'desc' } = q;
  const page = Number(q.page ?? 1);
  const limit = Number(q.limit ?? 20);
  const totalItems = rows.length;
  const totalPages = Math.ceil(totalItems / limit);
  const sorted = [...rows].sort((a, b) => {
    const x = a[sort], y = b[sort];
    const difference = typeof x === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''));
    return difference * (order === 'asc' ? 1 : -1) || a.id.localeCompare(b.id);
  });
  return { data: sorted.slice((page - 1) * limit, page * limit),
    pagination: { page, limit, totalItems, totalPages, hasNextPage: page < totalPages, hasPreviousPage: page > 1 } };
}
