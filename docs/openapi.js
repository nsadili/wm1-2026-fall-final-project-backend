const text = { type: 'string' };
const integer = { type: 'integer', minimum: 0 };
const positive = { type: 'integer', minimum: 1 };
const date = { type: 'string', format: 'date' };
const timestamp = { type: 'string', format: 'date-time' };
const bool = { type: 'boolean' };
const choice = (...values) => ({ ...text, enum: values });
const array = items => ({ type: 'array', items });
const object = (properties, required = []) => ({ type: 'object', properties, required });
const nullable = value => ({ ...value, nullable: true });
const status = choice('pending', 'confirmed', 'in_progress', 'rejected', 'withdrawn', 'cancelled', 'completed');
const dates = { startDate: date, endDate: date };
const times = { startAt: timestamp, endAt: timestamp };
const audit = { createdAt: timestamp, updatedAt: timestamp };
const health = { status: choice('ok') };
const meta = { scenario: choice('campus-share', 'skill-swap', 'food-rescue'), applicationName: text,
  currency: choice('AZN'), moneyScale: integer, timezone: text, schemaVersion: integer };
const condition = choice('new', 'excellent', 'good', 'fair', 'poor');
const level = choice('beginner', 'intermediate', 'advanced', 'all');
const sessionMode = choice('online', 'in-person', 'hybrid');
const arrangement = choice('free', 'paid', 'exchange');
const listingStatus = choice('active', 'inactive', 'archived');
const periodStatus = choice('active', 'inactive');
const rating = { type: 'integer', minimum: 1, maximum: 5 };
const page = { page: positive, limit: { ...positive, maximum: 100 }, order: choice('asc', 'desc') };
const pageResult = object({ page: positive, limit: positive, totalItems: integer, totalPages: integer,
  hasNextPage: bool, hasPreviousPage: bool }, ['page', 'limit', 'totalItems', 'totalPages', 'hasNextPage', 'hasPreviousPage']);
const userInput = { name: text, avatarUrl: nullable(text), bio: nullable(text), location: nullable(text),
  attributes: object({ universityAffiliation: text, communityMembership: text, collectionLocation: text,
    offeredSkillIds: array(text), desiredSkillIds: array(text), learningInterests: text, businessName: text,
    businessAddress: text, businessType: text, openingHours: text }) };
const listingAttributes = {
  condition, maxRentalDays: positive, collectionLocation: text, restrictions: nullable(text),
  skillId: text, level, durationMinutes: positive, sessionMode, acceptedArrangements: array(arrangement),
  originalPrice: positive, dietaryTags: array(text), allergens: array(text), pickupLocation: text,
};
const listingInput = { title: { ...text, minLength: 3, maxLength: 120 },
  description: { ...text, minLength: 1, maxLength: 2000 }, categoryId: text, price: integer, quantity: positive,
  images: array(text), status: periodStatus, attributes: object(listingAttributes) };
const periodInput = { capacity: positive, status: periodStatus, ...dates, ...times };
const derived = { availableQuantity: integer, requestable: bool, expired: bool, overdue: bool, commitmentConflict: bool };
const requestInput = { listingId: text, availabilityId: text, quantity: positive, consumerNote: nullable(text),
  requestDetails: object({ ...dates, arrangement, offeredSkillId: text, learningObjectives: text, pickupNote: text }) };
const reviewInput = { rating, comment: nullable(text) };
const schemas = {
  Error: object({ error: object({ code: text, message: text, details: { type: 'object', additionalProperties: true } }, ['code', 'message']) }, ['error']),
  User: object({ id: text, ...userInput, email: text, roles: array(choice('consumer', 'provider')), ...audit }),
  Category: object({ id: text, name: text, description: text, imageUrl: text }),
  Skill: object({ id: text, name: text, categoryId: text, description: text }),
  Listing: object({ id: text, providerId: text, pricingUnit: choice('day', 'session', 'package'), ...listingInput,
    status: listingStatus, ...derived, ...audit }),
  Availability: object({ id: text, listingId: text, ...periodInput, ...derived }),
  Check: object({ available: bool, requestedQuantity: positive, availableQuantity: integer, reason: nullable(text) }),
  Transaction: object({ id: text, consumerId: text, providerId: text, ...requestInput, status, unitPrice: integer,
    totalPrice: integer, savings: integer, expired: bool, overdue: bool, ...audit,
    listingSnapshot: object({ title: text, categoryId: text, pricingUnit: choice('day', 'session', 'package'), ...dates,
      ...times, skillId: text, durationMinutes: positive, sessionMode, originalPrice: positive, collectionLocation: text, pickupLocation: text }),
    statusHistory: array(object({ status, changedBy: text, changedAt: timestamp, reason: nullable(text) })) }),
  Review: object({ id: text, transactionId: text, listingId: text, authorId: text, providerId: text, ...reviewInput, ...audit }),
};

const startDate = '2026-12-20', endDate = '2026-12-22';
const startAt = '2026-12-20T09:00:00Z', endAt = '2026-12-20T10:00:00Z';
const when = { createdAt: '2026-12-14T06:00:00Z', updatedAt: '2026-12-14T06:00:00Z' };
const keys = ['campus-share', 'skill-swap', 'food-rescue'];
const properties = [
  { condition: 'good', maxRentalDays: 7, collectionLocation: 'Student Center' },
  { skillId: 'skl-001', level: 'beginner', durationMinutes: 60, sessionMode: 'online', acceptedArrangements: ['free', 'paid', 'exchange'] },
  { originalPrice: 1500, dietaryTags: ['vegetarian'], allergens: [], pickupLocation: 'Campus counter' },
];
const listings = properties.map((attributes, i) => ({ title: ['Camera', 'JavaScript session', 'Bakery bag'][i],
  description: 'Available on campus.', categoryId: 'cat-001', price: 1000, quantity: i === 1 ? 1 : 3,
  images: ['/images/' + keys[i] + '.svg'], attributes }));
const flags = { expired: false, overdue: false, commitmentConflict: false };
const listingResults = listings.map((row, i) => ({ ...row, ...when, ...flags, id: 'lst-001', providerId: 'usr-001',
  pricingUnit: ['day', 'session', 'package'][i], status: 'active', requestable: true, availableQuantity: row.quantity }));
const periods = [{ capacity: 3, startDate, endDate }, { capacity: 1, startAt, endAt }, { capacity: 3, startAt, endAt }];
const periodResults = periods.map(row => ({ ...row, ...flags, id: 'avl-001', listingId: 'lst-001', status: 'active',
  availableQuantity: row.capacity, requestable: true }));
const requests = [{ startDate, endDate }, { arrangement: 'free' }, { pickupNote: 'Meet at the counter' }]
  .map(requestDetails => ({ listingId: 'lst-001', availabilityId: 'avl-001', quantity: 1, requestDetails }));
const transactions = requests.map((request, i) => ({ ...request, ...when, id: 'txn-001', consumerId: 'usr-021',
  providerId: 'usr-001', status: 'pending', unitPrice: i === 1 ? 0 : 1000, totalPrice: [3000, 0, 1000][i],
  expired: false, overdue: false, ...(i === 2 ? { savings: 500 } : {}),
  listingSnapshot: { title: listings[i].title, categoryId: 'cat-001', pricingUnit: listingResults[i].pricingUnit,
    ...(i === 0 ? { startDate, endDate, collectionLocation: properties[0].collectionLocation } :
      { startAt, endAt, ...(i === 1 ? { skillId: 'skl-001', sessionMode: 'online', durationMinutes: 60 } :
        { originalPrice: 1500, pickupLocation: properties[2].pickupLocation }) }) },
  statusHistory: [{ status: 'pending', changedBy: 'usr-021', changedAt: when.createdAt, reason: null }] }));
const examples = {
  User: { id: 'usr-001', name: 'Aylin Mammadova', roles: ['consumer', 'provider'], attributes: {}, ...when },
  Category: { id: 'cat-001', name: 'Photography', description: 'Photography supplies' },
  Skill: { id: 'skl-001', name: 'JavaScript basics', categoryId: 'cat-001', description: 'JavaScript practice' },
  Review: { id: 'rev-001', transactionId: 'txn-001', listingId: 'lst-001', authorId: 'usr-021',
    providerId: 'usr-001', rating: 5, comment: 'Excellent', ...when },
  Check: { available: false, requestedQuantity: 2, availableQuantity: 1, reason: 'INSUFFICIENT_CAPACITY' },
};
const errors = {
  400: 'BAD_REQUEST', 401: 'USER_REQUIRED, USER_NOT_FOUND', 403: 'FORBIDDEN', 404: 'NOT_FOUND',
  409: 'INSUFFICIENT_CAPACITY, SCHEDULE_CONFLICT, INVALID_STATUS_TRANSITION, ACTIVE_TRANSACTIONS_EXIST, DUPLICATE_REVIEW, LISTING_INACTIVE, AVAILABILITY_EXPIRED, AVAILABILITY_INACTIVE, INVALID_TRANSACTION_TIME, ACTIVE_LISTINGS_EXIST, AVAILABILITY_CAPACITY',
  413: 'PAYLOAD_TOO_LARGE', 422: 'VALIDATION_ERROR', 500: 'STORAGE_ERROR, INTERNAL_ERROR',
};
const paths = {};
const ref = name => ({ $ref: '#/components/schemas/' + name });
const security = { SimulatedUser: [] };
function add(method, path, summary, model, options = {}) {
  const { auth, list, plain, body, input, output = examples[model], filter = {}, description } = options;
  const wrap = value => plain ? value : list === 'page' ? { data: [value], pagination: {
    page: 1, limit: 20, totalItems: 1, totalPages: 1, hasNextPage: false, hasPreviousPage: false,
  } } : { data: list ? [value] : value };
  const sample = (value, convert) => Array.isArray(value) ? { examples: Object.fromEntries(keys.map((key, i) =>
    [key, { value: convert(value[i]) }])) } : { example: convert(value) };
  const schema = plain ? object(plain) : object({ data: list ? array(ref(model)) : ref(model),
    ...(list === 'page' ? { pagination: pageResult } : {}) });
  const responses = { [method === 'post' ? 201 : 200]: { description: 'Success',
    content: { 'application/json': { schema, ...sample(output, wrap) } } } };
  for (const [code, describe] of Object.entries(errors)) {
    if (!auth && ['401', '403', '409', '413'].includes(code)) continue;
    responses[code] = { description: describe, content: { 'application/json': { schema: ref('Error'),
      example: { error: { code: describe.split(',')[0], message: 'Request could not be processed.' } } } } };
  }
  const parameters = path.includes('{id}') ? [{ name: 'id', in: 'path', required: true, schema: text }] : [];
  for (const [name, schema] of Object.entries(filter)) parameters.push({ name, in: 'query',
    required: name === 'quantity' && path.endsWith('/check'), schema });
  paths[path] ??= {};
  paths[path][method] = { summary, description, tags: [path.split('/')[1]], parameters, responses,
    ...(auth ? { security: auth === 'optional' ? [{}, security] : [security] } : {}),
    ...(body ? { requestBody: { required: true, content: { 'application/json': { schema: body, ...sample(input, value => value) } } } } : {}) };
}
add('get', '/health', 'Read health', null, { plain: health, output: { status: 'ok' } });
add('get', '/meta', 'Read configuration', null, { plain: meta, output: {
  scenario: 'campus-share', applicationName: 'CampusShare', currency: 'AZN', moneyScale: 100, timezone: 'Asia/Baku', schemaVersion: 1,
} });
add('get', '/users', 'Browse public profiles', 'User', { list: 'page', filter: { ...page, offeredSkillId: text, desiredSkillId: text },
  description: 'Skill filters are SkillSwap only. Public profiles omit email.' });
add('get', '/users/me', 'Read selected profile', 'User', { auth: true, output: { ...examples.User, email: 'usr-001@example.test' } });
add('patch', '/users/me', 'Edit selected profile', 'User', { auth: true, body: object(userInput),
  input: { name: 'Aylin Mammadova', attributes: { collectionLocation: 'Student Center' } },
  description: 'Omitted fields are preserved. Attributes merge by key. Roles, ID and email are immutable.' });
add('get', '/users/{id}', 'Read public profile', 'User');
for (const [path, model] of [['/categories', 'Category'], ['/skills', 'Skill']]) {
  const description = model === 'Skill' ? 'SkillSwap only.' : undefined;
  add('get', path, 'Browse ' + path.slice(1), model, { list: 'many', description });
  add('get', path + '/{id}', 'Read ' + model.toLowerCase(), model, { description });
}
add('get', '/listings', 'Search and filter listings', 'Listing', { list: 'page', output: listingResults, filter: {
  ...page, search: text, categoryId: text, providerId: text, minPrice: integer, maxPrice: integer, status: listingStatus,
  available: bool, sort: choice('price', 'title', 'createdAt', 'updatedAt'), condition, maxRentalDays: positive, pricingUnit: choice('day'),
  ...dates, level, skillId: text, arrangement, sessionMode, dietaryTag: text, minDiscount: { ...integer, maximum: 100 },
  pickupDate: date, pickupFrom: timestamp, pickupTo: timestamp,
}, description: 'Filters combine with AND. Status defaults to active. CampusShare dates are paired; maxRentalDays is the minimum supported duration. FoodRescue minDiscount is a whole percentage. Pickup filters select overlapping windows. pickupDate is in the configured timezone; pickupFrom is inclusive and pickupTo is exclusive.' });
add('get', '/listings/{id}', 'Read listing with derived availability', 'Listing', { output: listingResults,
  description: 'availableQuantity is the maximum across periods. CampusShare reports the best remaining single-day capacity; use the check endpoint for the requested dates. FoodRescue reports remaining physical stock separately from expiry. overdue and commitmentConflict are aggregate flags.' });
add('post', '/listings', 'Create provider listing', 'Listing', { auth: true, body: object(listingInput,
  ['title', 'description', 'categoryId', 'price', 'quantity', 'attributes']), input: listings,
  output: listingResults.map(row => ({ ...row, availableQuantity: 0, requestable: false })),
  description: 'Defaults to active with an empty image array. Server assigns provider and pricing unit. CampusShare requires condition, maxRentalDays and collectionLocation. SkillSwap requires skillId, level, durationMinutes, sessionMode and acceptedArrangements. FoodRescue requires originalPrice, dietaryTags, allergens and pickupLocation.' });
add('patch', '/listings/{id}', 'Edit owned listing', 'Listing', { auth: true, body: object(listingInput),
  input: { price: 900 }, output: listingResults.map(row => ({ ...row, price: 900 })),
  description: 'PATCH preserves omitted fields and merges attributes by key. Observes availability and transaction locks.' });
add('delete', '/listings/{id}', 'Archive owned listing', 'Listing', { auth: true,
  output: listingResults.map(row => ({ ...row, status: 'archived', requestable: false })),
  description: 'Archival is permanent. Pending, confirmed and in-progress transactions block it.' });
const avail = '/listings/{id}/availability';
add('get', avail, 'Read periods or slots with derived capacity', 'Availability', { list: 'many', output: periodResults });
add('post', avail, 'Create period, slot or pickup window', 'Availability', { auth: true,
  body: { oneOf: [object({ capacity: positive, status: periodStatus, ...dates }, ['capacity', 'startDate', 'endDate']),
    object({ capacity: positive, status: periodStatus, ...times }, ['capacity', 'startAt', 'endAt'])] },
  input: periods, output: periodResults });
for (const method of ['patch', 'delete']) add(method, '/availability/{id}',
  method === 'patch' ? 'Edit owned availability' : 'Remove or deactivate availability', 'Availability', {
    auth: true, ...(method === 'patch' ? { body: object(periodInput), input: { status: 'inactive' } } : {}),
    output: periodResults.map(row => ({ ...row, status: 'inactive', requestable: false })),
    description: 'Live transactions block changes. Deletion preserves referenced records and FoodRescue windows as inactive. Completed FoodRescue reservations also lock window edits.',
  });
add('get', avail + '/check', 'Check a specific quantity and schedule', 'Check', { auth: 'optional',
  filter: { quantity: positive, ...dates, availabilityId: text },
  description: 'Use startDate and endDate for CampusShare, or availabilityId for all other scenarios. Optional identity checks SkillSwap consumer schedule. Reasons include INSUFFICIENT_CAPACITY, LISTING_INACTIVE, AVAILABILITY_INACTIVE, AVAILABILITY_EXPIRED, OUTSIDE_AVAILABILITY, MAX_RENTAL_DAYS and SCHEDULE_CONFLICT.' });
add('get', '/transactions', 'Browse own transactions', 'Transaction', { auth: true, list: 'page', output: transactions,
  filter: { ...page, role: choice('consumer', 'provider', 'all'), status, listingId: text, from: timestamp, to: timestamp,
    sort: choice('createdAt', 'updatedAt', 'totalPrice') }, description: 'from and to are inclusive createdAt bounds.' });
add('get', '/transactions/{id}', 'Read own transaction', 'Transaction', { auth: true, output: transactions });
add('post', '/transactions', 'Submit a pending request', 'Transaction', { auth: true,
  body: object(requestInput, ['listingId', 'availabilityId', 'quantity']), input: requests, output: transactions,
  description: 'CampusShare requires requestDetails with startDate and endDate. SkillSwap requires arrangement and offeredSkillId for exchange. FoodRescue pickupNote is optional. The server assigns both actors, prices and snapshot.' });
add('patch', '/transactions/{id}/status', 'Transition a transaction', 'Transaction', { auth: true,
  body: object({ status, reason: nullable(text) }, ['status']), input: { status: 'confirmed', reason: null },
  output: transactions.map(row => ({ ...row, status: 'confirmed', statusHistory: [...row.statusHistory,
    { status: 'confirmed', changedBy: row.providerId, changedAt: when.updatedAt, reason: null }] })),
  description: 'Provider confirms/rejects pending, starts confirmed and completes in-progress. Consumer withdraws pending. Either participant cancels confirmed. Confirmation rechecks time and capacity.' });
add('get', '/reviews', 'Browse public reviews', 'Review', { list: 'page',
  filter: { ...page, listingId: text, providerId: text, authorId: text, transactionId: text, rating } });
add('get', '/reviews/{id}', 'Read review', 'Review');
add('post', '/reviews', 'Review a completed transaction', 'Review', { auth: true,
  body: object({ transactionId: text, ...reviewInput }, ['transactionId', 'rating']),
  input: { transactionId: 'txn-001', rating: 5, comment: 'Excellent' }, description: 'Consumer only. One review per completed transaction.' });
add('patch', '/reviews/{id}', 'Edit own review', 'Review', { auth: true, body: object(reviewInput), input: { rating: 4 },
  output: { ...examples.Review, rating: 4 } });

export const openapi = { openapi: '3.0.3', info: { title: 'WM1 Project 2 API', version: '1.0.0',
  description: 'Local educational API. Prices are integer qapik. Pagination defaults to page 1, limit 20 and descending creation date with ascending ID tie-breaks. Fetch every page for complete statistics and matching.' },
  servers: [{ url: '/api' }], paths, components: { schemas, securitySchemes: {
    SimulatedUser: { type: 'apiKey', name: 'X-User-Id', in: 'header', description: 'Use a seeded ID for local identity switching.' },
  } } };
