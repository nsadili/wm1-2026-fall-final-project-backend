# Extending the backend

Start with an instructor-approved design. Describe new entities, their owners, their allowed actors and states, and their API shapes.

Add persisted collections through the seed generator and account for older runtime files where the collection may be missing. Preserve existing fields. Pass all related reads and writes through one store.change operation and throw an ApiError for rejected operations. Derive ownership from the selected identity.

Keep scenario changes in the policy and availability modules. Document new paths, payloads and responses in docs/openapi.js. Test with a temporary data directory and the injectable clock. Exercise allowed and forbidden actors, retries and cancellation where relevant, and restart when adding persistence behavior.
