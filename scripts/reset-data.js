import { join } from 'node:path';
import { config } from '../src/config.js';
import { emptyData, persist } from '../src/storage/jsonStore.js';
const { dataDir, scenario } = config();
await persist(join(dataDir, scenario + '.json'), emptyData(scenario, () => new Date()));
console.log('Reset ' + scenario);
