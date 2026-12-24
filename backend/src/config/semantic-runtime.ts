/** Full Class 1 Qwen-first pilot configuration; not an authorization or live inference. */
export function localQwenFirstConfiguration(config:NodeJS.ProcessEnv=process.env){
 const flags=['TALKORA_GUIDED_QWEN_ENABLED','TALKORA_GUIDED_CONVERSATION_ENABLED','TALKORA_UNIVERSAL_SEMANTIC_ENABLED','TALKORA_QWEN_FIRST_VALIDATION_ENABLED','TALKORA_HELLO_LESSON_WIDE_ENABLED','TALKORA_COLOURS_LESSON_WIDE_ENABLED','TALKORA_SEMANTIC_RECALL_ENABLED','TALKORA_SEMANTIC_MULTILINGUAL_ENABLED']
 const missing=flags.filter(flag=>config[flag]!=='true')
 const mode=config.TALKORA_SEMANTIC_EVALUATION_MODE==='approve'?'approve':config.TALKORA_SEMANTIC_EVALUATION_MODE==='shadow'?'shadow':'off'
 if(mode==='off')missing.push('TALKORA_SEMANTIC_EVALUATION_MODE')
 return {passed:missing.length===0,missing,mode,authoritativeConfigured:missing.length===0&&mode==='approve'}
}

/** Production uses the exact same model path for Class 1 and the published
 * Class 2 adapters. Shadow mode is useful for measurement, never a launch. */
export function productionClassroomSemanticConfiguration(config:NodeJS.ProcessEnv=process.env){
 const local=localQwenFirstConfiguration(config)
 const missing=[...local.missing]
 if(local.mode!=='approve'&&!missing.includes('TALKORA_SEMANTIC_EVALUATION_MODE'))missing.push('TALKORA_SEMANTIC_EVALUATION_MODE')
 if(config.TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED!=='true')missing.push('TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED')
 return {passed:missing.length===0,missing,mode:local.mode}
}
