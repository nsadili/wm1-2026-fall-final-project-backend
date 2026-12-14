import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dataDir = await mkdtemp(join(tmpdir(), 'wm1-smoke-'));
try {
  for (const scenario of ['campus-share','skill-swap','food-rescue']) {
    const server = spawn(process.execPath, ['--env-file-if-exists=.env','src/server.js'], {
      env: { ...process.env, SCENARIO: scenario, DATA_DIR: dataDir, PORT: '0', HOST: '127.0.0.1' },
      stdio: ['ignore','pipe','inherit'],
    });
    const exited = once(server, 'exit');
    try {
      const url = await Promise.race([
        once(server.stdout, 'data').then(([value]) => value.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]),
        exited.then(([code]) => { throw new Error('Server exited with ' + code); }),
      ]);
      assert(url);
      const get = async (path, options) => {
        const response = await fetch(url + path, options);
        assert.equal(response.status, 200, path);
        return response;
      };
      assert.equal((await (await get('/api/health')).json()).status, 'ok');
      assert.equal((await (await get('/api/meta')).json()).scenario, scenario);
      assert.equal((await (await get('/api/listings?limit=1')).json()).data.length, 1);
      assert.equal((await (await get('/api/users/me', { headers: { 'X-User-Id': 'usr-001' } })).json()).data.id, 'usr-001');
      assert.equal((await (await get('/openapi.json')).json()).openapi, '3.0.3');
      assert.match(await (await get('/api-docs/')).text(), /Swagger UI/);
      assert.match((await get('/images/' + scenario + '.svg')).headers.get('content-type'), /svg/);
      if (scenario === 'skill-swap') assert.equal((await (await get('/api/skills')).json()).data.length, 40);
      console.log(scenario + ': live server HTTP smoke passed');
    } finally {
      server.kill();
      await exited;
    }
  }
} finally {
  await rm(dataDir, { recursive: true, force: true });
}
