# Student PIN stability and safe rollout

A five-digit PIN is a string (leading zeroes are significant). It never expires automatically. A PIN is distinct from a JWT session, which expires or is revoked independently. Do not use the demo seed or the retired bulk PIN replacement command on production.

## Deployment sequence
1. Deploy this backward-compatible backend and staff frontend with the existing JWT_SECRET unchanged. Verify service health. Keep the old backend drained before changing lookup configuration.
2. Provision a strong, randomly generated, durable PIN_LOOKUP_SECRET via Railway's secret store. Do not reuse JWT_SECRET or rotate the PIN key during normal application deployments. All backend replicas must use the same value. Keep a secure recovery copy.
3. If the old lookup key came from JWT_SECRET, retain its exact original value as PIN_LOOKUP_LEGACY_SECRET in the secret store before rotating JWT signing. If a historical dedicated lookup secret was used, retain that instead. A reference to a mutable JWT_SECRET is not a durable snapshot. Until that original key has been retained or all legacy records migrated, **do not rotate JWT_SECRET**.
4. Old digests are accepted only with the matching bcrypt hash, then atomically promoted to the primary lookup. Record version is marked primary. No PIN reset takes place. Check aggregate counts with the read-only migrate:student-pins command. Retain the legacy key until all old digests are migrated (including inactive records), then remove it through a controlled rollout.
5. Verify a previously issued dedicated demo PIN before and after redeployment and again after a controlled backend restart. Do not use real learner PINs for test accounts or reset a real student to perform QA. Regression tests use disposable MongoDB and synthetic accounts.

For a student with missing or stale lookup, open School > Students > student profile > Repair existing student PIN. The authorized school admin enters the current five-digit PIN privately; bcrypt must match that specific learner. No new password, session version, or progress is changed. A conflicting PIN or incorrect proof is rejected. If no valid existing PIN can be verified, only a deliberately confirmed individual reset can recover access. Do not enumerate PINs, export credential hashes, bulk-reset, or copy secrets into Git/chat/logs.

Reset events record actor role, ID and UTC time atomically on the student document and are not exposed in the normal roster. They remain with the student record (hard deletion removes it). Keep the existing protection and retention policy for student records. Existing KG authorization and lesson progress remain unchanged.
