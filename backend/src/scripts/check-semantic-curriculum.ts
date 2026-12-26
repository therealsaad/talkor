/** Static, read-only inventory. Never publishes, calls a model, or records approval. */
import {semanticCurriculumReadiness} from '../services/semantic-curriculum-readiness'
console.log(JSON.stringify(semanticCurriculumReadiness(),null,2))
