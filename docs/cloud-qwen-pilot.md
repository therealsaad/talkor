# Cloud Qwen pilot from the Talkor backend

The companion AI repo supplies an isolated synthetic cloud adapter service.
Do not set TALKORA_CLASS1_AI_URL to this service: canonical local model
readiness and student release checks intentionally remain unchanged.

Deploy the companion app to a separate Railway staging service using its runbook.
The supplied candidate host is `https://talkora-ai-private-production.up.railway.app`;
before running, verify that this Railway service starts
`server.cloud_pilot_app:app` (not `server.main`) and has the pilot variables
configured. The hostname alone does not prove which app is deployed. Only that
service needs provider keys. Configure the following in an authorized staging
workspace or operator shell:

    TALKORA_CLOUD_PILOT_ENABLED=YES
    TALKORA_CLOUD_PILOT_URL=https://talkora-ai-private-production.up.railway.app
    TALKORA_CLOUD_PILOT_KEY=<same independent pilot key>
    TALKORA_CLOUD_TEST_PROVIDER=mixlayer

Run from backend:

    node scripts/check-cloud-qwen.mjs

Repeat with TALKORA_CLOUD_TEST_PROVIDER=bytez to verify it independently.
Use auto only to test outage fallback, never to claim both models passed.
Every result attributes the actual model and provider. A wrong verdict fails,
not retried on another provider. A transport or validation issue fails closed.
Neither the script nor companion app writes student progress.

For additional synthetic curriculum registry coverage set
TALKORA_CLOUD_TEST_SUITE=registry, TALKORA_CLOUD_TEST_LIMIT=10 and
TALKORA_CLOUD_TEST_OFFSET=0 (advance offset explicitly). Limit is 1–100 per
run, default 10; review provider quota before increasing. The registry suite
is a supplementary corpus, not the canonical classroom acceptance suite.

Private-network HTTP can be explicitly opted into with
TALKORA_PRIVATE_SERVICE_HTTP=YES for a Railway internal service hostname;
public hosts require HTTPS. Never log keys. The scripts do not automatically
deploy or publish student levels. Provider terms/privacy, latency, full
semantic tests, real microphone-to-progression tests and educator release
checks all remain required before student use.

Offline contract test:

    node --test tests/cloud-qwen-pilot.node.test.mjs
