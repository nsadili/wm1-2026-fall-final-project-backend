# WM1 Project 2 test report

Verified on Windows with Node.js v24.18.0, npm 12.2.3 and Git 2.45.2 on December 14, 2026 (Asia/Baku).

| Phase | Command | Final result |
|---|---|---|
| 1. Bootstrap | npm test | 4 passed, 0 failed |
| 2. Common API | npm test | 6 passed, 0 failed |
| 3. CampusShare | npm test | 9 passed, 0 failed |
| 4. SkillSwap | npm test | 11 passed, 0 failed |
| 5. FoodRescue | npm test | 13 passed, 0 failed |
| 6. Seed data and assets | npm test | 16 passed, 0 failed |
| 7. API and documentation | npm test | 16 passed, 0 failed; 28 OpenAPI operations and Swagger UI checked |
| 8. Acceptance and clean setup | npm ci; npm test; node scripts/smoke.mjs | 96 packages installed; 25 passed, 0 failed; all 3 live-server smoke checks passed |

The first sandboxed test run returned spawn EPERM before running the tests. The verification was repeated with localhost and process access and passed. An early seed run failed because CampusShare used consumer indices beyond its 25 users. The seed now selects from a scenario-sized pool. An initial OpenAPI assertion expected 27 operations; recounting the specification and every documented method gave 28. Both suites passed after their fixes. npm reported zero vulnerabilities during the clean installation and blocked an optional Scarf postinstall script; the application and tests passed without executing it.

The suite covers simulated identities, private transactions, listing and availability validation, listing filters and pagination, review permissions, price and schedule snapshots, lifecycle restrictions, reset isolation and the three Bonus 1 flows. The concurrency test sent two requests to confirm two units each against capacity three. One returned 200 and one returned 409, and memory, disk and a new server instance agreed. Injected storage failure returned STORAGE_ERROR, preserved the previously committed state and allowed a retry. Startup rejected malformed JSON and dangling references.

The live-server smoke script launches the production entry point on an ephemeral port for each scenario and checks health, metadata, browsing, protected profile access, OpenAPI, Swagger UI and local image delivery. It also checks the SkillSwap catalogue. Tests use temporary data directories and fixed operation clocks where timing is asserted. The checks exercise the listed workflows and representative errors.

## Release archive verification

The phase 9 candidate was created from the clean phase 8 commit using git archive. The ZIP entry list was checked for required sources, assets, lockfile, documentation and tests, and for exclusions including node_modules, runtime data, .env, Git metadata and temporary files. In a fresh extraction, npm ci --ignore-scripts installed 96 packages, npm test passed 25 of 25 tests, and node scripts/smoke.mjs passed for all three scenarios.
