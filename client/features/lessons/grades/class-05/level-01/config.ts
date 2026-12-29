import type { LevelDesignConfig } from '../../../types'

/** Distinct, editable theme and pedagogy for g05-l01 (Describing People — CEFR A2).
 * Authoring is NOT publishing; keep staffOnlyPreview: true and studentPlayable: false
 * until curriculum review, S3 media upload, live voice certification, and DB publication pass. */
export const config = {
  "id": "g05-l01",
  "grade": 5,
  "level": 1,
  "gradeLabel": "Class 5",
  "roadmapTitle": "Daily Life and Routines",
  "title": "Describing People",
  "editorialStatus": "draft",
  "studentPlayable": false,
  "description": "Describing People — The Friendship & Personality Adventure, a vibrant CEFR A2 Indian school campus classroom.",
  "syllabus": {
    "objectives": [
      "Independently describe two fictional people and compare them in six meaningful English sentences.",
      "Master 10 core descriptors (tall, short, kind, funny, honest, strong, shy, curly, friendly, helpful) and comparatives with than/more.",
      "Practise voiceless /θ/ and voiced /ð/ TH sounds plus natural word stress."
    ],
    "skills": [
      "listening",
      "speaking",
      "reading",
      "writing"
    ],
    "boardReviewRequired": true,
    "sourceBook": "English Speaking Syllabus: Grades 1 to 8 (Maharashtra), supplied CEFR syllabus",
    "sourcePages": [6, 7],
    "syllabusVerified": false
  },
  "experience": {
    "themeId": "class-05-01-daily-life-and-routines",
    "world": "Friendship Campus",
    "sceneDescription": "Bright modern Indian school campus with sunny courtyard, discovery garden, library creativity corner, and colourful fictional classmates",
    "layout": "big-board",
    "palette": {
      "background": "#c2fced",
      "backgroundDeep": "#91e6e3",
      "primary": "#0ea5e9",
      "secondary": "#8b5cf6",
      "accent": "#f97316",
      "ink": "#0f172a",
      "surface": "#ffffff"
    },
    "motif": "flower",
    "animationMood": "bounce",
    "musicMood": "gentle-marimba",
    "useReducedMotionFallback": true,
    "minTouchTargetPx": 48
  },
  "learningPolicy": {
    "voiceFirst": true,
    "invisibleAdaptive": true,
    "autoResume": true,
    "introRequired": false,
    "introMustComplete": false,
    "speechLanguage": "en-IN",
    "beginnerHindiSupport": false,
    "spontaneousFeedbackTTS": "azure-uncached",
    "staticAudioStrategy": "s3-first-with-azure-fallback",
    "sendMicrophoneAudioToBackend": true,
    "homeworkRequired": true
  },
  "staffOnlyPreview": true
} as const satisfies LevelDesignConfig
