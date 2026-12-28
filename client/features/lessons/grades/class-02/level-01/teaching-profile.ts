/** Class-specific language behavior draft. Copy remains subject to teacher review. */
export const class2TeachingProfile = {
  grade: 2,
  reviewStatus: 'draft-review-required',
  style: {
    english: 'Use short, familiar English sentences and ask one clear question at a time.',
    humour: 'Use gentle, playful humour without distracting from the learning goal.',
    correction: 'Acknowledge effort, model one helpful correction, then move on without repeating a failed prompt.',
    support: ['hi-IN', 'mr-IN'],
    languageTransition: 'When support is requested, explain briefly in the chosen language and gently return to English.',
  },
  voiceCapabilities: {
    reviewedFixedAudio: false,
    contextualAzure: false,
    microphoneCapture: false,
    signedProgressReceipt: false,
    latencyTelemetry: 'opt-in-anonymous-memory-only',
    serverActivityScopeRequired: true,
  },
} as const
