# Phase 11 — bounded voice capacity and staged load testing

Stacked on Phase 10 PR #191. Companion private AI branch feat/phase11-bounded-qwen starts from the merged Phase 7 AI main. Integrate both before testing. Same Qwen3 4B Instruct 16K, Sarvam, Azure and existing lesson/progress contracts. No curriculum rollout or new provider.

## Conservative starting limits (per process)

Python environment:
TALKORA_QWEN_ADMISSION_ENABLED=true
TALKORA_QWEN_MAX_ACTIVE=1
TALKORA_QWEN_MAX_QUEUED=4
TALKORA_QWEN_QUEUE_WAIT_MS=250

Node environment:
TALKORA_VOICE_CAPACITY_ENABLED=true
TALKORA_AZURE_SDK_MAX_ACTIVE=2
TALKORA_AZURE_REST_MAX_ACTIVE=2
TALKORA_AZURE_REST_MAX_QUEUED=4
TALKORA_AZURE_REST_QUEUE_WAIT_MS=250
TALKORA_REALTIME_STT_MAX_CONNECTIONS=16

Restart services after configuration. Keep one Python ASGI worker per local inference instance and one Node instance for the process-local ticket/prefetch pilot. These are initial staging budgets, NOT simultaneous student capacity. Do not increase model parallelism or change context size before GPU memory/latency measurement. More worker processes multiply the per-process caps, and do not share tickets, queues or audio. Existing reviewed authored fallback handles optional Qwen busy errors; other paths can return provider-unavailable. Warmup will not join a live queue. Azure SDK pool has exclusive slots; REST fallback has an independent bounded admission lease held through body EOF, error, abort or deadline (not just response headers). SDK plus REST permits are separate: at these defaults up to 4 in-flight syntheses per Node process, not a provider-wide quota guarantee. Realtime STT retains single active connection per student and the existing authorization checks; when full it can fall back to the original recorded STT. REST STT capacity and cross-process per-student quotas are not solved by this change. Existing prefetch entry/byte/lifetime bounds remain unchanged. Queue counts and wait durations contain no learner text, identity or credentials.

## Load acceptance, isolated staging only

Synthetic queue tests exercise 40 concurrent attempts without calling real providers. These do not demonstrate 40-student capacity. Run all existing builds and tests. From talkora-ai-starter, with the existing service key already configured in your terminal and the local Python staging bridge on 127.0.0.1:8002 (development/test and Class 2 pilot enabled), run:
```powershell
python scripts/phase11_brain_load.py --confirm-isolated-staging --concurrency 1 --requests 20
python scripts/phase11_brain_load.py --confirm-isolated-staging --concurrency 2 --requests 30
python scripts/phase11_brain_load.py --confirm-isolated-staging --concurrency 4 --requests 40
```
This probes only the local authenticated synthetic grounded brain route, not real student records or Azure/Sarvam. It reports outcomes and successful-only latency separately. Do not run against production or use real pupil prompts. Stop increasing concurrency if overload, timeouts, GPU OOM or unacceptable wait occurs. Use ollama ps, GPU/CPU/RAM monitoring, provider usage and server queue logs alongside reports. Next perform supervised end-to-end sessions with separate authorized staging test students and synthetic speech at 1, 2, 4 concurrent sessions (then increase only if budgets permit). Verify school/student isolation, no progress crossover, cancellation, provider throttles, disconnects, queue release, no silent failure, and report P50/P95, retry and fallback rate. A fast rejected request is not a fast teacher response. Count complete heard responses separately from errors; never combine latency percentiles across cohorts. Measure at least 30 successful observed browser starts per cohort and use the existing browser latency report. Set classroom concurrency only after measuring actual resource headroom and live provider quotas, reviewed dependency lock, and educator acceptance. Full multi-instance routing/distributed admission, REST STT bounds, durable observability, production deployment and actual capacity remain pending.
