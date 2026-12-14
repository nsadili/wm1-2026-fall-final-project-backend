# Instructor guide

Install Node 24 and run npm ci and npm test. For each scenario, set SCENARIO, run npm start and open the Swagger UI. Use GET /api/meta to verify the selected scenario. Start each team with its own local instance.

The walkthroughs identify seeded users and listings for demonstrations. To refresh demo dates or restore seed data, stop the server and run npm run reset for the selected scenario. Its runtime file can be backed up before reset.

Exercise each mandatory workflow by switching between the consumer and provider headers. Check Bonus 1 through the standard public API and each actor's protected requests. Bundles, cycles and pickup plans use individual requests and confirmations. Check pagination when grading statistics or matching.
