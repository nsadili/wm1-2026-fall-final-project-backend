import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateSeed } from '../seeds/generate.js';
import { scenarios } from '../src/config.js';
import { fixture } from '../support/fixture.js';

for (const scenario of Object.keys(scenarios)) {
  test(scenario + ' seed integrity, local images and seed-based demo', async t => {
    const f = await fixture(t, scenario, { seed: generateSeed });
    const db = f.store.read();
    assert.deepEqual(db, generateSeed(scenario, f.clock));
    assert.equal(db.listings.length, 80);
    assert.equal(db.reviews.length, 50);
    const ids = key => new Set(db[key].map(row => row.id));
    assert.equal(ids('transactions').size, db.transactions.length);
    for (const row of db.transactions) {
      assert(ids('users').has(row.consumerId) && ids('users').has(row.providerId));
      assert.notEqual(row.consumerId, row.providerId);
      assert.equal(db.listings.find(listing => listing.id === row.listingId).providerId, row.providerId);
      assert.equal(db.availability.find(period => period.id === row.availabilityId).listingId, row.listingId);
      assert.equal(row.statusHistory.at(-1).status, row.status);
      for (const [i, entry] of row.statusHistory.entries()) {
        assert(entry.changedAt <= db.metadata.initializedAt);
        if (i) assert(entry.changedAt >= row.statusHistory[i - 1].changedAt);
        assert.equal(entry.changedBy, ['pending', 'withdrawn'].includes(entry.status) ? row.consumerId : row.providerId);
      }
    }
    for (const review of db.reviews) {
      const txn = db.transactions.find(row => row.id === review.transactionId);
      assert.equal(txn.status, 'completed');
      assert.equal(txn.consumerId, review.authorId);
      assert(review.createdAt >= txn.updatedAt);
    }
    const { default: request } = await import('supertest');
    await request(f.app).get('/images/' + scenario + '.svg').expect(200).expect('Content-Type', /svg/);
    const demo = scenario === 'skill-swap' ? [0, 1, 2] : [0, 1];
    for (const i of demo) {
      const listing = db.listings[i];
      const periods = await f.record(f.send('get', '/listings/' + listing.id + '/availability'));
      const period = periods.find(row => row.requestable);
      assert(period);
      const user = scenario === 'skill-swap' ? db.users[(i + 1) % 3].id : 'usr-021';
      const requestDetails = scenario === 'campus-share' ? { startDate: period.startDate, endDate: period.startDate } :
        scenario === 'skill-swap' ? { arrangement: 'free' } : { pickupNote: 'Demo pickup' };
      const txn = await f.record(f.booking(listing, period, user, { requestDetails }), 201);
      await f.transition(txn, 'confirmed').expect(200);
    }
  });
}
