import { join } from 'node:path';
import { config } from '../src/config.js';
import { generateSeed } from '../seeds/generate.js';
import { persist } from '../src/storage/jsonStore.js';
const { dataDir, scenario, timezone } = config();
await persist(join(dataDir, scenario + '.json'), generateSeed(scenario, () => new Date(), timezone));
console.log('Reset ' + scenario);
