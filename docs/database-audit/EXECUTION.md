# Approved recovery and migration preparation

Canonical database approved by the user: `test` on `cluster0.2klzqi0.mongodb.net`.

The user separately approved a temporary isolated local recovery instance using original `test` and `talkora` names and restricted local backup storage. Off-host storage awaits a destination. Source mutations still require approval of exact proposals. Deletion remains separately gated.

## Execution ledger

- Read executing-plans, TDD and verification-before-completion guidance. Work is operational recovery tooling and preparation in the existing non-main branch; existing user edits remain untouched.
- Preflight verified source MongoDB 8.0, readable oplog and cross-database snapshot support. FCV and active-operation inspection are Atlas-restricted. The Atlas UI project whose connection dialog matches the target host showed the FREE tier, backups OFF and no snapshot/PITR restore points.
- Ruling: use a full replica-set `mongodump --oplog` rather than filtered database dumps. This avoids an application outage for the initial recovery backup and captures concurrent writes. A fresh backup and final execution preconditions under a write freeze are still required before migration.
- Official Database Tools 100.20.1 downloaded and SHA-256 checked against official release metadata. Compatible MongoDB 8.0.40 recovery server selected.
- Encrypted archive successfully created outside Git; DPAPI key recovery and authenticated AES-GCM decryption verified. See `backup-status.json`. Plaintext BSON was streamed directly into encryption rather than written to disk.
- Encryption tests: observed failure before helper existed, then pass for binary round-trip, wrong key and modified archive. Recovery-target tests: observed failure before guard existed, then pass for exclusive loopback host/port and recovery-set identity.
- Read-only snapshot preparation found 14 missing level parents and one missing student parent. Neither source database contains those original parent documents. Local source and archive searches found no MongoDB dump. Atlas backup/PITR is OFF for the matched project; S3 access exposed one configured bucket with no candidate backup objects, while account-wide bucket listing and version listing are denied. Historical recovery is therefore not established from available access.
- Conflicting school/teacher identifiers have differing stored hashes. This does not prove different passwords (salted hashes may differ); no plaintext was tested and no credential was changed. Identity confirmation requested. Preserve both sets of source IDs and credentials pending an auth-compatible design.
- Duplicate lesson candidate: retain referenced lesson `6ad9e214f25f66081f232075` at order 1; conditional proposal moves empty, unreferenced lesson `3a3f93d82c0b4c9a0a8c775d` to order 2. Exact precondition hash and reverse operation are in `mutation-preparation.json`; no source mutation was executed.
- Focused existing unit suite: 27 passed, one failed out of 28. Failure is `curriculumHttpContract.test.ts`, Grade 0 school-admin student creation: expected HTTP 201, received 500. No application implementation changed in this task; this remains a certification blocker requiring diagnosis before production rollout.

## Historical recovery investigation

- Atlas project `English_AI` / `Cluster0` is tied to the target host in its connection dialog. It is FREE, backups are OFF, and the backup screen offered upgrades with no restore points listed. A second visible Atlas project is a different host and contains only `sample_mflix`; it is not a Talkora recovery source. See `atlas-recovery-evidence.json`.
- The configured S3 bucket `talkora-audio-cache` returned 557 current objects and no Mongo backup candidates. `ListBuckets` and bucket versioning returned AccessDenied, so other buckets and prior object versions remain unexamined. No S3 backup was recovered.
- The local search covered 278,747 files and inspected 111 ZIP archives; none contained MongoDB BSON/database-dump archives. It found historical application/configuration copies, including an older clone pointed at `/talkora` on the same host. These are not database backups. See `historical-recovery-discovery.json` and `local-archive-inspection.json`.
- The available source contains reconstructable curriculum implementation/templates. It cannot recreate the missing student's identity, credentials or actual historical progress. The present database still has 12 achievement-unlock records for the absent student, while the four `progresses` documents among the 34 broken references point to two missing level IDs, not to that student. Do not synthesize an account or progress history.
- The newly created encrypted backup is a recovery point for the current state only. It does not restore the already-missing parents/account and is not a historical backup.

## Restore rehearsal result

- `mongorestore --archive --gzip --oplogReplay --stopOnError` restored both databases into an isolated MongoDB 8.0.40 replica set: 75 namespaces, 4,391 documents in `test` and 792 in `talkora`. Collection options, indexes and complete BSON content were compared. All restored document hashes match except four collections changed between the backup capture and later live comparison (`students`, `progresses`, `learningevents`, and the TTL rate-limit bucket collection); these are explicitly recorded for drift review, not overwritten.
- A reversible lesson-order edit was tested only in the recovery copy. Replacing the modified lesson with the full saved BSON before-image returned its SHA-256 to the exact original value; every restored document hash remained unchanged. No source write occurred. The recovery process stopped and its temporary data directory was removed. Full details: `restore-verification.json`.
- This verifies local archive restore and a local rollback path. It does not verify an off-host disaster recovery path because the destination and portable key escrow are still pending.

## Open gates

- Off-host destination and a portable, securely escrowed recovery key. Current DPAPI key protection depends on the Windows user's profile; local verification alone does not establish disaster recovery after machine/profile loss.
- Authoritative historical BSON or restore point for the 14 missing levels and missing student. Historical student progress cannot be established from sources found so far.
- Verified school/teacher identity and credential-preserving account handling.
- Approved full curriculum/achievement mapping and exact mutation list for every source document. No bulk copy or blanket reseed.
- Educator/source/runtime approval for Grades 2 and 3. Grade 2's existing contract is draft/unverified; Grade 3's ten-design review content is not certified runtime implementation.
- Production configuration, live Student Dashboard/AI/unlocking/progress verification and the unresolved regression. No Railway variables, staged changes or production deployments changed during preparation.

## References

[MongoDB mongodump consistency guidance](https://www.mongodb.com/docs/database-tools/mongodump/) and [mongorestore compatibility and oplog replay](https://www.mongodb.com/docs/database-tools/mongorestore/) informed the recovery method. Neither a successful dump nor an archive hash alone is a successful restore rehearsal.
