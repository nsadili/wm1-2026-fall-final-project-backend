export const scenarios = {
  'campus-share': 'CampusShare',
  'skill-swap': 'SkillSwap',
  'food-rescue': 'FoodRescue',
};

export function config(env = process.env) {
  const scenario = env.SCENARIO ?? 'campus-share';
  if (!Object.hasOwn(scenarios, scenario)) throw new Error('Unknown SCENARIO: ' + scenario);
  const port = Number(env.PORT ?? 3001);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid PORT');
  const timezone = env.TIMEZONE ?? 'Asia/Baku';
  new Intl.DateTimeFormat('en', { timeZone: timezone });
  return { scenario, port, timezone, host: env.HOST ?? '127.0.0.1',
    dataDir: env.DATA_DIR ?? 'data',
    origins: (env.CORS_ORIGINS ?? 'http://localhost:3000,http://localhost:5173,http://127.0.0.1:3000,http://127.0.0.1:5173').split(',').map(value => value.trim()) };
}
