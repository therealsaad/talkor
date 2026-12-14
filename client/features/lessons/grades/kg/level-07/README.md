# Kindergarten Level 7 — staff preview

**Code:** `g00-l07` · **Status:** DRAFT / NOT STUDENT PLAYABLE · **Teacher approval:** required.

## Staff classroom preview

The staff lesson preview presents the supplied Two-Letter Words introduction followed by six spoken-word activities for **MY, NO, OF, SO, TO, WE**. The intended sequence introduces and explains each word, asks the learner to say it, and captures speech only after narration ends. The microphone safety cap is internal and no recording timer is shown. Only an actual normalized transcript can validate a response. Incorrect words, silence, or service errors do not advance.

- `LevelExperience.tsx` remains a staff-only entry and preserves access to the existing authoring draft preview.
- `Level7ClassroomPreview.tsx` contains the video gate and voice-first teaching sequence. It reuses Level 1's `AnimatedMissJulie` pose, `kgAlphabetService` educator-preview audio and transcription methods, plus the shared microphone and voice-activity helpers. `Level7MissJulie.tsx` plays the existing seven state clips as H.264 and removes their green screen on a canvas; its state is driven by actual audio playback, microphone recording, transcription, and grading. Reduced-motion mode uses the shared Level 1 pose without video. The preview does not save scores, progress, or rewards.
- `level7-activities.ts` defines the six word activities, fixed server-owned narration IDs, and strict normalized whole-word transcript validation. Each activity uses spoken answering rather than selection.
- `level-07-classroom.css` uses the supplied `classroom-background.png`, Level 1's existing classroom styles for the teacher/board composition, responsive sizing, and reduced-motion-aware animations. Level 1's styles and source are imported unchanged.
- `assets.json` registers the supplied local introduction URL and the browser-compatible Level 7 Miss Julie state clips. The introduction must naturally reach `onEnded`; forward seeking is restricted and playback rate is kept at normal speed.
- `config.ts` still has `studentPlayable: false`, `syllabusVerified: false`, and an unapproved syllabus. Existing educator-authored activities remain unchanged and unapproved.
- “Open existing authoring draft” retains the existing preview, which still describes the separate “My Classroom” draft.
- Level 7 now uses the existing `/kg-alphabet/preview/audio/v1/:id` and `/kg-alphabet/preview/attempt` endpoints through `kgAlphabetService`. The existing educator role guards and rate limiter are unchanged. The controller accepts a separate, fixed allowlist of Level 7 narration IDs and six Level 7 activity IDs; Level 1's audio/activity allowlists and behavior remain unchanged.
- Level 7 preview narration uses the existing educator-only audio route and calls the configured Azure Neural provider directly with English, Hindi, or Marathi locale hints; it does not fall back to Priya. Recorded answers use the existing server-selected `KGSpeechService`; the server grades only the actual transcript, returns a recognized locale when available, and treats Hindi/Marathi requests for help or a spoken language switch as non-advancing turns. In Auto-detect mode, each recording remains auto-detected; the latest provider-detected locale selects narration without changing the recognition mode. Saying “teach me in English/Hindi/Marathi” explicitly switches the retained teaching locale and repeats the current stage. Retries repeat the current letter/word stage. No browser speech synthesis, client-supplied transcript/outcome, or student progress write is used.
- The internal microphone safety cap is not displayed. Live audio and transcription still depend on the configured providers being available and an authorized teacher or school administrator session. Azure TTS locale playback and Sarvam language detection/microphone behavior must still be verified with real English, Hindi, and Marathi speakers before student publication.

## Remaining before student publication

1. Teacher and school approval of the Two-Letter Words syllabus, meanings, examples, visuals, and assessment.
2. Replace preview emoji illustrations with approved, accessible lesson artwork and complete production media review.
3. Implement and verify authenticated student access, prerequisite enforcement, server-owned activities, and durable progress through the existing platform architecture. Do not unlock Level 7 through this preview.
4. Review the speech transcription results and word-specific acceptance rubric with teachers before using them for student assessment.
5. Complete supervised browser, microphone, responsive-layout, and accessibility acceptance before student publication.

**Staff preview route:** `/school/curriculum-studio/0/7`. KG6–10 remain locked in the authoritative student catalog and map.

## Phase 2 feature gate

Student continuation support for Level 7 is implemented only behind the server feature flag `KG_LEVEL7_STUDENT_ENABLED=true`. The flag is off by default. Until it is enabled and the student experience is supervised, `/school/curriculum-studio/0/7` remains the only intended route.
