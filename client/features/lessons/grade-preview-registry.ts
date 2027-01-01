export type StaffPreviewLevel = {
  grade: number
  level: number
  title: string
  description: string
  href: string
}

export const STAFF_PREVIEW_LEVELS: readonly StaffPreviewLevel[] = [
  { grade: 0, level: 1, title: 'ABCD Picture Garden', description: 'Explore the existing kindergarten alphabet experience.', href: '/school/kg-preview/level-1' },
  { grade: 0, level: 2, title: 'Letters E to J', description: 'A staff-only speaking preview for letters E through J.', href: '/school/kg-preview/level-2' },
  { grade: 0, level: 3, title: 'Letters K to P', description: 'A staff-only draft preview for letters K through P.', href: '/school/kg-preview/level-3' },
  { grade: 0, level: 4, title: 'Picture Words: Q–V', description: 'A draft picture-word preview; syllabus mapping remains under review.', href: '/school/kg-preview/level-4' },
  { grade: 0, level: 5, title: 'Letters W to Z', description: 'A staff-only draft preview for letters W through Z.', href: '/school/kg-preview/level-5' },
  { grade: 0, level: 6, title: 'Vowel Introduction', description: 'Miss Julie introduces A, E, I, O and U in sequence.', href: '/school/kg-preview/level-6' },
  { grade: 1, level: 1, title: 'My First Day · Hello and Me', description: 'Preview the Class 1 school introduction and spoken lesson.', href: '/school/spoken-v2/story/spoken-v2-g01-l01' },
  { grade: 1, level: 2, title: 'Colours', description: 'Preview the Class 1 Colours lesson and voice rehearsal.', href: '/school/spoken-v2/story/spoken-v2-g01-l02' },
  { grade: 2, level: 1, title: 'Greetings and Manners', description: 'Practise greetings, classroom manners and confident introductions.', href: '/school/spoken-v2/story/spoken-v2-g02-l01' },
  { grade: 2, level: 2, title: 'My Home', description: 'Describe rooms, objects and everyday things at home.', href: '/school/spoken-v2/story/spoken-v2-g02-l02' },
  { grade: 2, level: 3, title: 'Toys and Play', description: 'Talk about favourite toys and describe how you play.', href: '/school/spoken-v2/story/spoken-v2-g02-l03' },
  { grade: 4, level: 1, title: 'Likes and Dislikes', description: 'Open the Class 4 introduction and Miss Julie teaching preview.', href: '/school/spoken-v2/story/spoken-v2-g04-l01' },
  { grade: 4, level: 2, title: 'Market and Money', description: 'Practise shopping for vegetables. Staff preview with a market introduction.', href: '/school/spoken-v2/story/spoken-v2-g04-l02' },
  { grade: 5, level: 1, title: 'Describing People', description: 'Meet fictional classmates in the Friendship Campus and practise CEFR A2 descriptions.', href: '/school/spoken-v2/story/spoken-v2-g05-l01' },
  { grade: 5, level: 2, title: 'Health and the Doctor', description: 'Visit the Wellness Clinic with Dr. Arjun and Nurse Kavya for 16 CEFR A2 speaking sessions.', href: '/school/spoken-v2/story/spoken-v2-g05-l02' },
  { grade: 5, level: 3, title: 'Shopping and Bargaining', description: 'Explore Bazaar Square with multi-turn shopkeeper role-play across 16 CEFR A2 sessions.', href: '/school/spoken-v2/story/spoken-v2-g05-l03' },
  { grade: 6, level: 2, title: 'Giving Directions', description: 'Guide Miss Julie from school to the post office.', href: '/school/spoken-v2/story/spoken-v2-g06-l02' },
  { grade: 6, level: 1, title: 'Story Retelling', description: 'Retell a river adventure with Miss Julie. Introduction pending.', href: '/school/spoken-v2/story/spoken-v2-g06-l01' },
]

export function getStaffPreviewLevel(grade: number, level: number) {
  return STAFF_PREVIEW_LEVELS.find((item) => item.grade === grade && item.level === level)
}

export function getStaffPreviewByStoryId(id: string) {
  return STAFF_PREVIEW_LEVELS.find((item) => item.href.endsWith(`/story/${id}`))
}
