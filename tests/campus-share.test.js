import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from '../support/fixture.js';
import { dateMs } from '../src/domain.js';
import { peakOccupancy } from '../src/availability.js';

test('inclusive day sweep counts peak rather than summing all touching rentals', () => {
  const rows = [['15','17'], ['17','19'], ['19','21']].map(([a,b]) => ({
    status: 'confirmed', quantity: 1, requestDetails: { startDate: '2026-12-' + a, endDate: '2026-12-' + b },
  }));
  assert.equal(peakOccupancy(rows, dateMs('2026-12-15'), dateMs('2026-12-21'), '2026-12-14'), 2);
});

test('CampusShare lifecycle, history, locked prices, private access and reviews', async t => {
  const f = await fixture(t);
  const listing = await f.listing();
  const period = await f.period(listing);
  const path = '/listings/' + listing.id;
  await f.booking(listing, period, 'a').expect(403);
  await f.booking(listing, period, 'b', { totalPrice: 1 }).expect(422);
  await f.booking(listing, period, 'b', { requestDetails: { startDate: '2026-12-15', endDate: '2026-12-28' } }).expect(422);
  await f.booking(listing, period, 'b', { requestDetails: { startDate: '2026-02-30', endDate: '2026-12-28' } }).expect(422);
  const txn = await f.record(f.booking(listing, period, 'b', { quantity: 2 }), 201);
  assert.equal(txn.totalPrice, 200);
  await f.send('get', '/transactions/' + txn.id, 'c').expect(403);
  await f.send('get', '/transactions/' + txn.id).expect(401);
  await f.send('delete', path, 'a').expect(409);
  await f.send('patch', '/availability/' + period.id, 'a', { capacity: 1 }).expect(409);
  await f.send('post', '/reviews', 'b', { transactionId: txn.id, rating: 5 }).expect(409);
  await f.transition(txn, 'confirmed', 'b').expect(403);
  await f.transition(txn, 'completed').expect(409);
  await f.send('patch', path, 'a', { price: 200, status: 'inactive' }).expect(200);
  await f.booking(listing, period, 'c').expect(409);
  assert.equal((await f.record(f.transition(txn, 'confirmed'))).unitPrice, 100);
  await f.transition(txn, 'confirmed').expect(409);
  await f.transition(txn, 'in_progress').expect(409);
  f.setNow('2026-12-14T20:00:00Z');
  await f.transition(txn, 'in_progress').expect(200);
  f.setNow('2026-12-16T06:00:00Z');
  assert.equal((await f.record(f.send('get', path))).overdue, true);
  const complete = await f.record(f.transition(txn, 'completed'));
  assert.deepEqual(complete.statusHistory.map(row => row.changedBy), ['b', 'a', 'a', 'a']);
  assert.equal((await f.record(f.send('get', path))).overdue, false);
  const reviewBody = { transactionId: txn.id, rating: 5 };
  await f.send('post', '/reviews', 'a', reviewBody).expect(403);
  const review = await f.record(f.send('post', '/reviews', 'b', reviewBody), 201);
  await f.send('post', '/reviews', 'b', reviewBody).expect(409);
  await f.send('patch', '/reviews/' + review.id, 'a', { rating: 2 }).expect(403);
  await f.send('patch', '/reviews/' + review.id, 'b', { rating: 4 }).expect(200);
  await f.send('delete', path, 'a').expect(200);
  assert.equal((await f.record(f.send('get', '/reviews/' + review.id))).rating, 4);
});

test('CampusShare bundle requests have independent outcomes and cancellations release units', async t => {
  const f = await fixture(t);
  const a = await f.listing(), b = await f.listing('c');
  const pa = await f.period(a), pb = await f.period(b);
  const t1 = await f.record(f.booking(a, pa, 'b', { quantity: 3 }), 201);
  const competing = await f.record(f.booking(a, pa, 'c', { quantity: 2 }), 201);
  await f.transition(t1, 'confirmed').expect(200);
  await f.transition(competing, 'confirmed').expect(409);
  await f.booking(a, pa, 'b').expect(409);
  const t2 = await f.record(f.booking(b, pb), 201);
  await f.transition(t2, 'withdrawn', 'b').expect(200);
  await f.transition(t1, 'cancelled', 'b').expect(200);
  await f.transition(competing, 'confirmed').expect(200);
  const next = await f.record(f.booking(a, pa, 'b', { requestDetails: { startDate: '2026-12-16', endDate: '2026-12-17' }, quantity: 3 }), 201);
  assert.equal(next.totalPrice, 600);
  await f.transition(next, 'rejected').expect(200);
});

test('overdue rentals can conflict with future commitments, then release units on return', async t => {
  const f = await fixture(t);
  const row = await f.listing(), period = await f.period(row);
  const early = await f.record(f.booking(row, period, 'b', { quantity: 3 }), 201);
  const future = await f.record(f.booking(row, period, 'c', { quantity: 3,
    requestDetails: { startDate: '2026-12-17', endDate: '2026-12-17' } }), 201);
  await f.transition(early, 'confirmed').expect(200);
  await f.transition(future, 'confirmed').expect(200);
  f.setNow('2026-12-15T06:00:00Z');
  await f.transition(early, 'in_progress').expect(200);
  f.setNow('2026-12-16T06:00:00Z');
  const path = '/listings/' + row.id + '/availability';
  const [view] = await f.record(f.send('get', path));
  assert.equal(view.commitmentConflict, true);
  assert.equal(view.availableQuantity, 0);
  assert.equal((await f.record(f.send('get', '/transactions/' + future.id, 'c'))).status, 'confirmed');
  const check = path + '/check?quantity=3&startDate=2026-12-18&endDate=2026-12-18';
  assert.equal((await f.record(f.send('get', check))).available, false);
  await f.transition(early, 'completed').expect(200);
  assert.equal((await f.record(f.send('get', check))).available, true);
});

test('status transition matrix rejects unsupported paths and wrong actors', async t => {
  const f = await fixture(t);
  const listing = await f.listing(), period = await f.period(listing);
  let txn = await f.record(f.booking(listing, period), 201);
  for (const status of ['pending', 'in_progress', 'cancelled', 'completed']) await f.transition(txn, status).expect(409);
  await f.transition(txn, 'rejected', 'b').expect(403);
  await f.transition(txn, 'withdrawn', 'a').expect(403);
  await f.transition(txn, 'confirmed', 'c').expect(403);
  txn = await f.record(f.transition(txn, 'confirmed'));
  for (const status of ['pending', 'confirmed', 'rejected', 'withdrawn', 'completed']) await f.transition(txn, status).expect(409);
  await f.transition(txn, 'in_progress', 'b').expect(403);
  f.setNow('2026-12-15T06:00:00Z');
  txn = await f.record(f.transition(txn, 'in_progress'));
  for (const status of ['pending', 'confirmed', 'rejected', 'withdrawn', 'in_progress', 'cancelled']) await f.transition(txn, status).expect(409);
  await f.transition(txn, 'completed', 'b').expect(403);
  txn = await f.record(f.transition(txn, 'completed'));
  for (const status of ['pending', 'confirmed', 'rejected', 'withdrawn', 'in_progress', 'cancelled', 'completed']) {
    await f.transition(txn, status).expect(409);
  }
});
