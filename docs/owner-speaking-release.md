# Owner-authorized speaking release

This is a separate owner policy. Existing publisher commands still require their original approvals. The owner command requires one explicit approval per grade, scoped to the reviewed plan and current database snapshot. Authorization to use this policy alone never approves a snapshot.

Run in a trusted backend checkout with dependencies and client assets present. Confirm the target against the deployed Railway backend's resolved MONGODB_URI and production environment. Never paste tokens, connection strings, PINs or variable dumps into tickets or chat. Use the configured Railway service and database, including the effective database when the connection string omits its path. Verify eligible schools, consent, device playback, microphone permission, supported languages, recovery and a tested backup. Publication affects all eligible schools.

## Inspect

~~~powershell
pnpm.cmd build
node --use-system-ca dist/scripts/owner-speaking-release.js 2
node --use-system-ca dist/scripts/owner-speaking-release.js 4
node --use-system-ca dist/scripts/owner-speaking-release.js 6
~~~

The dry run exits 1 while approval or technical blockers remain. Review its JSON and keep the approval record in the owner's restricted release system. Record the owner's identity, date, commit, Railway service and database, eligible school scope, grade, reviewed snapshot, evidence, exact changes and explicit decision.

| Grade | Changes | Owner variable | Required value format |
| --- | --- | --- | --- |
| 2 | Create or retain the three sequential levels, starting with Greetings and Manners | TALKORA_CLASS2_OWNER_APPROVAL | class2-sequence-r1:<reviewed digest> |
| 4 | Add two parallel speaking lessons to the active legacy curriculum. Keep existing levels, progress and rewards unchanged. Require the 90-second and 100-second introductions and signed turns. Market opens after Likes. | TALKORA_CLASS4_OWNER_APPROVAL | class4-parallel-r1:<reviewed digest> |
| 6 | Activate Story Retelling teaching only. No film receipt, assessment, XP, mastery or next-level unlock. Full release needs separate media review and migration. | TALKORA_CLASS6_OWNER_APPROVAL | class6-teaching-only-r1:<reviewed digest> |

Only the authorized release operator may inject the owner's values. The program checks exact equality and relies on restricted access to those variables for identity. Do not derive approval automatically. Never reuse snapshots from unconfirmed targets.

## Apply individually

Use a short-lived process with the deployed production service's injected MONGODB_URI, RAILWAY_SERVICE_ID and RAILWAY_ENVIRONMENT_NAME. Independently set TALKORA_RELEASE_TARGET to the confirmed service ID, a slash and the database name. Supply only the specific grade's approval through secure settings. Confirm the preview has no blockers or pending gates and the reviewed commit is deployed. Run only the corresponding command.

~~~powershell
node --use-system-ca dist/scripts/owner-speaking-release.js 2 --apply
node --use-system-ca dist/scripts/owner-speaking-release.js 4 --apply
node --use-system-ca dist/scripts/owner-speaking-release.js 6 --apply
~~~

Remove temporary release authorization after use. Inspect again and verify retained records and normal PIN login for each grade. Confirm old Class 4 links and rewards remain intact, Market is sequential, and the Class 6 independent assessment is denied.

## Voice verification

On the Railway production backend set TALKORA_SPOKEN_V2_STAFF_VOICE_ENABLED to true and deploy after verifying provider configuration. Keep staff assignments and access controls in place. Use dedicated test accounts on the deployed frontend to verify audible narration, language switching, microphone permission, silence and retry behavior, signed advancement, and resume after logout. Record outcomes without retaining raw audio, PINs or tokens.
