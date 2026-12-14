# Class 1 voice-led classroom
Based on merged PR #209 and the current README. Student mode is teacher-led, while staff draft mode keeps its preview navigation. KG, current student PINs, release identities, existing practice history and approved v2 audio keys are not changed.

## Interaction
After authenticated lesson loading, a device with previously granted microphone permission attempts automatic startup. If permission or autoplay is blocked, a visible start/resume control is required once; browsers cannot be bypassed. The same audio element is reused. Fixed Priya prompt plays in full, then microphone capture starts automatically. The existing VAD closes the recorder and releases tracks after speech/silence, before Sarvam/Azure work. An authenticated silence retry speaks through Azure without uploading silence or saving practice. Wrong or partial responses receive spoken feedback and another listening turn, up to three attempts per session. After three unsuccessful attempts, pause and ask for adult help or resume; no unbounded recording or auto-skipping.

The server uses explicit Hello transcript checkpoints for guided requests. It requires a recognized English response matching the current target groups, not simply any curriculum word. This is evidence of practice, NOT pronunciation, understanding or mastery. Existing historical attempt evidence is preserved. Guided practice is saved after accepted recognition and server audio generation; the UI advances only after feedback playback ends and the server returns accepted saved evidence for the current session. Interrupted feedback can still leave accepted practice in storage, as before; a signed playback receipt is a separate future improvement. No automatic cross-level unlock.

Student screens show passive picture cues, actual voice phase, My Journey, settings and start/pause/resume. No visible Next/Previous or activity-selection menu. Settings, map, logout, hidden tab, invalidated auth, and page leave stop automatic recording and playback. No always-on mic or simultaneous recording during teacher speech. This is turn-taking, not verified acoustic barge-in.

## Full curriculum, effortless interaction
The design requirement is not short lessons. Teach the complete canonical syllabus at a child-appropriate pace. The curriculum drives the interface, not vice versa. Each session explains the concept and demonstrates it as appropriate, then progresses through guided practice, conversation, feedback and independent recall. Independent sessions never receive model answers.

The v4-guided-draft contains 95 authored steps across all 16 canonical session IDs: 37 teacher-only explanations/models and 58 speaking/recall checkpoints. It covers all ten vocabulary words, both introduction sentence patterns, greeting and farewell in context, letter sounds, rhymes, school objects, roleplay and the unit check. Each step declares its instructional kind, visual cue, gesture, and whether it expects speech. The microphone must remain closed during teacher-only steps; it opens only after the relevant prompt finishes. The future microturn runtime must use exact server-owned step identity, picture cue, bounded Hindi/Marathi support and checkpoint evidence before moving on. No hard limit on lesson length or rush to finish; pause for breaks and resume without losing the child's place.

This richer script is authoring data, not a live lesson. The current hands-free player still uses the existing v2 narration and session-level checkpoints. To publish the new script requires educator review, microturn-aware server authorization, playback and progress evidence, reviewed audio in new immutable S3 keys, synchronized picture/gesture rendering, and end-to-end acceptance. Letter sounds and rhymes require human audio review; transcript matching cannot measure pronunciation. No new approved audio is implied. For local review only:
```powershell
cd backend
pnpm exec tsx -r dotenv/config src/scripts/spoken-v2-hello-narration.ts --guided-draft --all
$env:TALKORA_SPOKEN_V2_GENERATE='YES'
pnpm exec tsx -r dotenv/config src/scripts/spoken-v2-hello-narration.ts --guided-draft --generate
```
Omit --all for one sample; add --all only after reviewing the sample. Priya 8001 and FFmpeg must be available. Output: backend/tmp/spoken-v2-hello-v4-guided-draft. Reviewed-media staging uses a separate batch hash gate. Uploading draft audio does not publish or enable student playback. No generation, S3 write, new curriculum publication or production database operation executed by this PR.

## Acceptance
The existing source and Jest regressions are extended; browser coverage includes a synthetic granted microphone, silence retry, incorrect response, successful response and automatic next prompt, plus pause and mic track cleanup. CI and actual school device speech/latency/permission/voice acceptance are required. Keep the draft PR unmerged pending review. Real children should have teacher-supervised microphone permission, a clear pause and no pressure to speak.

## Reviewed draft media upload
Run locally from backend. Listen to and approve every clip before authorizing any upload. First run:
```powershell
pnpm exec tsx -r dotenv/config src/scripts/spoken-v2-hello-narration.ts --guided-draft --check-local --all
```
Expected count: 95. Copy the reported reviewHash after human review of those exact files. Only then set:
```powershell
$env:TALKORA_SPOKEN_V2_REVIEW_HASH = '<reviewHash from local check>'
$env:TALKORA_SPOKEN_V2_AUDIO_CHECKED = 'YES'
$env:TALKORA_SPOKEN_V2_S3_WRITE = 'YES'
pnpm exec tsx -r dotenv/config src/scripts/spoken-v2-hello-narration.ts --guided-draft --upload --all
pnpm exec tsx -r dotenv/config src/scripts/spoken-v2-hello-narration.ts --guided-draft --verify --all
```
Use existing authorized private staging bucket credentials. Preflight validates all WAVs and sidecars, review hash binds the batch to exact bytes, existing objects must match before writes, missing objects are conditionally created with encryption, and actual remote bytes are read back and checked. No overwrite, deletion, release registration or database update. A failed network operation can leave a partial batch; rerunning with the same reviewed files verifies and skips existing identical objects. The review flags are human attestations, not automated pedagogical certification. No cloud operation was run by this code change.
