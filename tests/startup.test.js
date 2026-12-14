import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { config, scenarios } from '../src/config.js';

for (const scenario of Object.keys(scenarios)) {
  test('starts ' + scenario, async t => {
    const dataDir = await mkdtemp(join(tmpdir(), 'wm1-'));
    t.after(() => rm(dataDir, { recursive: true, force: true }));
    const { app } = await createApp({ settings: { ...config({ SCENARIO: scenario }), dataDir } });
    await request(app).get('/api/health').expect(200, { status: 'ok' });
    assert.equal((await request(app).get('/api/meta').expect(200)).body.scenario, scenario);
    await request(app).get('/api-docs/').expect(200).expect(/Swagger UI/);
    const spec = await request(app).get('/openapi.json').expect(200);
    assert.equal(Object.values(spec.body.paths).flatMap(Object.keys).length, 28);
    await request(app).get('/api/missing').expect(404);
    await request(app).post('/api/missing').type('json').send('{').expect(400);
  });
}

test('rejects unknown scenario', () => assert.throws(() => config({ SCENARIO: 'other' }), /Unknown SCENARIO/));


