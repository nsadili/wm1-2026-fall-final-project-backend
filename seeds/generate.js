import { emptyData } from '../src/storage/jsonStore.js';
import { todayAt, dateMs, day } from '../src/domain.js';
import { units } from '../src/validation.js';
import { policies } from '../src/policies.js';

const catalogues = {
  'campus-share': ['Photography|DSLR camera|Tripod', 'Electronics|Arduino kit|USB microscope',
    'Audio|Podcast microphone|Field recorder', 'Presentation|Mini projector|Portable screen',
    'Sports|Badminton set|Yoga mat', 'Camping|Two-person tent|Sleeping bag', 'Books|Design handbook|Calculus workbook',
    'Tools|Soldering station|Precision screwdriver set', 'Art|Watercolor kit|Drawing board', 'Events|Folding table|LED lantern'],
  'skill-swap': ['Programming|JavaScript basics|Python exercises|Git workflows|SQL basics', 'Design|Typography|Figma|Color theory|Layout',
    'Languages|English conversation|Azerbaijani writing|French practice|German vocabulary',
    'Music|Guitar chords|Piano practice|Rhythm|Ear training', 'Math|Calculus|Statistics|Linear algebra|Discrete math',
    'Media|Video editing|Portrait lighting|Audio recording|Photo editing', 'Study|Note taking|Research methods|Exam planning|Reading',
    'Career|Interview practice|CV writing|Presentations|Portfolio review', 'Crafts|Origami|Watercolor|Sketching|Sewing',
    'Wellness|Stretching|Chess|Meal planning|Running technique'],
  'food-rescue': ['Bakery|Sourdough loaf|Sesame bagels', 'Produce|Seasonal vegetable box|Mixed fruit basket',
    'Meals|Vegetable pilaf|Lentil soup', 'Cafe|Spinach pastry|Cheese sandwich', 'Desserts|Apple tart|Chocolate muffin',
    'Pantry|Chickpea pack|Rice bundle', 'Dairy|Plain yogurt|Fresh curd', 'Deli|Roasted pepper wrap|Herb salad'],
};
const given = ['Aylin', 'Murad', 'Leyla', 'Nigar', 'Emil', 'Sabina', 'Orkhan', 'Zahra', 'Rauf', 'Narmin'];
const family = ['Mammadova', 'Aliyev', 'Hasanova', 'Huseynli', 'Karimov', 'Ismayilova'];
const code = (prefix, index) => prefix + '-' + String(index + 1).padStart(3, '0');

export function generateSeed(scenario, clock, timezone = 'Asia/Baku') {
  const db = emptyData(scenario, clock);
  const now = clock();
  const base = dateMs(todayAt(now, timezone));
  const skill = scenario === 'skill-swap', food = scenario === 'food-rescue';
  const timestamp = (offset, hour = 5) => new Date(base + offset * day + hour * 3600000).toISOString();
  const date = offset => timestamp(offset, 0).slice(0, 10);
  const createdAt = timestamp(-150);
  let randomState = 2302;
  const random = max => {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
    return randomState % max;
  };
  const groups = catalogues[scenario].map(group => group.split('|'));
  for (const [i, [name, ...items]] of groups.entries()) {
    db.categories.push({ id: code('cat', i), name, description: name + ' catalogue', imageUrl: '/images/' + scenario + '.svg' });
    if (skill) for (const item of items) db.skills.push({
      id: code('skl', db.skills.length), name: item, description: 'Practice ' + item.toLowerCase(), categoryId: code('cat', i),
    });
  }
  const userCount = skill || food ? 30 : 25;
  for (let i = 0; i < userCount; i++) {
    const name = given[i % given.length] + ' ' + family[(i + Math.floor(i / given.length)) % family.length];
    const attributes = skill ? { offeredSkillIds: i < 20 ? [code('skl', i)] : [],
      desiredSkillIds: i < 20 ? [code('skl', i < 3 ? (i + 2) % 3 : (i + 1) % 20)] : [] } :
      food && i < 20 ? { businessName: given[i % 10] + ' Market', businessAddress: (i + 1) + ' Campus Road',
        businessType: 'Cafe and market', openingHours: '09:00–18:00' } :
      !food && i % 2 === 0 ? { universityAffiliation: 'ADA University', collectionLocation: 'Student Center' } : {};
    db.users.push({ id: code('usr', i), name, email: code('usr', i) + '@example.test', avatarUrl: null,
      roles: i < 20 ? ['consumer', 'provider'] : ['consumer'], location: 'Baku', attributes, createdAt, updatedAt: createdAt });
  }
  const listingCount = 80;
  for (let i = 0; i < listingCount; i++) {
    const providerIndex = !skill && i === 1 ? 0 : i % 20;
    const group = groups[i % groups.length];
    const offeredSkill = skill ? db.skills[providerIndex] : undefined;
    const item = offeredSkill?.name ?? group[1 + Math.floor(i / groups.length) % (group.length - 1)];
    const title = item + (i < groups.length ? '' : skill ? ' practice group ' + (Math.floor(i / 20) + 1) :
      food ? ' pickup batch ' + (i + 1) : ' set ' + (Math.floor(i / groups.length) + 1));
    const quantity = skill ? 1 : food ? 3 + random(5) : 3;
    const price = food ? 150 + random(650) : i % 4 === 0 ? 0 : 200 + random(1300);
    const attributes = skill ? { skillId: offeredSkill.id, level: ['beginner', 'intermediate', 'advanced'][i % 3],
      durationMinutes: 60, sessionMode: i % 2 ? 'online' : 'in-person', acceptedArrangements: ['free', 'paid', 'exchange'] } :
      food ? { originalPrice: price + 200 + random(700), dietaryTags: i % 3 ? ['vegetarian'] : [],
        allergens: [0, 3, 4, 6].includes(i % groups.length) ? ['milk'] : [], pickupLocation: 'Counter ' + (i % 7 + 1) + ', Campus Road' } :
      { condition: i % 3 ? 'good' : 'excellent', maxRentalDays: 7, collectionLocation: i % 2 ? 'Library desk' : 'Student Center' };
    const listing = { id: code('lst', i), providerId: code('usr', providerIndex), categoryId: offeredSkill?.categoryId ?? code('cat', i % groups.length),
      title, description: skill ? 'A one-hour guided session covering ' + item.toLowerCase() + '.' :
        food ? 'Simulated surplus ' + item.toLowerCase() + ' available for pickup at the listed counter.' :
        'Borrow this ' + item.toLowerCase() + ' for coursework or a student activity. Collect it at the indicated location.',
      images: ['/images/' + scenario + '.svg'], price, pricingUnit: units[scenario], quantity,
      status: i >= 77 ? 'archived' : i >= 74 ? 'inactive' : 'active', attributes, createdAt, updatedAt: createdAt };
    db.listings.push(listing);
    function window(offset, hour, duration = 1) {
      const period = { id: code('avl', db.availability.length), listingId: listing.id, capacity: quantity, status: 'active',
        ...(skill || food ? { startAt: timestamp(offset, hour), endAt: timestamp(offset, hour + duration) } :
          { startDate: date(offset), endDate: date(offset + duration - 1) }) };
      db.availability.push(period);
      return period;
    }
    function transaction(period, state, consumerIndex, unitsRequested = 1, scheduleDay, arrangement = 'free') {
      const consumer = db.users[consumerIndex];
      const details = skill ? { arrangement } : food ? {} : { startDate: date(scheduleDay), endDate: date(scheduleDay) };
      const priced = policies[scenario].request(listing, period, details, consumer, db, unitsRequested);
      const start = skill || food ? Date.parse(period.startAt) : Date.parse(timestamp(scheduleDay));
      const at = ms => new Date(ms).toISOString();
      const requestAt = Math.min(now.getTime() - 60000, start - day);
      const history = [{ status: 'pending', changedBy: consumer.id, changedAt: at(requestAt), reason: null }];
      const add = (status, time, changedBy = listing.providerId) => history.push({ status, changedBy, changedAt: at(time), reason: null });
      if (['confirmed', 'in_progress', 'completed', 'cancelled'].includes(state)) add('confirmed', requestAt + 1000);
      if (['in_progress', 'completed'].includes(state)) add('in_progress', start);
      if (state === 'completed') add(state, start + 1800000);
      if (['rejected', 'withdrawn', 'cancelled'].includes(state)) add(state, requestAt + 2000, state === 'withdrawn' ? consumer.id : listing.providerId);
      const row = { id: code('txn', db.transactions.length), listingId: listing.id, availabilityId: period.id, consumerId: consumer.id,
        providerId: listing.providerId, quantity: unitsRequested, status: state, unitPrice: priced.unitPrice,
        totalPrice: priced.unitPrice * priced.multiplier * unitsRequested, requestDetails: details,
        listingSnapshot: { title, categoryId: listing.categoryId, pricingUnit: listing.pricingUnit, ...priced.snapshot },
        consumerNote: null, statusHistory: history, createdAt: history[0].changedAt, updatedAt: history.at(-1).changedAt, ...priced.extra };
      db.transactions.push(row);
      if (state === 'completed' && db.reviews.length < 50) {
        const when = at(start + 3600000);
        db.reviews.push({ id: code('rev', db.reviews.length), transactionId: row.id, listingId: listing.id, authorId: consumer.id,
          providerId: listing.providerId, rating: 3 + random(3), comment: ['Clear instructions.', 'Easy to arrange.', 'Good experience.'][random(3)],
          createdAt: when, updatedAt: when });
      }
    }
    const consumer = 20 + i % (userCount - 22);
    const start = 2 + i % 23;
    if (food) {
      const historical = i >= 25;
      const period = window(historical ? -i : start, 8 + i % 4, 3);
      if (historical) {
        transaction(period, i === 25 ? 'in_progress' : 'completed', consumer, i % 2 ? quantity : 1);
        if (i % 4 === 0) transaction(period, 'completed', 20 + (i + 1) % (userCount - 22));
        if (i % 3 === 0) transaction(period, i % 2 ? 'rejected' : 'withdrawn', 20 + (i + 2) % (userCount - 22));
      } else if (i >= 3) {
        transaction(period, 'confirmed', consumer, i % 2 ? quantity : 1);
        transaction(period, 'pending', 20 + (i + 1) % (userCount - 22));
        if (i % 3 === 0) transaction(period, 'cancelled', 20 + (i + 2) % (userCount - 22));
      }
    } else if (skill) {
      const initial = window(start, 8 + i % 8);
      const adjacent = window(start, 9 + i % 8);
      const past = window(-i - 2, 8);
      transaction(past, i === 3 ? 'in_progress' : 'completed', consumer, 1, undefined, i % 2 ? 'paid' : 'free');
      if (i === 4) transaction(adjacent, 'confirmed', 27);
      if (i === 5) transaction(adjacent, 'rejected', 27);
      if (i === 6) transaction(adjacent, 'withdrawn', 27);
      if (i >= 3 && i < 35) {
        transaction(initial, 'pending', consumer);
        if (i % 4 === 0) transaction(initial, 'pending', 20 + (i + 1) % (userCount - 22));
        if (i % 5 === 0) transaction(adjacent, 'cancelled', 20 + (i + 2) % (userCount - 22));
      }
    } else {
      const future = window(1, 0, 32);
      if (i < 40) {
        const past = window(-i - 15, 0, 10);
        const overdue = i === 3;
        transaction(past, overdue ? 'in_progress' : 'completed', consumer, 1, -i - 14);
        if (i % 2 === 0) transaction(past, 'completed', 20 + (i + 1) % (userCount - 22), 1, -i - 13);
      }
      if (i >= 3 && i < 33) {
        transaction(future, 'confirmed', consumer, 1, start);
        transaction(future, 'pending', 20 + (i + 1) % (userCount - 22), 1, start);
      } else if (i >= 33 && i < 37) {
        transaction(future, ['withdrawn', 'rejected', 'cancelled'][i % 3], consumer, 1, start);
      }
    }
  }
  return db;
}

