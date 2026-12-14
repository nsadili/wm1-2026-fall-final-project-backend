import { Router } from 'express';
import { find, get, id, forbidden, conflict, live, query, queryInt, pageRules, oneOf, string,
  dateMs, timeMs, todayAt, fail, ref, paginate } from './domain.js';
import { updateListing, updatePeriod, updateProfile, units, conditions, levels, modes, arrangements } from './validation.js';
import { availabilityView, checkAvailability } from './availability.js';

export function catalogRoutes({ store, scenario, clock, timezone, identity }) {
  const router = Router();
  const handle = (method, path, operation, write = false) => router[method](path, async (req, res, next) => {
    try {
      const run = db => operation(req, db, clock());
      const result = write ? await store.change(run) : await run(store.read());
      res.status(method === 'post' ? 201 : 200).json(result?.pagination ? result : { data: result });
    } catch (error) { next(error); }
  });
  const publicAttributes = {
    'campus-share': ['universityAffiliation', 'communityMembership', 'collectionLocation'],
    'skill-swap': ['offeredSkillIds', 'desiredSkillIds', 'learningInterests'],
    'food-rescue': ['businessName', 'businessAddress', 'businessType', 'openingHours'],
  }[scenario];
  const profile = user => {
    const { id, name, avatarUrl, roles, bio, location, attributes = {}, createdAt, updatedAt } = user;
    return { id, name, avatarUrl, roles, bio, location, createdAt, updatedAt,
      attributes: Object.fromEntries(publicAttributes.filter(key => Object.hasOwn(attributes, key)).map(key => [key, attributes[key]])) };
  };
  const owner = (req, db, listing) => {
    if (identity(req, db).id !== listing.providerId) forbidden();
    if (listing.status === 'archived') conflict('LISTING_INACTIVE', 'Listing is archived.');
  };
  handle('get', '/users/me', (req, db) => identity(req, db));
  handle('patch', '/users/me', (req, db, now) => updateProfile(identity(req, db), req.body, db, scenario, now.toISOString()), true);
  handle('get', '/users/:id', (req, db) => profile(get(db.users, req.params.id)));
  handle('get', '/users', (req, db) => {
    const filters = scenario === 'skill-swap' ? { offeredSkillId: string, desiredSkillId: string } : {};
    const q = query(req.query, { ...pageRules, ...filters });
    if (q.offeredSkillId) ref(db.skills, q.offeredSkillId, 'offeredSkillId');
    if (q.desiredSkillId) ref(db.skills, q.desiredSkillId, 'desiredSkillId');
    return paginate(db.users.filter(user => (!q.offeredSkillId || user.attributes.offeredSkillIds?.includes(q.offeredSkillId)) &&
      (!q.desiredSkillId || user.attributes.desiredSkillIds?.includes(q.desiredSkillId))).map(profile), q);
  });
  for (const key of ['categories', ...(scenario === 'skill-swap' ? ['skills'] : [])]) {
    handle('get', '/' + key, (_req, db) => db[key]);
    handle('get', '/' + key + '/:id', (req, db) => get(db[key], req.params.id));
  }
  const listingView = (db, listing, now) => {
    const periods = db.availability.filter(value => value.listingId === listing.id)
      .map(value => availabilityView(db, scenario, listing, value, now, timezone));
    return { ...listing, availableQuantity: Math.max(0, ...periods.map(value => value.availableQuantity)),
      requestable: periods.some(value => value.requestable), expired: periods.length > 0 && periods.every(value => value.expired),
      overdue: periods.some(value => value.overdue), commitmentConflict: periods.some(value => value.commitmentConflict) };
  };
  handle('get', '/listings', (req, db, now) => {
    const scenarioRules = {
      'campus-share': { condition: oneOf(...conditions), maxRentalDays: queryInt(1), pricingUnit: oneOf('day'),
        startDate: value => Number.isFinite(dateMs(value)), endDate: value => Number.isFinite(dateMs(value)) },
      'skill-swap': { level: oneOf(...levels), skillId: string, arrangement: oneOf(...arrangements), sessionMode: oneOf(...modes) },
      'food-rescue': { dietaryTag: string, minDiscount: queryInt(0, 100), pickupDate: value => Number.isFinite(dateMs(value)),
        pickupFrom: value => Number.isFinite(timeMs(value)), pickupTo: value => Number.isFinite(timeMs(value)) },
    };
    const q = query(req.query, { ...pageRules, ...scenarioRules[scenario], search: string, categoryId: string, providerId: string,
      minPrice: queryInt(), maxPrice: queryInt(), status: oneOf('active', 'inactive', 'archived'), available: oneOf('true', 'false'),
      sort: oneOf('price', 'title', 'createdAt', 'updatedAt') });
    if (Boolean(q.startDate) !== Boolean(q.endDate) || q.startDate > q.endDate ||
        Number(q.minPrice) > Number(q.maxPrice) || timeMs(q.pickupFrom) >= timeMs(q.pickupTo)) {
      fail(400, 'BAD_REQUEST', 'Invalid filter range.');
    }
    if (q.categoryId) ref(db.categories, q.categoryId, 'categoryId');
    if (q.providerId) ref(db.users, q.providerId, 'providerId');
    if (q.skillId) ref(db.skills, q.skillId, 'skillId');
    const search = q.search?.toLowerCase();
    const rows = db.listings.filter(row => {
      const a = row.attributes;
      return row.status === (q.status ?? 'active') && (!search || [row.title, row.description].some(value => value.toLowerCase().includes(search))) &&
        (!q.categoryId || row.categoryId === q.categoryId) && (!q.providerId || row.providerId === q.providerId) &&
        (q.minPrice === undefined || row.price >= Number(q.minPrice)) && (q.maxPrice === undefined || row.price <= Number(q.maxPrice)) &&
        (!q.condition || a.condition === q.condition) && (!q.maxRentalDays || a.maxRentalDays >= Number(q.maxRentalDays)) &&
        (!q.level || a.level === q.level) && (!q.skillId || a.skillId === q.skillId) && (!q.sessionMode || a.sessionMode === q.sessionMode) &&
        (!q.arrangement || a.acceptedArrangements.includes(q.arrangement)) && (!q.dietaryTag || a.dietaryTags.includes(q.dietaryTag)) &&
        (!q.minDiscount || BigInt(a.originalPrice - row.price) * 100n >= BigInt(q.minDiscount) * BigInt(a.originalPrice)) &&
        (!(q.pickupDate || q.pickupFrom || q.pickupTo) || db.availability.some(value => value.listingId === row.id &&
          (!q.pickupDate || todayAt(new Date(value.startAt), timezone) <= q.pickupDate &&
            todayAt(new Date(timeMs(value.endAt) - 1), timezone) >= q.pickupDate) &&
          (!q.pickupFrom || timeMs(value.endAt) > timeMs(q.pickupFrom)) && (!q.pickupTo || timeMs(value.startAt) < timeMs(q.pickupTo))));
    }).map(row => {
      const view = listingView(db, row, now);
      if (q.startDate) {
        const result = checkAvailability(db, scenario, row, { ...q, quantity: 1 }, now, timezone);
        view.requestable = result.available;
        view.availableQuantity = result.availableQuantity;
      }
      return view;
    }).filter(row => q.available === undefined ? !q.startDate || row.requestable : row.requestable === (q.available === 'true'));
    return paginate(rows, q);
  });
  handle('get', '/listings/:id', (req, db, now) => listingView(db, get(db.listings, req.params.id), now));
  handle('post', '/listings', (req, db, now) => {
    const user = identity(req, db);
    if (!user.roles.includes('provider')) forbidden();
    const row = updateListing({ id: id('lst'), providerId: user.id, pricingUnit: units[scenario], status: 'active',
      images: [], createdAt: now.toISOString() }, req.body, db, scenario, now.toISOString());
    db.listings.push(row);
    return listingView(db, row, now);
  }, true);
  handle('patch', '/listings/:id', (req, db, now) => {
    identity(req, db);
    const row = get(db.listings, req.params.id);
    owner(req, db, row);
    return listingView(db, updateListing(row, req.body, db, scenario, now.toISOString()), now);
  }, true);
  handle('delete', '/listings/:id', (req, db, now) => {
    identity(req, db);
    const row = get(db.listings, req.params.id);
    owner(req, db, row);
    if (db.transactions.some(value => value.listingId === row.id && live(value))) conflict('ACTIVE_TRANSACTIONS_EXIST', 'Listing has active transactions.');
    Object.assign(row, { status: 'archived', updatedAt: now.toISOString() });
    return listingView(db, row, now);
  }, true);
  handle('get', '/listings/:id/availability', (req, db, now) => {
    const row = get(db.listings, req.params.id);
    return db.availability.filter(value => value.listingId === row.id)
      .map(value => availabilityView(db, scenario, row, value, now, timezone));
  });
  handle('get', '/listings/:id/availability/check', (req, db, now) => {
    const row = get(db.listings, req.params.id);
    const q = query(req.query, { quantity: queryInt(1), ...(scenario === 'campus-share'
      ? { startDate: value => Number.isFinite(dateMs(value)), endDate: value => Number.isFinite(dateMs(value)) }
      : { availabilityId: string }) });
    if (!q.quantity || (scenario === 'campus-share' ? !q.startDate || !q.endDate || q.startDate > q.endDate : !q.availabilityId)) {
      fail(400, 'BAD_REQUEST', 'Supply quantity and a valid availability interval or ID.');
    }
    if (q.availabilityId) ref(db.availability.filter(value => value.listingId === row.id), q.availabilityId, 'availabilityId');
    return checkAvailability(db, scenario, row, { ...q, quantity: Number(q.quantity) },
      now, timezone, scenario === 'skill-swap' ? identity(req, db, true)?.id : undefined);
  });
  handle('post', '/listings/:id/availability', (req, db, now) => {
    identity(req, db);
    const listing = get(db.listings, req.params.id);
    owner(req, db, listing);
    const period = updatePeriod({ id: id('avl'), listingId: listing.id, status: 'active' }, req.body, db, scenario, listing, now);
    db.availability.push(period);
    return availabilityView(db, scenario, listing, period, now, timezone);
  }, true);
  handle('patch', '/availability/:id', (req, db, now) => {
    identity(req, db);
    const period = get(db.availability, req.params.id);
    const listing = get(db.listings, period.listingId);
    owner(req, db, listing);
    updatePeriod(period, req.body, db, scenario, listing, now);
    return availabilityView(db, scenario, listing, period, now, timezone);
  }, true);
  handle('delete', '/availability/:id', (req, db, now) => {
    identity(req, db);
    const period = get(db.availability, req.params.id);
    const listing = get(db.listings, period.listingId);
    owner(req, db, listing);
    const references = db.transactions.filter(value => value.availabilityId === period.id);
    if (references.some(live)) conflict('ACTIVE_TRANSACTIONS_EXIST', 'Availability has active transactions.');
    period.status = 'inactive';
    // Keep FoodRescue windows to preserve the batch expiration boundary.
    if (!references.length && scenario !== 'food-rescue') db.availability = db.availability.filter(value => value.id !== period.id);
    return availabilityView(db, scenario, listing, period, now, timezone);
  }, true);
  return router;
}
