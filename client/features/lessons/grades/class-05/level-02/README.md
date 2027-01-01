# Class 5 Level 2 — Health and the Doctor

The shared staff/student classroom uses the 16 canonical session identifiers and 4 required turns per session (Observe, Understand, Practise, Speak). All conversations are fictional English-language practice, not medical advice. Learners can ask for reviewed vocabulary meanings, repeat the question, or request a Hindi/Marathi/English explanation without losing their place; independent speaking never reveals the answer. Progression follows the reviewed prompts rather than generated medical content. English, Hindi and Marathi coaching are reviewed curriculum text. The server gates recording by actual Azure playback; Sarvam recognizes speech. No text response or recording duration constitutes evidence of acoustic pronunciation or fluency.

## Release controls

Student routes require a completed canonical Class 5 Level 1 release, an active published Level 2 with the exact prerequisite, and one active Level 2 lesson specifying:
- experienceId: spoken-v2-g05-l02
- spokenV2Release: spoken-v2-g05-l02-r1
- studentPlayable: true
- healthDoctorCertification: approved-v2

The last value is intentionally NOT written by this change. A separate authorized publication operation must follow educator review and real-device verification. Do not set it manually to bypass certification. Student progress is scoped to the canonical student, school, lesson, attempt, and mode, and progression requires a signed receipt acknowledged after feedback playback. Replay cannot award repeat XP. Staff interactions do not mutate student progress.

## Required before student release
- All required repository CI and integration checks.
- Educator review of the 64 prompts, answer criteria, English/regional-language coaching, art and age-appropriate duration.
- Real Azure/Sarvam recordings with permissions granted/denied, silence, interrupted audio, backgrounding, loss of connection, retry, and all three explanation languages.
- Android/iOS Chrome/Safari, desktop, tablet, portrait and landscape; teacher/student parity.
- Isolated DB rehearsal of publication, prerequisites, progress reconnect, acknowledgement retry, replay, and unchanged other classes.
- Review exact delegated publication adapter and approved evidence. No production DB changes are part of this PR.

The guided progression is finite and reviewed. Advisory AI receives closed-set linguistic evidence only; its output is never spoken and is not authoritative. Unscripted conversational assessment, independent pronunciation scoring, physical device testing, and release certification remain outstanding.
