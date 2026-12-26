# Phase 2 — shared classroom semantic intelligence

Companion to talkora-ai-private Phase 2. The backend uses the existing
authorized guided/Grade 4 voice turns, semantic evaluation, Azure, and signed
progress path. The extra flag TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED defaults
off and must match Python. Registry fingerprints are required in capability
preflight. Grade 4 separately requires its original grade and recall flags.

- New scoped phrases get model-only candidate status, no deterministic credit.
- Known incomplete utterances cannot advance even if the model overgrades.
- Help and task explanation are local intents. They return only authored
  curriculum, never a transcript, an independent assessment answer or a ticket.
- The existing model verdict remains authoritative in approve mode.
- No changes to student authorization, persisted progress, KG or UI.

Offline unit tests are not live model acceptance. Run the production pipeline
against authorized synthetic accounts, verify accuracy and latency, confirm
privacy and capacity, and maintain both Phase 1 and Phase 2 release gates.
