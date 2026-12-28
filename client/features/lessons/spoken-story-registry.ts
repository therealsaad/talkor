import { HelloAndMePreview } from './grades/class-01/level-01/HelloAndMePreview'
/** Each world may choose its own scene composition. No default generic classroom.
 * Only authored experiences are registered; all other plans stay nonplayable. */
export const STORY_PREVIEWS = { 'spoken-v2-g01-l01': HelloAndMePreview } as const
export function storyPreview(id: string) {
    return Object.prototype.hasOwnProperty.call(STORY_PREVIEWS, id) ? STORY_PREVIEWS[id as keyof typeof STORY_PREVIEWS] : undefined
}
