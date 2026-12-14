import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { persist } from '../src/storage/jsonStore.js';
import { fixture } from '../support/fixture.js';

const read = async path => JSON.parse(await readFile(path, 'utf8'));
const run = promisify(execFile);

test('concurrent confirmations against capacity three yield one winner and survive restart', async t => {
  const f = await fixture(t);
  const listing = await f.listing(), period = await f.period(listing);
  const first = await f.record(f.booking(listing, period, 'b', { quantity: 2 }), 201);
  const second = await f.record(f.booking(listing, period, 'c', { quantity: 2 }), 201);
  const responses = await Promise.all([f.transition(first, 'confirmed'), f.transition(second, 'confirmed')]);
  assert.deepEqual(responses.map(row => row.status).sort(), [200, 409]);
  assert.equal(responses.find(row => row.status === 409).body.error.code, 'INSUFFICIENT_CAPACITY');
  const disk = await read(join(f.settings.dataDir, 'campus-share.json'));
  assert.equal(disk.transactions.filter(row => row.status === 'confirmed').length, 1);
  assert.deepEqual(disk, f.store.read());
  const restarted = await createApp({ settings: f.settings, clock: f.clock,
    seed: () => { throw new Error('Existing runtime file must not be reseeded'); } });
  assert.deepEqual(restarted.store.read(), disk);
});

test('failed writes return STORAGE_ERROR and leave committed memory and disk intact', async t => {
  let failWrite = false;
  const f = await fixture(t, 'campus-share', { save: async (file, data) => {
    if (failWrite) throw new Error('Simulated filesystem write failure');
    await persist(file, data);
  } });
  const path = join(f.settings.dataDir, 'campus-share.json');
  const original = f.store.read();
  failWrite = true;
  const error = await f.send('patch', '/users/me', 'a', { name: 'Changed name' }).expect(500);
  assert.equal(error.body.error.code, 'STORAGE_ERROR');
  assert.deepEqual(f.store.read(), original);
  assert.deepEqual(await read(path), original);
  failWrite = false;
  await f.send('patch', '/users/me', 'a', { name: 'Retried name' }).expect(200);
  assert.equal((await read(path)).users[0].name, 'Retried name');
});

test('extension fields survive mutations and public profiles omit private fields', async t => {
  const f = await fixture(t);
  const path = join(f.settings.dataDir, 'campus-share.json');
  const original = await read(path);
  original.extensions = [{ id: 'external', label: 'Existing entry' }];
  original.users[0].privateNote = 'internal';
  original.users[0].attributes.privateNote = 'internal';
  await persist(path, original);
  const { app, store } = await createApp({ settings: f.settings, clock: f.clock });
  const publicProfile = await request(app).get('/api/users/a').expect(200);
  assert.equal(publicProfile.body.data.attributes.privateNote, undefined);
  await request(app).patch('/api/users/me').set('X-User-Id', 'a').send({ attributes: { collectionLocation: 'Hall' } }).expect(200);
  const disk = await read(path);
  assert.deepEqual(disk, store.read());
  assert.deepEqual(disk.extensions, original.extensions);
  assert.equal(disk.users[0].privateNote, 'internal');
  assert.equal(disk.users[0].attributes.privateNote, 'internal');
});

test('startup fails clearly with malformed JSON and dangling references', async t => {
  const f = await fixture(t);
  const path = join(f.settings.dataDir, 'campus-share.json');
  const original = await read(path);
  await writeFile(path, '{malformed', 'utf8');
  await assert.rejects(createApp({ settings: f.settings }), /Cannot load data file/);
  original.availability.push({ id: 'orphan', listingId: 'missing' });
  await persist(path, original);
  await assert.rejects(createApp({ settings: f.settings }), /availability: unknown listing/);
});

test('reset regenerates only the selected scenario', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'wm1-reset-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const reset = scenario => run(process.execPath, ['scripts/reset-data.js'], {
    env: { ...process.env, SCENARIO: scenario, DATA_DIR: dataDir },
  });
  await reset('campus-share');
  await reset('food-rescue');
  const campus = join(dataDir, 'campus-share.json'), food = join(dataDir, 'food-rescue.json');
  const baseline = await readFile(campus, 'utf8');
  const modified = await read(food);
  modified.extra = 'after first reset';
  await persist(food, modified);
  await reset('food-rescue');
  assert.equal(await readFile(campus, 'utf8'), baseline);
  assert.equal((await read(food)).extra, undefined);
});
