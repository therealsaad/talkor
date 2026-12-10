/** Versioned playback profile, not an audio asset revision.
 * Preserve the existing Indian English Priya recording and pitch. */
export const SPOKEN_V2_PRIYA_PLAYBACK_PROFILE = Object.freeze({
 id:'priya-en-IN-early-primary-v2',
 rate:0.85,
 preservesPitch:true,
})
export function storyVoicePlaybackRate(kind:'fixed'|'live'):number{
 return kind==='fixed'?SPOKEN_V2_PRIYA_PLAYBACK_PROFILE.rate:1
}
