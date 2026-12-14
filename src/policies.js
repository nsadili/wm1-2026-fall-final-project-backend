import { day, dateMs, timeMs, todayAt, fields, required, optionalText, product, conflict, ref } from './domain.js';

export const policies = {
  'campus-share': {
    request(listing, _period, details) {
      fields(details, ['startDate', 'endDate']);
      const first = dateMs(details.startDate), last = dateMs(details.endDate);
      required(Number.isFinite(first), 'startDate');
      required(Number.isFinite(last) && last >= first, 'endDate');
      const days = (last - first) / day + 1;
      required(days <= listing.attributes.maxRentalDays, 'endDate');
      return { unitPrice: listing.price, multiplier: days, snapshot: { collectionLocation: listing.attributes.collectionLocation,
        startDate: details.startDate, endDate: details.endDate } };
    },
    start(row, now, timezone) {
      const today = todayAt(now, timezone);
      if (today < row.requestDetails.startDate || today > row.requestDetails.endDate) timing();
    },
  },
  'skill-swap': {
    request(listing, period, details, consumer, db, quantity) {
      fields(details, ['arrangement', 'offeredSkillId', 'learningObjectives']);
      required(quantity === 1, 'quantity');
      required(listing.attributes.acceptedArrangements.includes(details.arrangement), 'arrangement');
      optionalText(details.learningObjectives, 'learningObjectives');
      if (details.arrangement === 'exchange' || details.offeredSkillId !== undefined) {
        ref(db.skills, details.offeredSkillId, 'offeredSkillId');
        required(consumer.attributes.offeredSkillIds?.includes(details.offeredSkillId), 'offeredSkillId');
      }
      if (details.arrangement === 'exchange') {
        const provider = ref(db.users, listing.providerId, 'providerId');
        required(provider.attributes.desiredSkillIds?.includes(details.offeredSkillId), 'offeredSkillId');
      }
      return { unitPrice: details.arrangement === 'paid' ? listing.price : 0, multiplier: 1,
        snapshot: { startAt: period.startAt, endAt: period.endAt, skillId: listing.attributes.skillId,
          sessionMode: listing.attributes.sessionMode, durationMinutes: listing.attributes.durationMinutes } };
    },
    start(row, now) {
      if (now < timeMs(row.listingSnapshot.startAt) || now >= timeMs(row.listingSnapshot.endAt)) timing();
    },
  },
  'food-rescue': {
    request(listing, period, details, _user, _db, quantity) {
      fields(details, ['pickupNote']);
      optionalText(details.pickupNote, 'pickupNote');
      return { unitPrice: listing.price, multiplier: 1,
        extra: { savings: product(listing.attributes.originalPrice - listing.price, quantity) },
        snapshot: { startAt: period.startAt, endAt: period.endAt, originalPrice: listing.attributes.originalPrice,
          pickupLocation: listing.attributes.pickupLocation } };
    },
    start(row, now) {
      if (now >= timeMs(row.listingSnapshot.endAt)) timing();
    },
    complete(row, now) {
      if (now < timeMs(row.listingSnapshot.startAt)) timing();
    },
  },
};

function timing() {
  conflict('INVALID_TRANSACTION_TIME', 'This action is outside the allowed schedule.');
}
