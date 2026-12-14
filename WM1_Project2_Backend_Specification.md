# WM1 Project 2 — Backend technical specification and Codex implementation instructions

Version 1.0 | INFT 2302 — Web & Mobile I | ADA University

## 1. Mission and scope

Implement a complete, tested, locally runnable Node.js REST backend for a three-week React project for teams of 2–3 students. One configurable codebase supports CampusShare (resource lending/rental), SkillSwap (peer learning), and FoodRescue (surplus food reservation). Students choose one scenario and implement the React frontend. All mandatory workflows and the scenario-specific Bonus 1 must work without student backend changes. Do not build the student frontend. Do not implement Bonus 2 (student-proposed extension, prior instructor approval required) or Bonus 3 (messaging). Mandatory project: 16 points; bonuses: +1, +2, +3 respectively. No payment integration, real authentication, real-time updates, external database, or mandatory external services.

## 2. Instructions to Codex

- Inspect the repository, existing files, Git status, runtime and tooling before changing anything. Preserve unrelated work. If empty, initialize a Git repository. Work on a feature branch such as `feature/wm1-project2-backend`; do not merge or push without permission.
- Implement in the phases in section 15. Run relevant tests after each phase and commit only successfully verified changes. Keep commits focused and reversible. Never claim tests passed unless executed.
- Treat this document as the contract. Record any necessary deviations, ambiguities and assumptions in `docs/implementation-decisions.md`. Resolve minor implementation details consistently; stop for instructor input only for material changes to the approved business rules.
- Keep code readable for undergraduate frontend students. Avoid unnecessary abstractions. Provide complete working code, not placeholders, TODO endpoints or mocked success responses.
- Use actual automated HTTP tests, isolated data files and an injectable clock. Do not modify the distributed seed data during tests. Verify clean installation and all three scenarios before release.

## 3. Stack and configuration

Node.js 24 LTS baseline, JavaScript ES modules, Express, CORS, Node fs/crypto, Swagger UI with OpenAPI, Node test runner and Supertest. Use a lockfile and document supported Node versions. No TypeScript, ORM, database engine, JWT, WebSockets or required Docker. Prefer few dependencies.

`.env.example`:

```dotenv
SCENARIO=campus-share
PORT=3001
TIMEZONE=Asia/Baku
```

Supported scenario identifiers: `campus-share`, `skill-swap`, `food-rescue`. Reject unknown values. Use Baku calendar dates for date-only business rules; timestamps are ISO 8601 with explicit offset or UTC. Default bind to localhost; allow configurable CORS for local React development including `X-User-Id`. Simulated identity is not production security. Each team runs its own instance; no multi-process shared-file support required.

Commands: `npm install`, `npm run dev`, `npm start`, `npm test`, `npm run reset`. Reset only with server stopped. API `/api`, Swagger `/api-docs`, raw OpenAPI `/openapi.json`, static assets `/images/...`, health `/api/health`.

Suggested layout:

```text
src/app.js                 # app factory for tests
src/server.js              # startup
src/config.js
src/routes/                # users, categories, skills, listings, availability, transactions, reviews, metadata
src/services/              # shared domain operations
src/scenarios/             # campus-share, skill-swap, food-rescue policies
src/storage/jsonStore.js
src/middleware/            # identity, error handling
src/utils/                 # dates, validation, pagination, errors
seeds/                     # deterministic scenario generators
 data/                     # runtime files, gitignored
public/images/             # local assets
scripts/reset-data.js
docs/openapi.yaml
docs/implementation-decisions.md
tests/common/
tests/campus-share/
tests/skill-swap/
tests/food-rescue/
README.md
EXTENDING.md
```

## 4. Persistence and integrity

One JSON runtime file per scenario, with `metadata` (`schemaVersion: 1`, `scenario`, `initializedAt`) and arrays `users`, `categories`, `listings`, `availability`, `transactions`, `reviews`; SkillSwap additionally `skills`. Preserve unknown collections and fields for extensions. Initialize from seeds only when runtime file does not exist; fail clearly on corrupted or incompatible data. Reset regenerates dates and replaces only the selected scenario file.

Load into memory on startup. Serialize the entire read/validate/mutate/persist operation (not merely file writes). Mutate a draft copy, write a temporary file in the same directory and atomically replace the runtime file, then publish the committed in-memory state and return success. On failure retain previous committed state and return STORAGE_ERROR. Reads see committed state only. Generate unique string IDs using crypto; enforce referential integrity. No direct mutation outside storage transaction mechanism. Test simultaneous confirmations and failed persistence.

## 5. Common conventions and schemas

All IDs are strings; camelCase properties. Money is non-negative integer qəpik (100 = 1 AZN), safe integer arithmetic; quantities positive integers. Date-only values YYYY-MM-DD; timestamps ISO 8601. Validate actual calendar dates, not just regex. Server generates IDs, timestamps, derived fields and ownership. Reject invalid enums, unknown references and attempts to change immutable fields. Document optional fields and PATCH semantics; merge nested attributes explicitly and validate resulting record.

### Users

```json
{"id":"usr-001","name":"Aylin Mammadova","email":"aylin@example.com","avatarUrl":null,"roles":["consumer","provider"],"bio":"Student","location":"Baku","attributes":{},"createdAt":"2026-12-01T06:00:00Z","updatedAt":"2026-12-01T06:00:00Z"}
```

Predefined fictional users; no registration. Name required; roles consumer/provider or both, immutable through profile update. CampusShare attributes: universityAffiliation, communityMembership, collectionLocation (optional strings). SkillSwap: offeredSkillIds, desiredSkillIds (unique valid skill IDs), learningInterests (optional). FoodRescue: businessName, businessAddress, businessType, openingHours (provider profile information). Public profiles expose matching and display fields, not private information. Email fictional; do not require exposing it publicly.

### Categories and skills

Category: `id`, `name`, `description`, optional `imageUrl`. Skill (SkillSwap only): `id`, `name`, `categoryId`, `description`. Read-only catalogues. Use IDs for matching, not free-text names.

### Listings

```json
{"id":"lst-001","providerId":"usr-001","categoryId":"cat-001","title":"Camera","description":"DSLR camera","images":["/images/campus-share/camera.svg"],"price":1000,"pricingUnit":"day","quantity":2,"status":"active","attributes":{"condition":"good","maxRentalDays":7,"collectionLocation":"Campus"},"createdAt":"2026-12-01T06:00:00Z","updatedAt":"2026-12-01T06:00:00Z"}
```

Title 3–120 characters, nonempty description max 2000, images array of local paths or HTTP(S) URLs, valid category and provider, price >= 0, quantity >= 1. Status active/inactive/archived. Owner immutable. Archive via DELETE, preserve history; no archive while pending/confirmed/in_progress transactions exist. Archived listings cannot be reactivated. Inactive listings accept no new requests; existing transactions can be resolved. Do not reduce capacity below commitments. Do not store mutable availableQuantity as source of truth.

Scenario attributes:

| Scenario | pricingUnit | attributes |
|---|---|---|
| CampusShare | day | condition, maxRentalDays (positive integer), collectionLocation, optional restrictions |
| SkillSwap | session | skillId, level, durationMinutes (positive integer), sessionMode, acceptedArrangements (free/paid/exchange) |
| FoodRescue | package | originalPrice (positive integer, greater than price), dietaryTags, allergens, pickupLocation |

Document allowed condition/level/mode values and required fields. SkillSwap quantity = 1, offered skill must be valid and offered by provider. FoodRescue listing is one batch; do not reuse expired batches.

### Availability

Common fields: id, listingId, capacity, status (active/inactive). CampusShare uses inclusive `startDate`, `endDate`; others use `startAt`, `endAt` timestamps. Capacity positive and no greater than listing quantity. CampusShare periods non-overlapping per listing. SkillSwap slot duration equals listing duration, capacity 1; multiple slots supported. FoodRescue exactly one pickup window per requestable batch, capacity equals batch quantity. A newly created listing without availability is not requestable. Do not remove referenced availability records; deactivate eligible records to preserve history. Prevent edits that invalidate pending or committed transactions; document restrictions. FoodRescue quantity/window edits must not resurrect expired inventory or invalidate existing transactions.

### Transactions

```json
{"id":"txn-001","listingId":"lst-001","availabilityId":"avl-001","consumerId":"usr-012","providerId":"usr-001","quantity":1,"status":"pending","unitPrice":1000,"totalPrice":3000,"requestDetails":{"startDate":"2026-12-20","endDate":"2026-12-22"},"listingSnapshot":{"title":"Camera","pricingUnit":"day","categoryId":"cat-001"},"consumerNote":"University project","statusHistory":[{"status":"pending","changedBy":"usr-012","changedAt":"2026-12-14T06:00:00Z","reason":null}],"createdAt":"2026-12-14T06:00:00Z","updatedAt":"2026-12-14T06:00:00Z"}
```

Creation input only listingId, availabilityId, quantity, requestDetails, optional consumerNote. Derive consumer from header and provider from listing. Lock prices at request creation. Snapshot title, category, pricingUnit and relevant historical schedule/location information; FoodRescue also originalPrice. Never accept client-supplied prices/status/history. No general transaction edit or deletion. CampusShare details startDate/endDate; SkillSwap arrangement, optional offeredSkillId (required for exchange), optional learningObjectives; FoodRescue optional pickupNote. Keep slot/window timestamps accessible in transaction response/snapshot so frontend can plan without private data from other users.

### Reviews

`id`, `transactionId`, `listingId`, `authorId`, `providerId`, `rating` (integer 1–5), optional `comment`, `createdAt`, `updatedAt`. One per completed transaction; only its consumer creates/edits. Provider cannot edit. Preserve archived listing reviews. Frontend calculates averages/distributions from complete review data.

## 6. Simulated authorization

Use `X-User-Id` on protected endpoints. Missing/unknown ID -> 401. Public browsing, profiles, categories, skills, reviews and listing availability are accessible without identity. Profile edits only self. Provider role required for listing creation; only owner can edit/archive listing or manage availability. Consumer role required to request; no self-request. Transaction list/detail only participant. Status changes restricted by actor and state. Never trust arbitrary user IDs in mutation bodies. Clearly document that header impersonation is possible by design and backend is for local educational use only.

## 7. Transaction lifecycle

| From | To | Actor |
|---|---|---|
| pending | confirmed | provider |
| pending | rejected | provider |
| pending | withdrawn | consumer |
| confirmed | in_progress | provider |
| confirmed | cancelled | either participant |
| in_progress | completed | provider |

All other transitions rejected; terminal states rejected/withdrawn/cancelled/completed. Every change appends history with actor/time/reason. Pending does not reserve capacity; check capacity again atomically on confirmation. Repeated confirmation must not double-reserve. Cancellation releases capacity as applicable. No automatic background status updates. Expiration/overdue are derived conditions, not statuses. Expired pending requests may be rejected/withdrawn; expired confirmed reservations may be cancelled. Provider records completion; no dual approval.

Creation validates current requestability, dates, quantity and capacity but does not reserve. Multiple competing pending requests can coexist. Confirmation revalidates time and capacity. Inactive listing permits resolution of existing transactions. Document precise timing restrictions for start/completion; proposed defaults: CampusShare collection during scheduled rental dates and return any time after collection; SkillSwap start during slot, completion after start; FoodRescue ready before pickup window ends, collection during window. For missed in-progress SkillSwap/FoodRescue records, allow provider to record actual completion after the window as a documented administrative resolution (not a new booking). These timing details are implementation defaults, not separately approved instructor decisions.

## 8. CampusShare rules

Inclusive rental days = calendar-day difference + 1; total = daily price × days × quantity. Same-day rental costs one day. Start cannot precede current Baku date; end >= start; interval contained in one active availability period; duration <= maxRentalDays. Free lending allowed. For every requested date calculate occupied quantity from confirmed/in_progress transactions; minimum remaining capacity across dates determines availability. Do not sum all transactions that merely overlap different portions of the interval. Example: capacity 3, three one-unit rentals on days 15–17, 17–19, 19–21; available quantity across 15–21 is 1, not 0. Completed rentals release reusable units. Overdue in_progress rentals occupy units indefinitely until returned; flag conflicts with existing future commitments, never silently cancel them. Prevent capacity reduction below commitments. Availability response should expose enough aggregated information to display date-based availability without revealing private transactions.

## 9. SkillSwap rules

One-to-one slots, quantity/capacity 1. Slot active, future at request and confirmation. Paid arrangement uses listing price; free and exchange cost zero; arrangement must be accepted by listing. Exchange requires consumer's offeredSkillId to be in consumer offeredSkillIds and provider desiredSkillIds. Free sessions do not require reciprocal matching. Check overlap across both participants and both roles, across all listings, using half-open intervals [start,end); adjacent slots allowed. Pending requests do not block slots. Confirmed/in_progress sessions block overlapping sessions. Cancelled future sessions release slots. Expose offered/desired skills and free listings with available slots for three-person exchange planning. Seed at least one viable A teaches B, B teaches C, C teaches A cycle with nonconflicting slots. No dedicated cycle entity or endpoint.

## 10. FoodRescue rules

One listing per batch, one pickup window. Original price > discounted price >= 0. Total = discounted unit price × quantity. Savings = (snapshot original price − locked unit price) × quantity. Inventory = initial quantity − sum of confirmed/in_progress/completed quantities. Pending does not consume; completed permanently consumes. Cancellation releases inventory before expiration. No new requests or confirmations after pickup window end. Expired batches not requestable even if physical inventory remains; expose expiration separately from remaining stock. Never replenish expired batch. Provider marks ready (`in_progress`), then collected (`completed`). No payment or delivery integration. Provide pickup windows and locations for planning.

## 11. REST contract

Base `/api`. Individual success `{ "data": {...} }`; paginated success `{ "data": [...], "pagination": {"page":1,"limit":20,"totalItems":84,"totalPages":5,"hasNextPage":true,"hasPreviousPage":false} }`. Metadata/health may be plain objects as documented. Creation 201, updates/archival 200. Consistent envelopes for nonpaginated lists (`data` array). Document every endpoint and example in OpenAPI.

| Method | Path | Purpose |
|---|---|---|
| GET | /health | health |
| GET | /meta | scenario, applicationName, currency AZN, moneyScale 100, timezone, schemaVersion |
| GET | /users | public users |
| GET | /users/me | selected profile |
| PATCH | /users/me | edit selected profile |
| GET | /users/:id | public profile |
| GET | /categories | catalogue |
| GET | /categories/:id | category |
| GET | /skills | SkillSwap catalogue only |
| GET | /skills/:id | SkillSwap skill only |
| GET | /listings | browse/search/filter |
| GET | /listings/:id | details |
| POST | /listings | create |
| PATCH | /listings/:id | edit |
| DELETE | /listings/:id | archive |
| GET | /listings/:id/availability | periods/slots and derived capacity |
| POST | /listings/:id/availability | create period/slot |
| PATCH | /availability/:id | edit |
| DELETE | /availability/:id | remove eligible unreferenced record or deactivate |
| GET | /listings/:id/availability/check | authoritative availability check |
| GET | /transactions | participant's transactions |
| GET | /transactions/:id | participant detail |
| POST | /transactions | pending request |
| PATCH | /transactions/:id/status | transition |
| GET | /reviews | filter reviews |
| GET | /reviews/:id | review detail |
| POST | /reviews | create |
| PATCH | /reviews/:id | edit own |

Register `/users/me` before `/:id`. Availability check CampusShare: startDate,endDate,quantity; others availabilityId,quantity. Return `{data:{available:false,requestedQuantity:2,availableQuantity:1,reason:"INSUFFICIENT_CAPACITY"}}` (200 for valid check with unavailable result). SkillSwap check may use optional identity to detect consumer conflicts. Never leak other participants' private transaction details. Listing details/availability must expose derived remaining capacity, requestability and relevant expiration/overdue indicators. Document exact response fields. Availability check is advisory; confirmation is authoritative.

Example request:

```http
POST /api/transactions
X-User-Id: usr-012
Content-Type: application/json

{"listingId":"lst-001","availabilityId":"avl-001","quantity":2,"requestDetails":{"startDate":"2026-12-20","endDate":"2026-12-22"},"consumerNote":"University event"}
```

Status update: `PATCH /api/transactions/txn-001/status` with provider header and `{"status":"confirmed","reason":null}`. Review creation: `{"transactionId":"txn-001","rating":5,"comment":"Excellent"}`. Derive all relationship fields.

### Query conventions

Listings: search (case-insensitive title/description), categoryId, providerId, minPrice, maxPrice, status, available, sort, order, page, limit. Default browse active listings; explicit status filters allow management/history. CampusShare condition,maxRentalDays,pricingUnit,startDate,endDate; SkillSwap level,skillId,arrangement,sessionMode; FoodRescue dietaryTag,minDiscount,pickupDate,pickup time range. Define exact time-range parameter names in OpenAPI. Combine filters with AND. Sort whitelist price,title,createdAt,updatedAt (stable ID tie-breaker). Transactions: role consumer/provider/all, status, listingId, from/to (document createdAt semantics), sort createdAt/updatedAt/totalPrice, order,page,limit. Reviews: listingId,providerId,authorId,transactionId,rating,page,limit. Users support pagination and skill filters as useful. Categories/skills may be unpaginated small catalogues. Default page 1, limit 20, maximum 100, order desc, createdAt default where present; stable fallback for catalogues. Validate invalid queries. Filter then sort then paginate. Empty result totalPages 0. Document fetching all pages for dashboard statistics and matching; do not calculate global statistics from first page only.

### Errors

`{"error":{"code":"INSUFFICIENT_CAPACITY","message":"Requested quantity is no longer available.","details":{"requestedQuantity":3,"availableQuantity":1}}}`. Field validation details map field names to messages. HTTP 400 malformed request/query; 401 USER_REQUIRED/USER_NOT_FOUND; 403 FORBIDDEN; 404 NOT_FOUND; 409 conflicts (INSUFFICIENT_CAPACITY, SCHEDULE_CONFLICT, INVALID_STATUS_TRANSITION, ACTIVE_TRANSACTIONS_EXIST, DUPLICATE_REVIEW); 422 VALIDATION_ERROR/business input invalid; 500 STORAGE_ERROR/unexpected error. Also document LISTING_INACTIVE and AVAILABILITY_EXPIRED. No stack traces to clients. Ensure malformed JSON and unknown routes use consistent errors.

## 12. Bonus 1 compatibility and extension boundaries

CampusShare Resource Bundle Planner (+1): select resources, common inclusive dates, availability checks, combined price, multiple ordinary POST requests, handle partial success. Optional localStorage grouping by returned IDs. No atomic bundle, bundle entity or collective confirmation. Seed compatible resources, preferably same provider as well as different providers.

SkillSwap Multi-person Skill Exchange (+1): find three-person cycles from offered/desired IDs and free listings; plan compatible slots; each participant switches to their own simulated identity and submits their own free request. Independent confirmations; incomplete cycles possible. Frontend may store plan locally, not create requests on behalf of other users. No shared cycle backend state. Ensure seed and API support this without edits.

FoodRescue Pickup Planner (+1): confirmed/in_progress reservations, windows and locations, locally planned collection times, conflict detection, sequence, localStorage. No maps/routing API required.

Bonus 2 (+2): approved student extension plan required before implementation. Examples: resource demand marketplace, skill credits, dynamic food discounts. Do not implement. Bonus 3 (+3): student-developed REST messaging with conversations/messages, participant restrictions, read state, JSON persistence; no real-time requirement. Do not implement. EXTENDING.md explains how to add collections, routes, policies and tests without giving completed bonus solutions. Frontend localStorage is user- and scenario-scoped; favorites and personal plans are not backend entities.

## 13. Seed data and assets

Target counts per scenario: CampusShare 25 users/10 categories/80 listings/120 availability/120 transactions/50 reviews; SkillSwap 30/10/80/240/120/50 plus 40 skills; FoodRescue 30/8/80/80/120/50. Counts are approximate; integrity takes priority. Use fictional names and realistic titles/descriptions/prices. Deterministic generator with injected reference date and seeded randomness. Dates relative to initialization/reset, future availability spans at least three weeks, include historical/expired examples. FoodRescue future batches are simulated teaching data, not actual food safety claims. Include all statuses, users with no transactions, missing optional attributes, free and paid where applicable, archived/inactive listings, competing pending requests, completed reviewed/unreviewed transactions. Ensure historical snapshots, history actors, chronology, quantities, skills, ownership and reviews are consistent. Seed overdue CampusShare rentals, nonoverlapping and overlapping commitments, bundle-compatible resources; SkillSwap reciprocal matches, viable three-person cycle, adjacent and conflicting requests, unmatched users; FoodRescue sold-out, partially reserved, expired batches and overlapping pickup windows. Include documented demo user IDs and reproducible walkthroughs. Provide local sample assets (original simple SVG illustrations acceptable) and optional valid URLs; avoid broken links and unlicensed copied images. Static assets must work offline. Students may extend assets.

## 14. Automated acceptance tests

Use HTTP integration tests and unit tests for calculations, fixed clock, isolated temporary storage. Cover at minimum:

- All three scenario startup/configuration, invalid scenario, health/meta, Swagger/raw spec, static assets, seed consistency and reset isolation.
- Listing create/edit/archive, ownership, invalid prices/quantities/references, inactive listing request rejection, archive with active transactions, immutable fields, availability CRUD and edit constraints.
- Identity missing/invalid, no self-request, private transaction access, role checks, profile edits, skill references, all allowed and forbidden lifecycle transitions, history, duplicate confirmation, price snapshot preservation, review before completion/duplicate/unauthorized/edit.
- Search/filter combinations, stable sorting, pagination boundaries and invalid queries, response/error shapes.
- CampusShare same-day pricing, invalid dates, max duration, daily peak occupancy vs naive overlap sum, capacity exceeded, nonoverlapping rentals, return release, overdue occupancy, capacity edits, independent bundle requests and partial failure.
- SkillSwap valid slot, duplicate booking, provider/consumer conflicts across roles/listings, adjacent slots, invalid reciprocal skill, free/paid/exchange pricing, expired slot, cancellation, viable three-person cycle through three separate identities.
- FoodRescue competing quantity requests, cancellation, ready state, completed permanent consumption, expired requests/confirmations, savings snapshot, pickup planning data, no negative stock.
- Concurrent confirmations: two pending requests of 2 units against 3 available; exactly one succeeds, other 409, persisted and in-memory data agree. Test persistence failure rollback, restart persistence, corrupt file startup failure, preservation of extension fields/collections.
- Test end-to-end mandatory workflows per scenario and Bonus 1 compatibility using only public documented API and simulated identities. No bonus-specific endpoints.

Report actual commands, counts, failures, fixes and final results in `docs/test-report.md`. Do not claim exhaustive coverage merely because tests pass.

## 15. Implementation phases and release

1. Repository inspection, configuration, app factory, JSON store, middleware, basic tests; commit.
2. Common schemas, validation, catalogues, profiles, listing/availability routes, filtering/pagination; test and commit.
3. Common transaction lifecycle/reviews and CampusShare policy; test and commit.
4. SkillSwap policy/catalogue/matching-compatible API; test and commit.
5. FoodRescue policy/inventory/expiration; test and commit.
6. Seed generators and local assets; verify consistency and demo flows; commit.
7. Complete OpenAPI with scenario-specific examples, README setup/reset/user selection/fetch examples, scenario guides, EXTENDING.md and instructor guide; commit.
8. Full automated tests, concurrency/persistence verification, clean installation and startup for all scenarios, manual HTTP smoke tests; fix and commit.
9. Package clean source ZIP (no node_modules, secrets, runtime data or test temp files), include lockfile, seeds, assets, docs, tests and test report. Verify ZIP extraction and setup. Record final Git status and commit hash; do not merge/push without approval.

Release checklist: all scenarios start; data isolated and persistent; mandatory workflows and all Bonus 1 supported; correct access, capacity and prices; history preserved; reset works; API docs match implementation; tests actually pass; extension data preserved; clean setup verified; known limitations documented. Final Codex report must identify artifacts, run commands, test results, remaining blockers and deviations. No student frontend or completed Bonus 2/3 code.

## 16. Specification clarifications and known limitations

Approved decisions: integer qəpik, X-User-Id, archival, inclusive rental dates, one FoodRescue window per batch, predefined skill IDs, derived expiration, price locked on request, provider completion, server-side pagination. Additional implementation defaults introduced here: local-only binding, explicit timing policy in section 7, stable pagination tie-breakers, snapshot schedule/location, availability deactivation for referenced records, deterministic seed generator and feature-branch workflow. Document these and any necessary refinements. Multi-request bundles/cycles are not atomic; simulated identity is not security; JSON store supports one server process per runtime file; no automatic scheduler. Backend has not yet been implemented or tested at the time of this specification.
