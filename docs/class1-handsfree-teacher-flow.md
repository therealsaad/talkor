# Class 1 voice-led classroom
Based on merged PR #209 and the current README. Student mode is teacher-led, while staff draft mode keeps its preview navigation. KG, current student PINs, release identities, existing practice history and approved v2 audio keys are not changed.

## Interaction
After authenticated lesson loading, a device with previously granted microphone permission attempts automatic startup. If permission or autoplay is blocked, a visible start/resume control is required once; browsers cannot be bypassed. The same audio element is reused. Fixed Priya prompt plays in full, then microphone capture starts automatically. The existing VAD closes the recorder and releases tracks after speech/silence, before Sarvam/Azure work. An authenticated silence retry speaks through Azure without uploading silence or saving practice. Wrong or partial responses receive spoken feedback and another listening turn, up to three attempts per session. After three unsuccessful attempts, pause and ask for adult help or resume; no unbounded recording or auto-skipping.

The server uses explicit Hello transcript checkpoints for guided requests. It requires a recognized English response matching the current target groups, not simply any curriculum word. This is evidence of practice, NOT pronunciation, understanding or mastery. Existing historical attempt evidence is preserved. Guided practice is saved after accepted recognition and server audio generation; the UI advances only after feedback playback ends and the server returns accepted saved evidence for the current session. Interrupted feedback can still leave accepted practice in storage, as before; a signed playback receipt is a separate future improvement. No automatic cross-level unlock.

Student screens show passive picture cues, actual voice phase, My Journey, settings and start/pause/resume. No visible Next/Previous or activity-selection menu. Settings, map, logout, hidden tab, invalidated auth, and page leave stop automatic recording and playback. No always-on mic or simultaneous recording during teacher speech. This is turn-taking, not verified acoustic barge-in.

## Revised teaching copy
hello-guided-microturns-draft.json contains 42 original short one-action prompts covering the existing 16 session IDs. The first is a friendly greeting, then goodbye is practiced separately. Independent tasks need a single correct picture cue and no answer labels. This new draft is not connected to the live curriculum, because changing reviewed fixed text requires immutable new audio, educator review and server-side microturn authorization/progress. Existing v2 narration remains in use by the automatic player. For local review only:
```powershell
cd backend
pnpm exec tsx -r dotenv/config src/scripts/spoken-v2-hello-narration.ts --guided-draft --all
$env:TALKORA_SPOKEN_V2_GENERATE='YES'
pnpm exec tsx -r dotenv/config src/scripts/spoken-v2-hello-narration.ts --guided-draft --generate
```
Omit --all for one sample; add --all only after reviewing the sample. Priya 8001 and FFmpeg must be available. Output: backend/tmp/spoken-v2-hello-guided-draft. The draft option explicitly refuses upload. No generation, S3 write, new curriculum publication or production database operation executed by this PR.

## Acceptance
The existing source and Jest regressions are extended; browser coverage includes a synthetic granted microphone, silence retry, incorrect response, successful response and automatic next prompt, plus pause and mic track cleanup. CI and actual school device speech/latency/permission/voice acceptance are required. Keep the draft PR unmerged pending review. Real children should have teacher-supervised microphone permission, a clear pause and no pressure to speak.
