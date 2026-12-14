import { todayAt, dateMs, timeMs, day, committed, between } from './domain.js';

export function peakOccupancy(transactions, start, end, today) {
  const changes = new Map([[start, 0]]);
  for (const row of transactions) {
    const overdue = row.status === 'in_progress' && row.requestDetails.endDate < today;
    const first = Math.max(start, dateMs(row.requestDetails.startDate));
    const last = overdue ? end : Math.min(end, dateMs(row.requestDetails.endDate));
    if (first > last) continue;
    changes.set(first, (changes.get(first) ?? 0) + row.quantity);
    changes.set(last + day, (changes.get(last + day) ?? 0) - row.quantity);
  }
  let quantity = 0, peak = 0;
  for (const [, change] of [...changes].sort(([a], [b]) => a - b)) {
    quantity += change;
    peak = Math.max(peak, quantity);
  }
  return peak;
}

function slotConflict(db, listing, period, consumerId) {
  const people = [listing.providerId, consumerId].filter(Boolean);
  return db.transactions.some(row => committed(row) &&
    (people.includes(row.providerId) || people.includes(row.consumerId)) &&
    between(timeMs(period.startAt), timeMs(period.endAt), timeMs(row.listingSnapshot.startAt), timeMs(row.listingSnapshot.endAt)));
}

export function availabilityView(db, scenario, listing, period, now, timezone) {
  const today = todayAt(now, timezone);
  const related = db.transactions.filter(row => row.listingId === listing.id);
  const capacity = period.capacity;
  let availableQuantity, expired, overdue = false, commitmentConflict = false;
  if (scenario === 'campus-share') {
    expired = period.endDate < today;
    overdue = related.some(row => row.status === 'in_progress' && row.requestDetails.endDate < today);
    const start = Math.max(dateMs(today), dateMs(period.startDate)), end = dateMs(period.endDate);
    const occupancy = peakOccupancy(related.filter(committed), start, end, today);
    commitmentConflict = start <= end && occupancy > capacity;
    // Listing-level discovery asks whether any one-day rental still fits.
    const boundaries = [start, ...related.filter(committed).filter(row =>
      row.status !== 'in_progress' || row.requestDetails.endDate >= today)
      .map(row => dateMs(row.requestDetails.endDate) + day).filter(value => value >= start && value <= end)];
    availableQuantity = expired ? 0 : Math.max(0, ...boundaries.map(value =>
      capacity - peakOccupancy(related.filter(committed), value, value, today)));
  } else if (scenario === 'skill-swap') {
    expired = timeMs(period.startAt) <= now;
    availableQuantity = slotConflict(db, listing, period) ? 0 : capacity;
  } else {
    expired = timeMs(period.endAt) <= now;
    availableQuantity = Math.max(0, capacity - related.filter(row => committed(row) || row.status === 'completed')
      .reduce((sum, row) => sum + row.quantity, 0));
  }
  return { ...period, availableQuantity, expired, overdue, commitmentConflict,
    requestable: listing.status === 'active' && period.status === 'active' && !expired && availableQuantity > 0 };
}

export function checkAvailability(db, scenario, listing, input, now, timezone, consumerId, confirm = false) {
  const { startDate, endDate, quantity, availabilityId } = input;
  const today = todayAt(now, timezone);
  const dates = scenario === 'campus-share';
  const period = db.availability.find(row => row.listingId === listing.id &&
    (availabilityId ? row.id === availabilityId : dates && row.startDate <= startDate && endDate <= row.endDate));
  let availableQuantity = 0, reason = null;
  if (!confirm && listing.status !== 'active') reason = 'LISTING_INACTIVE';
  else if (!period || period.status !== 'active') reason = 'AVAILABILITY_INACTIVE';
  else if (dates) {
    if (startDate < today) reason = 'AVAILABILITY_EXPIRED';
    else if (startDate < period.startDate || endDate > period.endDate) reason = 'OUTSIDE_AVAILABILITY';
    else if ((dateMs(endDate) - dateMs(startDate)) / day + 1 > listing.attributes.maxRentalDays) reason = 'MAX_RENTAL_DAYS';
    else availableQuantity = Math.max(0, period.capacity - peakOccupancy(db.transactions.filter(row =>
      row.listingId === listing.id && committed(row)), dateMs(startDate), dateMs(endDate), today));
  } else {
    const view = availabilityView(db, scenario, listing, period, now, timezone);
    if (view.expired) reason = 'AVAILABILITY_EXPIRED';
    else if (scenario === 'skill-swap' && slotConflict(db, listing, period, consumerId)) reason = 'SCHEDULE_CONFLICT';
    else availableQuantity = view.availableQuantity;
  }
  if (!reason && quantity > availableQuantity) reason = 'INSUFFICIENT_CAPACITY';
  return { available: reason === null, requestedQuantity: quantity, availableQuantity, reason };
}
