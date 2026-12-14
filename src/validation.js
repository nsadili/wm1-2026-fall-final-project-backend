import { required, optionalText, string, integer, listOf, ref, fields, image, dateMs, timeMs,
  conflict, live, find, day } from './domain.js';

export const listingFields = ['title', 'description', 'categoryId', 'images', 'price', 'quantity', 'status', 'attributes'];
export const units = { 'campus-share': 'day', 'skill-swap': 'session', 'food-rescue': 'package' };
export const conditions = ['new', 'excellent', 'good', 'fair', 'poor'];
export const levels = ['beginner', 'intermediate', 'advanced', 'all'];
export const modes = ['online', 'in-person', 'hybrid'];
export const arrangements = ['free', 'paid', 'exchange'];
const profileKeys = {
  'campus-share': ['universityAffiliation', 'communityMembership', 'collectionLocation'],
  'skill-swap': ['offeredSkillIds', 'desiredSkillIds', 'learningInterests'],
  'food-rescue': ['businessName', 'businessAddress', 'businessType', 'openingHours'],
};
const listingKeys = {
  'campus-share': ['condition', 'maxRentalDays', 'collectionLocation', 'restrictions'],
  'skill-swap': ['skillId', 'level', 'durationMinutes', 'sessionMode', 'acceptedArrangements'],
  'food-rescue': ['originalPrice', 'dietaryTags', 'allergens', 'pickupLocation'],
};

export function updateProfile(user, body, db, scenario, now) {
  fields(body, ['name', 'avatarUrl', 'bio', 'location', 'attributes']);
  const { attributes, ...changes } = body;
  const next = { ...user, ...changes, attributes: { ...user.attributes }, updatedAt: now };
  required(string(next.name, 1, 120), 'name');
  required(next.avatarUrl == null || image(next.avatarUrl), 'avatarUrl');
  for (const key of ['bio', 'location']) optionalText(next[key], key);
  if (attributes !== undefined) Object.assign(next.attributes, fields(attributes, profileKeys[scenario]));
  for (const key of profileKeys[scenario]) {
    const value = next.attributes[key];
    if (key.endsWith('SkillIds')) {
      required(value === undefined || listOf(value, skill => Boolean(find(db.skills, skill))), key);
    } else optionalText(value, key);
  }
  if (scenario === 'skill-swap' && db.listings.some(listing => listing.providerId === user.id &&
      listing.status !== 'archived' && !next.attributes.offeredSkillIds?.includes(listing.attributes.skillId))) {
    conflict('ACTIVE_LISTINGS_EXIST', 'Keep skills offered by existing listings.');
  }
  Object.assign(user, next);
  return user;
}

export function updateListing(row, body, db, scenario, now) {
  fields(body, listingFields);
  const { attributes, ...changes } = body;
  const next = { ...row, ...changes, attributes: { ...row.attributes }, updatedAt: now };
  if (attributes !== undefined) Object.assign(next.attributes, fields(attributes, listingKeys[scenario]));
  const a = next.attributes;
  required(string(next.title, 3, 120), 'title');
  required(string(next.description), 'description');
  required(listOf(next.images, image), 'images');
  required(integer(next.price), 'price');
  required(integer(next.quantity, 1), 'quantity');
  required(['active', 'inactive'].includes(next.status), 'status');
  ref(db.categories, next.categoryId, 'categoryId');
  if (scenario === 'campus-share') {
    required(conditions.includes(a.condition), 'condition');
    required(integer(a.maxRentalDays, 1), 'maxRentalDays');
    required(string(a.collectionLocation), 'collectionLocation');
    optionalText(a.restrictions, 'restrictions');
  } else if (scenario === 'skill-swap') {
    required(next.quantity === 1, 'quantity');
    ref(db.skills, a.skillId, 'skillId');
    required(ref(db.users, row.providerId, 'providerId').attributes.offeredSkillIds?.includes(a.skillId), 'skillId');
    required(levels.includes(a.level), 'level');
    required(integer(a.durationMinutes, 1), 'durationMinutes');
    required(modes.includes(a.sessionMode), 'sessionMode');
    required(listOf(a.acceptedArrangements, value => arrangements.includes(value)) && a.acceptedArrangements.length, 'acceptedArrangements');
  } else {
    required(integer(a.originalPrice, 1) && a.originalPrice > next.price, 'originalPrice');
    required(listOf(a.dietaryTags, value => string(value)), 'dietaryTags');
    required(listOf(a.allergens, value => string(value)), 'allergens');
    required(string(a.pickupLocation), 'pickupLocation');
  }
  const periods = db.availability.filter(value => value.listingId === row.id);
  const requests = db.transactions.filter(value => value.listingId === row.id && live(value));
  if (periods.some(value => value.capacity > next.quantity && scenario !== 'food-rescue')) {
    conflict('AVAILABILITY_CAPACITY', 'Reduce availability capacity before reducing listing quantity.');
  }
  if (scenario === 'campus-share' && requests.some(value => (dateMs(value.requestDetails.endDate) -
      dateMs(value.requestDetails.startDate)) / day + 1 > a.maxRentalDays)) {
    conflict('ACTIVE_TRANSACTIONS_EXIST', 'Rental duration would invalidate an existing transaction.');
  }
  if (scenario === 'skill-swap' && ((periods.length && a.durationMinutes !== row.attributes.durationMinutes) ||
      (requests.length && a.skillId !== row.attributes.skillId) ||
      requests.some(value => !a.acceptedArrangements.includes(value.requestDetails.arrangement)))) {
    conflict('ACTIVE_TRANSACTIONS_EXIST', 'The change would invalidate a slot or transaction.');
  }
  if (scenario === 'food-rescue' && next.quantity !== row.quantity && periods.length) {
    if (periods.some(value => timeMs(value.endAt) <= Date.parse(now))) conflict('AVAILABILITY_EXPIRED', 'Batch has expired.');
    if (db.transactions.some(value => value.listingId === row.id && (live(value) || value.status === 'completed'))) {
      conflict('ACTIVE_TRANSACTIONS_EXIST', 'Batch quantity is locked by reservations.');
    }
    for (const period of periods) period.capacity = next.quantity;
  }
  Object.assign(row, next);
  return row;
}

export function updatePeriod(row, body, db, scenario, listing, now) {
  const dates = scenario === 'campus-share';
  const start = dates ? 'startDate' : 'startAt';
  const end = dates ? 'endDate' : 'endAt';
  fields(body, ['capacity', 'status', start, end]);
  const next = { ...row, ...body };
  const parse = dates ? dateMs : timeMs;
  const first = parse(next[start]), last = parse(next[end]);
  required(Number.isFinite(first), start);
  required(Number.isFinite(last) && (dates ? last >= first : last > first), end);
  required(integer(next.capacity, 1, listing.quantity), 'capacity');
  required(['active', 'inactive'].includes(next.status), 'status');
  if (!dates) {
    next[start] = new Date(first).toISOString();
    next[end] = new Date(last).toISOString();
  }
  const others = db.availability.filter(value => value.listingId === listing.id && value.id !== row.id);
  if (dates && others.some(value => value.startDate <= next.endDate && next.startDate <= value.endDate)) {
    conflict('SCHEDULE_CONFLICT', 'Rental periods cannot overlap.');
  }
  if (scenario === 'skill-swap') {
    required(next.capacity === 1, 'capacity');
    required(last - first === listing.attributes.durationMinutes * 60000, end);
  }
  if (scenario === 'food-rescue') {
    if (others.length) conflict('SCHEDULE_CONFLICT', 'Each batch has one pickup window.');
    required(next.capacity === listing.quantity, 'capacity');
    if (last <= now || (row.endAt && timeMs(row.endAt) <= now)) conflict('AVAILABILITY_EXPIRED', 'Batch has expired.');
  }
  const changed = [start, end, 'capacity', 'status'].some(key => row[key] !== next[key]);
  if (changed && db.transactions.some(value => value.availabilityId === row.id &&
      (live(value) || scenario === 'food-rescue' && value.status === 'completed'))) {
    conflict('ACTIVE_TRANSACTIONS_EXIST', 'Availability is locked by transactions.');
  }
  Object.assign(row, next);
  return row;
}
