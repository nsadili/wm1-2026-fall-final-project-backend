import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { emptyData } from '../src/storage/jsonStore.js';

export async function fixture(t, scenario = 'campus-share', options = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), 'wm1-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  let now = new Date('2026-12-14T06:00:00Z');
  const clock = () => new Date(now);
  const settings = { ...config({ SCENARIO: scenario }), dataDir };
  const seed = options.seed ?? ((scenario, clock) => {
    const db = emptyData(scenario, clock);
    const createdAt = clock().toISOString();
    db.categories.push({ id: 'cat', name: 'General', description: 'General category' });
    if (db.skills) for (const key of ['a', 'b', 'c']) db.skills.push({ id: key, categoryId: 'cat', name: key, description: key });
    for (const [key, offered, desired] of [['a', 'a', 'c'], ['b', 'b', 'a'], ['c', 'c', 'b'], ['d', 'a', 'b']]) {
      db.users.push({ id: key, name: key.toUpperCase(), email: key + '@example.test', avatarUrl: null,
        roles: key === 'd' ? ['consumer'] : ['consumer', 'provider'],
        attributes: db.skills ? { offeredSkillIds: [offered], desiredSkillIds: [desired] } : {}, createdAt, updatedAt: createdAt });
    }
    return db;
  });
  const { app, store } = await createApp({ settings, clock, seed, save: options.save });
  const client = request(app);
  const send = (method, path, user, body) => {
    const call = client[method]('/api' + path);
    if (user) call.set('X-User-Id', user);
    return body === undefined ? call : call.send(body);
  };
  const record = async (call, code = 200) => (await call.expect(code)).body.data;
  const listing = async (user = 'a', changes = {}) => record(send('post', '/listings', user, {
    categoryId: 'cat', title: 'Demo listing', description: 'A useful example', price: 100, quantity: 3,
    ...({
      'campus-share': { attributes: { condition: 'good', maxRentalDays: 10, collectionLocation: 'Campus' } },
      'skill-swap': { quantity: 1, attributes: { skillId: user, level: 'beginner', durationMinutes: 60,
        sessionMode: 'online', acceptedArrangements: ['free', 'paid', 'exchange'] } },
      'food-rescue': { attributes: { originalPrice: 300, dietaryTags: ['vegetarian'], allergens: [], pickupLocation: 'Bakery' } },
    }[scenario]), ...changes,
  }), 201);
  const period = (row, changes = {}) => record(send('post', '/listings/' + row.id + '/availability', row.providerId, {
    capacity: row.quantity,
    ...(scenario === 'campus-share' ? { startDate: '2026-12-14', endDate: '2026-12-28' } :
      { startAt: '2026-12-15T09:00:00Z', endAt: '2026-12-15T10:00:00Z' }), ...changes,
  }), 201);
  const booking = (row, availability, user = 'b', changes = {}) => send('post', '/transactions', user, {
    listingId: row.id, availabilityId: availability.id, quantity: 1,
    requestDetails: scenario === 'campus-share' ? { startDate: '2026-12-15', endDate: '2026-12-15' } :
      scenario === 'skill-swap' ? { arrangement: 'free' } : {},
    ...changes,
  });
  const transition = (txn, status, user = txn.providerId) => send('patch', '/transactions/' + txn.id + '/status', user, { status });
  return { app, store, settings, seed, clock, setNow: value => { now = new Date(value); }, send, record, listing, period, booking, transition };
}
