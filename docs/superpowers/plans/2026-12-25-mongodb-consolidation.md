# Talkora MongoDB Consolidation Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task after explicit user approval. Steps use checkbox syntax for tracking.

**Goal:** One production database preserving every account, curriculum record, KG record, learning memory and progress document.

**Architecture:** Keep existing `test` on `cluster0.2klzqi0.mongodb.net` as canonical. Preserve existing IDs and reconcile reviewed unique `talkora` content through an explicit mapping manifest; keep source material recoverable until separately approved retirement.

**Tech Stack:** MongoDB Atlas, native MongoDB driver, Mongoose, Node/TypeScript, Railway.

**Spec:** User's eight requirements; evidence in `docs/database-audit/AUDIT.md` and `audit.json`.

## Global Constraints

- Do not create another development database.
- No database writes, consolidation, deletion or deployment changes before approval.
- Preserve accounts, schools, teachers, KG, curriculum, learning memory and student progress.
- No blanket reseeding, dropDatabase, syncIndexes, migration-on-start or automatic account merging.
- Preserve unrelated local edits and Railway's 30 existing staged changes.

## Review Focus

- Same school code/email with different IDs requires verified identity and credential preservation.
- Same grade/level number can represent different curricula; never merge on number alone.
- Historical progress referencing missing levels cannot be repaired by guessing.
- A restore after new student activity must retain those post-cutover events.
- Active legacy content without modern metadata is not automatically publishable.

## Task 1: Verify a recoverable backup before migration

**Files:** Produce an encrypted backup bundle outside Git and a verification manifest; do not put student data in this repository.

- [ ] Inspect the actual target cluster's tier, topology, version/FCV and existing backup/PITR settings through the correct Atlas project. The currently connected Atlas plugin exposes another data set; do not use its backup settings as evidence.
- [ ] Install compatible MongoDB Database Tools on an authorized workstation; neither mongodump nor mongorestore was found on PATH in this audit.
- [ ] Arrange a maintenance window and stop all writers to both databases: backend replicas, jobs, administrators and scripts. Wait for in-flight requests to finish. Existing TTL indexes may still expire records: capture their options and account explicitly for transient rate-limit/cache data.
- [ ] Record final full counts, ordered BSON-aware document hashes, indexes/validators and namespace inventory. Use a protected secret config file and password prompt, never credentials in logs or shell history.
- [ ] Under the write freeze, run separate BSON backups for `test` and `talkora`, e.g. `mongodump --config=<protected-config> --db=test --archive=<secure-dir>/test.archive.gz --gzip`, then the corresponding talkora command. Config URI must not contain a conflicting database path. Check both exit codes and retain logs. Do not use mongoexport as the backup.
- [ ] Hash each archive with SHA-256, store an encrypted off-host copy with restricted access, and read back/hash that copy. Include tool/server versions and UTC capture boundaries in the manifest.
- [ ] Verify BSON readability and restore both original namespaces only in a separately approved disposable recovery environment or an existing approved restore target. This plan does not authorize creating a development database. If no recovery target is approved, stop: backup status remains unverified. Compare full document hashes, counts, metadata and indexes; test credential and progress continuity with authorized accounts. Record duration and failures. A matching archive hash alone is not restore verification.
- [ ] If avoiding a write freeze, use a supported Atlas consistent snapshot/PITR method or full replica-set `mongodump --oplog` with full `mongorestore --oplogReplay`, subject to actual tier/privileges. Do not combine `--oplog` with database-filtered dumps. [MongoDB backup guidance](https://www.mongodb.com/docs/database-tools/mongodump/).

**Gate:** No migration until a restore verification manifest is reviewed and accepted. No backup was created or verified during this audit.

## Task 2: Produce a deterministic merge manifest

**Files:** Prepare a restricted manifest with source/target IDs, field changes, source hashes and reversible before-images; implement a separately reviewed native-driver migrator only after approval.

- [ ] Re-audit under freeze; review drift from audit.json. Account for source-only collections and every source document, including empty-collection metadata. Audit unique-index filters/collation and all schema refs, nested arrays and static/string IDs before applying.
- [ ] Review the matching school code, teacher email and eight achievement keys across databases. Confirm tenant identity and account credentials with authorized staff. Preserve differing credential material securely; do not discard a functioning login during identity consolidation. If identity is unresolved, block the account merge.
- [ ] Keep canonical test class IDs for Grades 4–10. Map talkora classes to those IDs only with review of progress/class links. Preserve the one talkora student and its progress/learning events, either with its existing IDs or an approved identity map. Expected account totals before identity resolution are 86 students, six teachers and three schools.
- [ ] Preserve all test records unchanged initially. For each talkora curriculum record decide whether genuinely equivalent, a retained legacy version or unique curriculum. Preserve source ObjectIds where possible; any changed ID requires a complete mapping and recursive reference rewrite. Allocate legacy level numbers outside occupied numbers only after checking routes/order/unit constraints. Do not overwrite Grade 4 authored curriculum or treat duplicated Grade 4 content as higher-grade approval.
- [ ] Resolve test's two lessons at one (levelId,order) without deleting either record: compare content and incoming references, then approve a distinct order or explicit alias. Recover 14 missing parent levels and one missing student from authoritative backups if available; otherwise record unresolved historical references and block production-readiness signoff. Do not synthesize accounts or erase achievements/progress.
- [ ] Assign explicit legacy curriculum versions and stable activity keys, validate all target unique constraints including sparse/partial indexes, and document every index addition/removal. Never copy talkora's obsolete school-wide student-roll uniqueness to test.
- [ ] Approve exact per-collection insert/update/unchanged totals and complete before/after reference counts. Preserve source fields not represented by current schemas using native BSON operations.

**Gate:** Every source document has a reviewed disposition and every historical record is retained or losslessly mapped. No blanket upsert by name/number.

## Task 3: Validate curriculum and backend configuration

**Files:** `docs/database-audit/grade3-publication-draft.json`, proposed `backend/src/config/env.ts`, `backend/src/config/db.ts`, and `backend/.env.example` changes.

- [ ] Review Grade 3's ten proposed enrichment levels, ten lessons and 50 activities. Offline Mongoose validation uses temporary IDs only. Obtain educator approval; if textbook curriculum is required, supply the approved syllabus and source pages before publication. The two existing starter units and ten client design drafts are not approved production content.
- [ ] Bind symbolic curriculum keys to once-generated ObjectIds in the approved manifest, validate every reference, and run the complete student lesson/voice/progress flow. Preserve draft/UPCOMING status until the publication gate passes. Enable client playable routes only after matching backend content and assets work.
- [ ] Address Grade 2's missing records separately before claiming all KG–10 levels work. Review every implemented runtime against database readiness; preserve all planned/draft material without mislabeling it published.
- [ ] Implement explicit URI path validation and fail startup for missing path/unexpected database. Pass `dbName:'test'`, `autoIndex:false`, `autoCreate:false`; reject a conflicting path rather than silently overriding it. Test missing path, wrong host/database, valid explicit path and secret-redacted errors. Keep any dedicated unit-test URI isolated from production settings without creating a database during these checks.
- [ ] Use `backend-railway.env.proposed` as the production configuration template. Preserve existing secrets and authSource requirements. Current code ignores MONGODB_DATABASE; URI `/test` works without waiting for the proposed code change.
- [ ] Inspect Railway's latest live deployment variables through an authorized view that reveals only hostname/database and verify the running revision. OAuth currently reveals names only. Review failed-deployment build/start settings and all unrelated staged changes separately. Do not commit the pre-existing staged patch.

## Task 4: Approved execution and production acceptance

- [ ] Keep all writers paused, verified backups available, and exact source hashes matching. Use a single authorized migration operator and majority-acknowledged batches with transaction boundaries appropriate to the verified topology.
- [ ] Execute only manifest operations with precondition checks; log IDs, before-images and batch status securely. Stop on any mismatch. Retry idempotently only when the recorded operation result proves it is safe.
- [ ] Build reviewed indexes explicitly after collision checks; retain index before-images. Never run application seed scripts or their dry-run variants that call connectDatabase with autoIndex enabled.
- [ ] Repeat counts, full BSON-aware hashes for unchanged records, reference/invariant checks and all student/staff/KG/learning-memory acceptance flows. No unexplained lost document, credential change, reset progress or new dangling reference is acceptable.
- [ ] Apply only approved Railway changes to the intended service; `/health/ready` must succeed, then verify actual runtime host/database through restricted logging without secrets. Reopen traffic only after acceptance.
- [ ] Capture post-cutover activity and retain both backups, manifest and untouched source database through an agreed observation window. Remove backend access to talkora only when approved. Deleting talkora is a separate explicit approval after verified recovery and observation; no deletion is included in this plan.

## Rollback

Before reopening traffic: stop on any failed invariant, use the signed migration log to undo inserted IDs and restore before-images/index definitions under the write freeze. Verify baseline hashes/counts and existing account/progress flows before reopening. Because test stays canonical, changing the URI back does not undo database changes.

After reopening traffic: immediately freeze writers and capture all post-cutover data plus logs before recovery. Reconcile that data against the manifest; never restore a pre-migration archive over new student progress. Prefer a verified reverse migration preserving new records. Any full restore into an existing production namespace is destructive and requires explicit approval of the exact scope, reconciliation and downtime. Retain current backups first; no automatic `--drop` command is provided.

Rollback triggers: account/PIN/login regression, failed KG flow, lost or altered progress/memory, duplicate uniqueness failure, unexplained count/hash changes, unresolved references required by runtime, failed readiness or new write errors. RPO is zero acknowledged student writes under a maintained freeze; RTO must be measured by the approved restore rehearsal, not guessed.

## Approval requested

Approve the canonical `test` decision and this staged approach. Database writes remain blocked until the backup verification, exact identity/curriculum mapping and final mutation manifest are available for review. Approval of this plan alone does not authorize deletion or a recovery database.
