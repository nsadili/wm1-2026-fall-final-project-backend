import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from '../support/fixture.js';

test('catalogues and public profiles, ownership, and field validation', async t => {
  const f = await fixture(t);
  await f.send('get', '/users/me').expect(401);
  await f.send('get', '/users/me', 'missing').expect(401);
  assert.equal((await f.record(f.send('get', '/users/a'))).email, undefined);
  assert.equal((await f.record(f.send('patch', '/users/me', 'a', { name: 'Ayla', attributes: { collectionLocation: 'Hall' } }))).name, 'Ayla');
  await f.send('patch', '/users/me', 'a', { roles: ['provider'] }).expect(422);
  await f.send('post', '/listings', 'd', {}).expect(403);
  const listing = await f.listing();
  const path = '/listings/' + listing.id;
  assert.equal(listing.requestable, false);
  await f.send('patch', path, 'b', { price: 1 }).expect(403);
  for (const changes of [{ providerId: 'b' }, { categoryId: 'missing' }, { price: -1 }, { quantity: 0 }]) {
    await f.send('patch', path, 'a', changes).expect(422);
  }
  const period = await f.period(listing);
  assert.equal(period.requestable, true);
  await f.send('post', path + '/availability', 'a',
    { capacity: 3, startDate: '2026-12-15', endDate: '2026-12-20' }).expect(409);
  await f.send('patch', '/availability/' + period.id, 'a', { endDate: '2026-02-30' }).expect(422);
  await f.send('patch', path, 'a', { quantity: 2 }).expect(409);
  await f.send('delete', '/availability/' + period.id, 'a').expect(200);
  assert.deepEqual(await f.record(f.send('get', path + '/availability')), []);
  assert.equal((await f.record(f.send('delete', path, 'a'))).status, 'archived');
  await f.send('patch', path, 'a', { status: 'active' }).expect(409);
});

test('listing filters combine and pagination uses stable ID tie-breakers', async t => {
  const f = await fixture(t);
  const a = await f.listing('a', { title: 'Camera body' });
  const b = await f.listing('a', { title: 'Camera lens' });
  await f.listing('a', { title: 'Camera kit', price: 999 });
  const url = '/listings?search=CAMERA&maxPrice=100&providerId=a&sort=price&limit=1';
  const first = (await f.send('get', url).expect(200)).body;
  assert.equal(first.pagination.totalItems, 2);
  assert.equal(first.data[0].id, [a.id, b.id].sort()[0]);
  const last = (await f.send('get', url + '&page=3').expect(200)).body;
  assert.equal(last.data.length, 0);
  assert.equal((await f.send('get', '/listings?search=none').expect(200)).body.pagination.totalPages, 0);
  for (const q of ['limit=101', 'page=0', 'sort=quantity', 'startDate=2026-12-14', 'price=1']) {
    await f.send('get', '/listings?' + q).expect(400);
  }
});
