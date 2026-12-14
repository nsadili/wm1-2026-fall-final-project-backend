import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from '../support/fixture.js';

test('SkillSwap matches reciprocal skills and confirms free cycle across separate identities', async t => {
  const f = await fixture(t, 'skill-swap');
  assert.equal((await f.record(f.send('get', '/skills'))).length, 3);
  assert.equal((await f.record(f.send('get', '/skills/a'))).categoryId, 'cat');
  await f.send('patch', '/users/me', 'a', { attributes: { offeredSkillIds: ['missing'] } }).expect(422);
  const a = await f.listing('a'), b = await f.listing('b'), c = await f.listing('c');
  const pa = await f.period(a), pb = await f.period(b, { startAt: '2026-12-15T10:00:00Z', endAt: '2026-12-15T11:00:00Z' });
  const pc = await f.period(c, { startAt: '2026-12-15T11:00:00Z', endAt: '2026-12-15T12:00:00Z' });
  const search = await f.send('get', '/listings?arrangement=free&available=true').expect(200);
  assert.equal(search.body.pagination.totalItems, 3);
  await f.booking(a, pa, 'b', { requestDetails: { arrangement: 'exchange', offeredSkillId: 'b' } }).expect(422);
  for (const [listing, period, consumer] of [[a, pa, 'b'], [b, pb, 'c'], [c, pc, 'a']]) {
    const txn = await f.record(f.booking(listing, period, consumer), 201);
    assert.equal(txn.totalPrice, 0);
    await f.transition(txn, 'confirmed').expect(200);
  }
  f.setNow('2026-12-15T09:00:00Z');
  const { data } = (await f.send('get', '/transactions?role=provider', 'a').expect(200)).body;
  await f.transition(data[0], 'in_progress').expect(200);
  f.setNow('2026-12-15T10:30:00Z');
  await f.transition(data[0], 'completed').expect(200);
});

test('SkillSwap enforces cross-role conflicts, expiry, arrangements and releases cancelled slots', async t => {
  const f = await fixture(t, 'skill-swap');
  const a = await f.listing('a'), b = await f.listing('b');
  const pa = await f.period(a), pb = await f.period(b);
  const paid = await f.record(f.booking(a, pa, 'b', { requestDetails: { arrangement: 'paid' } }), 201);
  assert.equal(paid.totalPrice, 100);
  const exchange = await f.record(f.booking(a, pa, 'c', { requestDetails: { arrangement: 'exchange', offeredSkillId: 'c' } }), 201);
  assert.equal(exchange.totalPrice, 0);
  const competing = await f.record(f.booking(b, pb, 'c'), 201);
  await f.transition(paid, 'confirmed').expect(200);
  for (const txn of [competing, exchange]) {
    const response = await f.transition(txn, 'confirmed').expect(409);
    assert.equal(response.body.error.code, 'SCHEDULE_CONFLICT');
  }
  const check = await f.record(f.send('get', '/listings/' + b.id + '/availability/check?quantity=1&availabilityId=' + pb.id, 'c'));
  assert.equal(check.reason, 'SCHEDULE_CONFLICT');
  await f.transition(paid, 'cancelled').expect(200);
  await f.transition(competing, 'confirmed').expect(200);
  f.setNow('2026-12-15T09:00:00Z');
  const expired = await f.transition(exchange, 'confirmed').expect(409);
  assert.equal(expired.body.error.code, 'AVAILABILITY_EXPIRED');
  await f.transition(exchange, 'withdrawn', 'c').expect(200);
});

test('inactive skill slots and elapsed start boundaries cannot accept new requests', async t => {
  const f = await fixture(t, 'skill-swap');
  const listing = await f.listing();
  const period = await f.period(listing);
  const path = '/availability/' + period.id;
  await f.send('patch', path, 'a', { endAt: '2026-12-15T09:45:00Z' }).expect(422);
  await f.send('patch', path, 'a', { status: 'inactive' }).expect(200);
  const inactive = await f.booking(listing, period).expect(409);
  assert.equal(inactive.body.error.code, 'AVAILABILITY_INACTIVE');
  await f.send('patch', path, 'a', { status: 'active' }).expect(200);
  f.setNow('2026-12-15T09:00:00Z');
  const expired = await f.booking(listing, period).expect(409);
  assert.equal(expired.body.error.code, 'AVAILABILITY_EXPIRED');
});
