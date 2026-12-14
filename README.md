# WM1 Project 2 Backend

Local REST API for ADA University's Web & Mobile I course. Run a separate instance for your team and select CampusShare, SkillSwap, or FoodRescue.

## Setup

Install Node.js 24 LTS. In PowerShell, run these commands from the project directory.

```powershell
npm ci
Copy-Item .env.example .env
npm start
```

You can also use `npm install` and run `npm run dev` for watch mode. Edit `SCENARIO` in `.env` or set it in your shell before starting. Shell variables take precedence over the file.

| Scenario | SCENARIO |
|---|---|
| CampusShare | campus-share |
| SkillSwap | skill-swap |
| FoodRescue | food-rescue |

For example, stop the current server, set `$env:SCENARIO = 'skill-swap'`, and run `npm start` again. Remove the shell override with `Remove-Item Env:SCENARIO` to use the file again.

Stop the server before running `npm run reset`. Reset replaces only the selected scenario's runtime file under `data/` and regenerates its demo dates relative to today.

| Local URL | Purpose |
|---|---|
| http://127.0.0.1:3001/api/health | Health |
| http://127.0.0.1:3001/api/meta | Scenario and currency metadata |
| http://127.0.0.1:3001/api-docs/ | Interactive Swagger UI |
| http://127.0.0.1:3001/openapi.json | OpenAPI specification |

The server binds to `127.0.0.1` by default. `PORT` and `HOST` configure listening. `CORS_ORIGINS` is a comma-separated list and defaults to localhost and 127.0.0.1 on ports 3000 and 5173. `DATA_DIR` defaults to `data`. Business dates use `TIMEZONE`, which defaults to `Asia/Baku`.

## Use the API from React

Browse users with `GET /api/users`. Let students select a user and send that ID in `X-User-Id` on protected requests. Read `/api/users/me` for the selected user's roles. Anyone who can reach the server can impersonate a seeded user by changing the header. Use the API for local coursework.

```js
const api = 'http://127.0.0.1:3001/api';
const response = await fetch(api + '/transactions?role=consumer&status=confirmed', {
  headers: { 'X-User-Id': 'usr-021' },
});
const result = await response.json();
if (!response.ok) throw new Error(result.error.message);
console.log(result.data, result.pagination);
```

For writes send JSON with `Content-Type: application/json`. Use Swagger for request fields. Prices are integer qəpik. Divide by 100 to display AZN. Follow pagination.hasNextPage until all pages are fetched when computing statistics and matching. Keep local plans scoped to the selected user and scenario.

Run `npm test` for HTTP and unit tests. See the [scenario walkthroughs](docs/scenarios.md), [implementation decisions](docs/implementation-decisions.md), [extension guide](EXTENDING.md) and [instructor guide](docs/instructor.md).
