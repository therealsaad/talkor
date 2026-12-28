# Phase 7 integration and staging acceptance

This branch consolidates the previously stacked Qwen, Sarvam, Azure and browser voice changes from main plus the reviewed pilot stack. The latest school division/dashboard changes and Class 2 cinematic art remain intact. No curriculum publication, lesson order or database migration is part of this change.

The companion private AI branch is integration/production-voice-phase7. Build both branches, use an isolated staging database with already-authorized test students, keep the existing service key and provider credentials in their respective server environments. Never add provider credentials to NEXT_PUBLIC settings.

Class 1 is a separate opt-in:
- Node: TALKORA_REALTIME_STT_ENABLED=true, TALKORA_CLASS1_REALTIME_STT_ENABLED=true, TALKORA_AZURE_PERSISTENT_ENABLED=true, TALKORA_CLASS1_PERSISTENT_TTS_ENABLED=true, TALKORA_VOICE_LATENCY_ENABLED=true.
- Client: NEXT_PUBLIC_TALKORA_REALTIME_STT_ENABLED=true, NEXT_PUBLIC_TALKORA_CLASS1_REALTIME_STT_ENABLED=true.
- Python: existing TALKORA_CLASS1_QWEN_PILOT=true and canonical talkora-qwen:16k, plus the prior authorized flags.
- Install the optional Azure SDK from backend/azure-sdk; review its transitive lockfile before production. Other output formats and unavailable SDK use REST.

No changes to poem SSML/wording, language policy, silence thresholds (1350 ms normal; 1900 ms poem), server grading, or signed final audio acknowledgement. Class 1 final audio is still buffered and non-streamed Qwen inference remains unchanged. Class 1 realtime audio is authorized against the existing curriculum access and active student session, retains the recorded REST fallback and never uses partial transcripts for grading. Class 1 and Class 2 reports are measured separately. A random ID starts at the recorder, follows realtime ticket/REST fallback, teaching and playback, and joins numeric provider logs offline; Class 1 Qwen bridge duration is a round trip, not first token. Nothing starts a microphone during login.

Run production frontend/backend builds, all existing CI, and Python tests. Open the authorized Class 1 lesson with ?latency=1; first measure a baseline with Class 1 transport flags off, then the same supervised sample utterances with them on. Repeat for Class 2. Include English/Hindi/Marathi, poem recitation, short replies, natural pauses, microphone denial, disconnection and signed final progression. Use at least 30 observed starts per configuration (more for a stable P95). Save browser export and private Node/Python logs. Run:

```powershell
node backend/scripts/report-voice-latency.mjs --level=g01-l01 --browser=private/browser.json --node=private/node.log --python=private/python.log --out=private/class1-summary.json
```

Use --level=g02-l01 for a separate report. Never publish raw logs or credentials. Baseline and enabled runs must use separate export files. Target <=1500 ms P95 measured from observed speech end; the unchanged poem silence threshold already exceeds that target, so do not claim it has been achieved. Later endpoint tuning requires measured evidence and educator approval. The report counts missing measurements rather than inventing them. A CI pass does not demonstrate live provider correctness, concurrency, production readiness, or measured improvement. Production release requires reviewed SDK lock, permission and isolation regression, live tests, load tests, rollback plan and human approval.
