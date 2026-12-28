# Talkora read-only database audit

Observed 2026-12-25T10:37:06.341Z to 2026-12-25T10:37:16.748Z. Host: `cluster0.2klzqi0.mongodb.net`. No database writes, new databases, index creation, consolidation or deletion performed.

## Recommendation

Keep existing `test` as the canonical production database. Its name does not make it disposable: it contains the operational accounts, KG history, memory and progress. Consolidate reviewed unique records from `talkora` into it after approval. Renaming to `talkora` offers no functional advantage and would require moving the larger, actively used data set.

Local backend uses `test`: backend/.env has an empty URI database path and src/config/db.ts passes no dbName. MONGODB_DATABASE is not consumed by that connection function. Railway service talkor in fabulous-vibrancy has MONGODB_URI, but OAuth hides its value; deployed database selection remains UNVERIFIED. The latest listed deployment is FAILED (2026-12-18); there are 30 pre-existing staged changes. Do not accept those changes as part of this migration.

## Collection counts

| Collection | test | talkora |
|---|---:|---:|
| academicevents | 0 | absent |
| academicinterventions | 0 | absent |
| academicperiods | 0 | absent |
| achievements | 12 | 8 |
| achievementunlocks | 212 | 0 |
| activities | 635 | 631 |
| activityattempts | 178 | 0 |
| announcements | 0 | absent |
| assessments | 0 | absent |
| assignments | 0 | absent |
| audiocaches | 143 | absent |
| class1introvisits | 0 | absent |
| class1volumeintrovisits | 0 | absent |
| classroomattendancesessions | 0 | absent |
| conversations | 60 | 0 |
| curriculumassignments | 0 | absent |
| curriculumclasses | 9 | 7 |
| curriculummilestones | 0 | absent |
| dailychallenges | 0 | 0 |
| guidedclassroomprogresses | 1 | absent |
| guidedlearningmemories | 0 | absent |
| guidedschoolreleases | 0 | absent |
| guidedstudentconsents | 0 | absent |
| guidedunitschoolreleases | 0 | absent |
| homepractices | 3 | absent |
| homeworks | 0 | absent |
| kgalphabetattempts | 243 | absent |
| kgalphabetprogresses | 21 | absent |
| kgalphabetsubmissions | 0 | absent |
| kgclassassignments | 1 | absent |
| kgcontinuationattempts | 166 | absent |
| kgcontinuationprogresses | 7 | absent |
| kgintroplaybacks | 1 | absent |
| kglevel2attempts | 107 | absent |
| kglevel2progresses | 9 | absent |
| learningevents | 1694 | 2 |
| lessons | 69 | 70 |
| levels | 65 | 70 |
| mistakerecords | 19 | 0 |
| personalizedlearningplans | 0 | absent |
| progresses | 46 | 1 |
| pronunciationscores | 0 | absent |
| rewards | 0 | absent |
| schoolauditevents | 0 | absent |
| schoolclassallocationlocks | 0 | absent |
| schoolclassdivisions | 80 | absent |
| schoolevents | 1 | absent |
| schools | 2 | 1 |
| studentannouncementreceipts | 0 | absent |
| studentmemories | 23 | 0 |
| students | 85 | 1 |
| talkora_rate_limit_buckets | 4 | absent |
| teacherresourceusages | 0 | absent |
| teachers | 5 | 1 |
| teacherteachingplans | 0 | absent |
| teacherteachingsessions | 0 | absent |
| teachingplans | 0 | absent |
| voicesessions | 478 | 0 |

## Curriculum comparison

| Database | Grade | Class status | Levels | Explicitly published | Lessons | Activities |
|---|---:|---|---:|---:|---:|---:|
| test | 4 | active | 8 | 4 | 4 | 54 |
| test | 5 | draft | 8 | 0 | 4 | 44 |
| test | 6 | draft | 8 | 0 | 4 | 44 |
| test | 7 | draft | 8 | 0 | 4 | 44 |
| test | 8 | draft | 8 | 0 | 4 | 44 |
| test | 9 | draft | 8 | 0 | 4 | 44 |
| test | 10 | draft | 8 | 0 | 4 | 44 |
| test | 0 | draft | 8 | 0 | 24 | 168 |
| test | 1 | active | 1 | 1 | 3 | 23 |
| talkora | 4 | active | 10 | 0 | 10 | 91 |
| talkora | 5 | active | 10 | 0 | 10 | 90 |
| talkora | 6 | active | 10 | 0 | 10 | 90 |
| talkora | 7 | active | 10 | 0 | 10 | 90 |
| talkora | 8 | active | 10 | 0 | 10 | 90 |
| talkora | 9 | active | 10 | 0 | 10 | 90 |
| talkora | 10 | active | 10 | 0 | 10 | 90 |

Both databases lack Grade 2 and Grade 3 classes, levels, lessons and activities. talkora lacks KG and Grade 1. Grade 4–10 records in talkora lack explicit modern availability/version fields: active is not proof of publish readiness. test Grade 5–10 classes remain draft; their active activities do not override that. test KG is draft despite existing specialized KG progress, so preserve its runtime records and audit specialized routes separately. Some lessons/activities are outside the linked class hierarchy; collection totals exceed the table.

## Integrity and duplicate findings

No shared _id values were found in matching collections across the two databases. Grades 4–10 are semantic collisions with different IDs; retain existing test class IDs and never collapse level numbers without content and historical-reference review. Natural-key candidates are in audit.json; they are not permission to merge accounts. Same names alone never establish identity.

test: 34 detected broken ObjectId references; 1 duplicate-key candidate groups.

- progresses.levels[].levelId -> levels: 8
- lessons.levelId -> levels: 14
- achievementunlocks.studentId -> students: 12
- Duplicate position lessons (levelId, order): 6ad9e214f25f66081f232075, 3a3f93d82c0b4c9a0a8c775d. Preserve both IDs until references and content are reviewed.

talkora: 0 detected broken ObjectId references; 0 duplicate-key candidate groups.


The 34 references in test comprise 14 orphan lessons, eight progress-level references (four progress documents) and 12 achievement unlocks referring to one absent student. None are repaired automatically. Missing level IDs are not present in talkora either. Recover from an authoritative backup or approve an explicit remapping; never invent missing student accounts or overwrite progress.

## Schema and index comparison

The accompanying audit.json records all observed nested field types/counts, collection options/validators and full index definitions for every collection in both databases. Counts are full cursor reads, not samples.

- achievements: fields only in test 0, only in talkora 0; index names only in test [], only in talkora [].
- achievementunlocks: fields only in test 9, only in talkora 0; index names only in test [], only in talkora [].
- activities: fields only in test 148, only in talkora 0; index names only in test [curriculumVersion_1, activityKey_1, lessonId_1_stage_1_order_1, curriculumVersion_1_activityKey_1, curriculumVersion_1_grade_1_term_1_unitNumber_1_order_1], only in talkora [].
- activityattempts: fields only in test 19, only in talkora 0; index names only in test [studentId_1_createdAt_-1, studentId_1_createdAt_-1_score_1, levelId_1_studentId_1], only in talkora [].
- conversations: fields only in test 42, only in talkora 0; index names only in test [status_1, studentId_1_activityId_1_status_1, studentId_1_status_1_updatedAt_-1], only in talkora [].
- curriculumclasses: fields only in test 1, only in talkora 0; index names only in test [], only in talkora [].
- dailychallenges: fields only in test 0, only in talkora 0; index names only in test [], only in talkora [].
- learningevents: fields only in test 11, only in talkora 0; index names only in test [], only in talkora [].
- lessons: fields only in test 52, only in talkora 0; index names only in test [], only in talkora [].
- levels: fields only in test 14, only in talkora 0; index names only in test [availability_1], only in talkora [].
- mistakerecords: fields only in test 14, only in talkora 0; index names only in test [], only in talkora [].
- progresses: fields only in test 36, only in talkora 0; index names only in test [levels.levelId_1_levels.status_1, levels.status_1_levels.completedAt_1, studentId_1_levels.status_1], only in talkora [].
- schools: fields only in test 0, only in talkora 0; index names only in test [], only in talkora [].
- studentmemories: fields only in test 18, only in talkora 0; index names only in test [studentId_1_key_1], only in talkora [].
- students: fields only in test 7, only in talkora 0; index names only in test [schoolId_1_grade_1_className_1_fullName_1, schoolId_1_teacherId_1_grade_1_fullName_1, pinLookup_1, student_roll_per_class_unique_v2, student_roll_per_division_unique_v3, schoolId_1_grade_1_division_1_status_1_fullName_1], only in talkora [schoolId_1_rollNumber_1, schoolId_1_studentCode_1].
- teachers: fields only in test 12, only in talkora 0; index names only in test [assignedClassId_1], only in talkora [].
- voicesessions: fields only in test 87, only in talkora 0; index names only in test [], only in talkora [].

Important incompatibility: talkora has unique students(schoolId,rollNumber) and students(schoolId,studentCode); test uses grade/class/division roll keys and partial unique pinLookup. Do not copy legacy unique indexes into the canonical database. test also has unique activities(lessonId,order) and sparse unique (curriculumVersion,activityKey), absent in talkora. Legacy curriculum must receive reviewed versions and keys before insertion. Preserve password/PIN hashes and credential fields byte-for-byte.

## Grade 3 preparation

See grade3-publication-draft.json: ten offline draft levels, ten lessons and 50 original enrichment activities aligned to the ten existing design titles. Symbolic keys deliberately require binding to approved ObjectIds before insertion. All levels are UPCOMING/draft and activities draft. These are reviewable proposed records, not validated or published school syllabus. Existing source offers only My Day and Ask a Question enrichment starters; these do not establish ten implemented production lessons. Existing ten client designs say studentPlayable:false, boardReviewRequired:true and syllabusVerified:false. Educator, schema, assets/voice and runtime validation remain required before publication.

## Evidence limits

Live reads are not a consistent snapshot. ObjectId references were checked recursively for known reference field names; arbitrary Mixed fields, string/static IDs and all cross-field application invariants are not proven. Duplicate detection covers actual unique index fields and selected natural keys; candidates require review. Account PII and credential values are deliberately omitted from artifacts. This report is not a backup and no backup has been verified yet.

## Offline validation

All 71 proposed Grade 3 documents (one class, ten levels, ten lessons and 50 activities) passed current Mongoose validateSync checks with temporary in-memory ObjectIds and no connection. See grade3-schema-validation.json. This checks schema acceptance only; educator approval, production ID binding, runtime behavior and publication are still pending.
