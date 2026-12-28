# Canonical Talkora database setup

The verified live cluster is English_AI / Cluster0. The canonical classroom database is `test` on `cluster0.2klzqi0.mongodb.net`. Its name is historical; it is not a disposable test fixture. `talkora` is a legacy namespace, not a second application database.

## Configure local and Railway

Use the existing protected connection credentials in `backend/.env` or Railway's backend production service. Do not copy credentials into Git, build logs or the frontend.

```dotenv
MONGODB_URI=mongodb+srv://YOUR_DB_USER:YOUR_DB_PASSWORD@cluster0.2klzqi0.mongodb.net/test?retryWrites=true&w=majority
MONGODB_DATABASE=test
```

Use the actual existing query options. Preserve all other environment variables. The runtime explicitly sets `dbName: test` for the verified cluster even if an older URI omits the path. An explicit conflicting path or database variable, another remote cluster, or a loopback connection in production fails before a database command. Production and development connections to the verified Atlas target disable automatic model index and collection creation. Local integration fixtures remain possible, but are never the classroom database.

The legacy `pnpm seed` command and Postman demo reset helper are blocked on real Atlas data. They are destructive development tools, not production publication mechanisms. Never run the legacy seeder to add classes. Do not run raw migrations or bulk delete student history.

## Release verification

1. Confirm production variables privately; never disclose the URI. Do not apply unrelated staged Railway changes.
2. Run backend targeted tests, full build, CI and config-only production preflight. Verify the non-secret startup message confirms database `test` and canonical Atlas target.
3. Compare authorized student, school and teacher accounts and saved progress; run real authorized login, lesson, voice and progress flows.
4. Use existing per-level release tooling and its exact target, media, assessment, curriculum and device approvals. Do not publish placeholder content or overwrite KG. Class 2 levels 1–3 have a separate protected release procedure in `docs/class2-release-review`.
5. Keep the legacy namespace off all runtime connection paths. It is not safe to drop merely because its count is smaller. Confirm source-only records are retired or migrated with explicit approval and a recoverable backup first.

## Live audit on 2026-12-28

The approved read-only Atlas audit found 91 students, 5 teachers, 2 schools, 65 levels, 69 lessons, 635 activities and 48 progress records in `test`. The legacy namespace contains 1 student, 1 teacher, 1 school, 70 levels, 70 lessons, 631 activities and 1 progress record. Both lack Class 2 and 3 curriculum classes. The canonical database has 14 orphan lessons, 8 broken progress-level references, 12 orphan achievement unlocks and 1 duplicate lesson-position group. The missing original identifiers are absent in both namespaces. Do not invent records or claim these findings were fixed by connection hardening.

This change defines and protects the target; it does not write, consolidate or delete any Atlas document. Live publishing and data recovery remain separate gated operations.
