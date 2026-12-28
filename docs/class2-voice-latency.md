# Phase 6: supervised Class 2 voice latency measurement

Stacked on the Phase 5 pilot. The Python companion PR extends the Phase 2 branch. Enable TALKORA_VOICE_LATENCY_ENABLED=true on both Node and Python; keep previous pilot flags. Open the authorized Class 2 lesson with ?latency=1 (or &latency=1). Use supervised sample speech. Save the existing browser latency export and private Node/Python logs, then run from repository root:

```powershell
node backend/scripts/report-voice-latency.mjs --browser=private/browser.json --node=private/node.log --python=private/python.log --out=private/summary.json
```

Only fresh random UUIDs, stage labels, durations and bounded numeric/boolean fields are correlated. The browser retains its in-memory report and manually exports it, clearing on login change/page exit. Do not share raw logs; existing unrelated log lines may contain other application information. The aggregate reporter emits no IDs, transcripts, keys or raw audio. It rejects duplicate stage samples for the same turn, ignores malformed/missing fields, and does not subtract server and browser clocks. The default gate requires 30 observed browser speech-end-to-playback starts and P95 <=1500ms. A failed gate does not block lesson delivery.

Browser timings measure observed last voice to recorder stop, recorder stop to final transcript (including REST upload or streaming finalization), teaching round trip, playback event, signed acknowledgement, tap to local audio stop and tap to next recorder start. Node timings measure endpoint handler durations; Python measures first nonempty NDJSON content fragment, completion, validation, load/prompt/generation. Azure logs first synthesis audio and completion for successful SDK/framed delivery; buffered handoff is separate. Browser start is not physical acoustic proof. No synthetic or absent stage timing is treated as an actual measurement. No measured latency report is included.

Important integration: Phase 1 realtime Sarvam PR #178 and warmup/login PR #176 are separate branches from the Phase 2–6 backend stack. Integrate and resolve overlapping changes before claiming the six-phase pipeline is running together. This Phase 6 branch instruments REST STT and browser stages; correlated realtime Sarvam provider timing needs additional wiring when PR #178 is integrated. Do not change the existing silence threshold as part of this instrumentation. True facial rigging, acoustic barge-in, live provider/browser testing and full production acceptance remain separate.
