/** No write path: Class 5 Level 3 must use the delegated, evidence-bound release adapter. */
import { SHOPPING_BARGAINING_DATA, SHOPPING_BARGAINING_LEVEL_ID } from '../curriculum/spoken-v2/shopping-and-bargaining'
import { SHOPPING_BARGAINING_RELEASE_REVIEWED } from '../services/shopping-bargaining-practice'

if (process.argv.includes('--publish') || process.argv.includes('--rollback')) {
  console.error('Blocked: use a reviewed delegated publication transaction; use protected scope class5-shopping-bargaining-r1; classroom evidence remains pending.')
  process.exitCode = 1
} else {
  console.log(JSON.stringify({ experienceId: SHOPPING_BARGAINING_LEVEL_ID, sessions: SHOPPING_BARGAINING_DATA.sessions.length, reviewed: SHOPPING_BARGAINING_RELEASE_REVIEWED, studentPlayable: false, databaseWrites: false }))
}
