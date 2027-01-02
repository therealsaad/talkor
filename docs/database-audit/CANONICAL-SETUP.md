# Database target and credential safeguards

The previously audited serving namespace was `test`; `talkora` is a legacy namespace. Neither is disposable. The planned release target is `talkor`, with migration and cutover subject to separate owner approval and a fresh verified recovery backup.

- Keep the current deployed MongoDB URI unchanged during this code integration. Confirm the real serving namespace privately before any changes.
- The existing optional `TALKORA_CANONICAL_DB` and `TALKORA_CANONICAL_MONGO_HOST` runtime guard must only be enabled after the verified cutover, with the URI containing the same explicit database. Delegated publication retains its own explicit canonical-target requirement.
- Atlas connections do not automatically create indexes or collections, even from development. Plan explicit index changes separately.
- The legacy destructive demo seed requires both a disposable loopback demo database and `--allow-destructive-local-seed`. The legacy Postman credential reset helper is restricted to an explicitly acknowledged local fixture.
- Bulk PIN replacement remains disabled. The PIN migration script is read-only; credential repairs use the verified account recovery workflow.
- Do not copy credentials to Git or logs. Do not restore, delete, migrate, seed, or publish against production as part of a merge.

No classroom data is changed by this integration.
