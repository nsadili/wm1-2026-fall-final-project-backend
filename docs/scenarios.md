# Scenario walkthroughs

Use Swagger UI or direct HTTP calls. Reset the selected scenario first if these examples have already been booked. Each POST to /api/transactions uses the consumer's X-User-Id. Use the provider ID for confirmation.

## CampusShare

1. Browse lst-001 and lst-002. Both belong to usr-001. Select a shared inclusive day from their future availability.
2. Check each listing with GET /listings/{id}/availability/check. Calculate the combined price from the daily price, quantity and inclusive duration.
3. As usr-021, post separate requests with each period ID and the chosen startDate and endDate. As usr-001, confirm them independently.
4. On the scheduled date, the provider marks the transaction in_progress, then marks it completed on return. The consumer can then review it.

## SkillSwap

1. Compare offeredSkillIds and desiredSkillIds for usr-001, usr-002 and usr-003. Browse lst-001 through lst-003 with arrangement=free.
2. Choose the first future slot on each listing. Have usr-002 request lst-001, usr-003 request lst-002, and usr-001 request lst-003. Each sends arrangement=free in requestDetails.
3. Switch to each provider identity and confirm its request. During the slot, the provider can mark the session in_progress and subsequently complete it.
4. For an ordinary paid session use arrangement=paid. For reciprocal exchange, send arrangement=exchange and an offeredSkillId that the provider wants.

## FoodRescue

1. As usr-021, reserve stock from lst-001 and lst-002 using their pickup windows. Optionally supply requestDetails.pickupNote.
2. Confirm each request as the corresponding provider. Fetch the consumer's confirmed and in_progress transactions. Use listingSnapshot.startAt, endAt and pickupLocation to plan pickups.
3. As provider, mark a reservation in_progress to indicate readiness, then completed at pickup. Savings use the locked prices.
4. Inspect lst-004 for reserved stock and the historical batches for expiry and permanently consumed stock.
