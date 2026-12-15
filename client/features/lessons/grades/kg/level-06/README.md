# Kindergarten Level 6 — vowel lesson

**Code:** `g00-l06` · **Editorial status:** pilot · **General student release:** controlled.

The staff preview and student experience use the same vowel sequence: A, E, I, O, U. A student route is available only through the explicit `kg-level6-principal-approval` gate; the backend independently requires an active KG pilot student, completion of Level 5, and same-school principal approval before returning lesson state or accepting attempts. Direct URL access does not bypass those checks.

## Student experience

- The lesson resumes from the server-owned Level 6 continuation cursor.
- Miss Julie narrates one vowel, then the student speaks it into the microphone.
- Incorrect or unclear attempts stay on the same vowel. A correct answer advances only after the signed feedback audio is fully played and acknowledged.
- Completion uses the existing KG reward collection without changing the five-core-level KG Champion threshold.
- The opening screen serves the public MP4 at /lessons/kg/level-06/vowels-introduction.mp4. The server checks the signed student ticket and elapsed time. The speaking phase starts only after the browser reports that playback ended.

## Remaining release work

1. Complete educator, syllabus, and safeguarding review before widening student release.
2. Verify real microphone recognition, voice playback, range streaming, and resume flow on supported classroom devices.
