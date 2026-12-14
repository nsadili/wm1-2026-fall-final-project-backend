import { Router } from 'express';
import { get, ref, id, forbidden, conflict, invalid, required, fields, optionalText, product, integer,
  statuses, query, queryInt, pageRules, oneOf, string, timeMs, todayAt, paginate, fail } from './domain.js';
import { checkAvailability } from './availability.js';
import { policies } from './policies.js';

export function transactionRoutes({ store, scenario, clock, timezone, identity }) {
  const router = Router();
  const policy = policies[scenario];
  const handle = (method, path, operation, write = false) => router[method](path, async (req, res, next) => {
    try {
      const run = db => operation(req, db, clock());
      const result = write ? await store.change(run) : await run(store.read());
      res.status(method === 'post' ? 201 : 200).json(result?.pagination ? result : { data: result });
    } catch (error) { next(error); }
  });
  const participant = (req, db, row) => {
    const user = identity(req, db);
    if (row.consumerId !== user.id && row.providerId !== user.id) forbidden();
    return user;
  };
  const view = (row, now) => {
    const ended = scenario === 'campus-share' ? row.requestDetails.endDate < todayAt(now, timezone) :
      timeMs(row.listingSnapshot.endAt) <= now;
    const confirmationClosed = scenario === 'campus-share' ? row.requestDetails.startDate < todayAt(now, timezone) :
      scenario === 'skill-swap' ? timeMs(row.listingSnapshot.startAt) <= now : ended;
    return { ...row, expired: row.status === 'pending' && confirmationClosed || row.status === 'confirmed' && ended,
      overdue: row.status === 'in_progress' && ended };
  };
  const available = (db, listing, period, row, now, confirm) => {
    const result = checkAvailability(db, scenario, listing, { ...row.requestDetails, availabilityId: period.id,
      quantity: row.quantity }, now, timezone, row.consumerId, confirm);
    if (!result.available) {
      if (['OUTSIDE_AVAILABILITY', 'MAX_RENTAL_DAYS'].includes(result.reason)) invalid('requestDetails', 'Outside allowed dates.');
      conflict(result.reason, 'Request cannot be booked for this schedule.', {
        requestedQuantity: result.requestedQuantity, availableQuantity: result.availableQuantity,
      });
    }
  };
  handle('get', '/transactions', (req, db, now) => {
    const user = identity(req, db);
    const q = query(req.query, { ...pageRules, role: oneOf('consumer', 'provider', 'all'), status: oneOf(...statuses),
      listingId: string, from: value => Number.isFinite(timeMs(value)), to: value => Number.isFinite(timeMs(value)),
      sort: oneOf('createdAt', 'updatedAt', 'totalPrice') });
    if (timeMs(q.from) > timeMs(q.to)) fail(400, 'BAD_REQUEST', 'Invalid createdAt range.');
    return paginate(db.transactions.filter(row =>
      (q.role !== 'provider' && row.consumerId === user.id || q.role !== 'consumer' && row.providerId === user.id) &&
      (!q.status || row.status === q.status) && (!q.listingId || row.listingId === q.listingId) &&
      (!q.from || timeMs(row.createdAt) >= timeMs(q.from)) && (!q.to || timeMs(row.createdAt) <= timeMs(q.to)))
      .map(row => view(row, now)), q);
  });
  handle('get', '/transactions/:id', (req, db, now) => {
    identity(req, db);
    const row = get(db.transactions, req.params.id);
    participant(req, db, row);
    return view(row, now);
  });
  handle('post', '/transactions', (req, db, now) => {
    const consumer = identity(req, db);
    if (!consumer.roles.includes('consumer')) forbidden();
    const body = fields(req.body, ['listingId', 'availabilityId', 'quantity', 'requestDetails', 'consumerNote']);
    const listing = ref(db.listings, body.listingId, 'listingId');
    if (consumer.id === listing.providerId) forbidden();
    const period = ref(db.availability.filter(value => value.listingId === listing.id), body.availabilityId, 'availabilityId');
    required(integer(body.quantity, 1), 'quantity');
    optionalText(body.consumerNote, 'consumerNote');
    const details = body.requestDetails === undefined && scenario === 'food-rescue' ? {} : body.requestDetails;
    const pricing = policy.request(listing, period, details, consumer, db, body.quantity);
    const at = now.toISOString();
    const row = {
      id: id('txn'), listingId: listing.id, availabilityId: period.id, consumerId: consumer.id, providerId: listing.providerId,
      quantity: body.quantity, status: 'pending', unitPrice: pricing.unitPrice,
      totalPrice: product(pricing.unitPrice, pricing.multiplier, body.quantity),
      requestDetails: details, consumerNote: body.consumerNote ?? null,
      listingSnapshot: { title: listing.title, categoryId: listing.categoryId, pricingUnit: listing.pricingUnit, ...pricing.snapshot },
      statusHistory: [{ status: 'pending', changedBy: consumer.id, changedAt: at, reason: null }],
      createdAt: at, updatedAt: at, ...pricing.extra,
    };
    available(db, listing, period, row, now, false);
    db.transactions.push(row);
    return view(row, now);
  }, true);
  const transitions = {
    pending: { confirmed: 'provider', rejected: 'provider', withdrawn: 'consumer' },
    confirmed: { in_progress: 'provider', cancelled: 'either' },
    in_progress: { completed: 'provider' },
  };
  handle('patch', '/transactions/:id/status', (req, db, now) => {
    identity(req, db);
    const row = get(db.transactions, req.params.id);
    const user = participant(req, db, row);
    const { status, reason } = fields(req.body, ['status', 'reason']);
    required(statuses.includes(status), 'status');
    optionalText(reason, 'reason');
    const actor = transitions[row.status]?.[status];
    if (!actor) conflict('INVALID_STATUS_TRANSITION', 'This status transition is invalid.');
    if (actor !== 'either' && row[actor + 'Id'] !== user.id) forbidden();
    if (status === 'confirmed') available(db, get(db.listings, row.listingId), get(db.availability, row.availabilityId), row, now, true);
    if (status === 'in_progress') policy.start(row, now, timezone);
    if (status === 'completed') policy.complete?.(row, now);
    const changedAt = now.toISOString();
    row.statusHistory.push({ status, changedBy: user.id, changedAt, reason: reason ?? null });
    Object.assign(row, { status, updatedAt: changedAt });
    return view(row, now);
  }, true);
  handle('get', '/reviews', (req, db) => {
    const q = query(req.query, { ...pageRules, listingId: string, providerId: string, authorId: string,
      transactionId: string, rating: queryInt(1, 5) });
    return paginate(db.reviews.filter(row => ['listingId', 'providerId', 'authorId', 'transactionId']
      .every(key => !q[key] || q[key] === row[key]) && (!q.rating || row.rating === Number(q.rating))), q);
  });
  handle('get', '/reviews/:id', (req, db) => get(db.reviews, req.params.id));
  const reviewFields = (row, body) => {
    const next = { ...row, ...body };
    required(integer(next.rating, 1, 5), 'rating');
    optionalText(next.comment, 'comment');
    Object.assign(row, next);
  };
  handle('post', '/reviews', (req, db, now) => {
    const user = identity(req, db);
    const { transactionId, ...body } = fields(req.body, ['transactionId', 'rating', 'comment']);
    const txn = ref(db.transactions, transactionId, 'transactionId');
    if (txn.consumerId !== user.id) forbidden();
    if (txn.status !== 'completed') conflict('INVALID_STATUS_TRANSITION', 'Complete the transaction before reviewing.');
    if (db.reviews.some(row => row.transactionId === txn.id)) conflict('DUPLICATE_REVIEW', 'A review already exists.');
    const row = { id: id('rev'), transactionId, listingId: txn.listingId, authorId: user.id, providerId: txn.providerId,
      createdAt: now.toISOString(), updatedAt: now.toISOString() };
    reviewFields(row, body);
    db.reviews.push(row);
    return row;
  }, true);
  handle('patch', '/reviews/:id', (req, db, now) => {
    const user = identity(req, db);
    const row = get(db.reviews, req.params.id);
    if (row.authorId !== user.id) forbidden();
    reviewFields(row, fields(req.body, ['rating', 'comment']));
    row.updatedAt = now.toISOString();
    return row;
  }, true);
  return router;
}
