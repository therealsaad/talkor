import {
  grade3StaffPreviewSynthesizeSchema,
  grade3StaffPreviewTranscribeSchema,
} from '../../src/schemas/voice.schema'

describe('Grade 3 staff preview voice boundary', () => {
  test('allows only the draft lesson scope and the configured English voice language', () => {
    expect(grade3StaffPreviewSynthesizeSchema.safeParse({
      body: { experienceId: 'g03-l01', text: 'Our word is age.', language: 'en-IN', purpose: 'CONVERSATION' },
    }).success).toBe(true)
    expect(grade3StaffPreviewSynthesizeSchema.safeParse({
      body: { experienceId: 'g02-l01', text: 'Our word is age.', language: 'en-IN', purpose: 'CONVERSATION' },
    }).success).toBe(false)
    expect(grade3StaffPreviewSynthesizeSchema.safeParse({
      body: { experienceId: 'g03-l01', text: 'Our word is age.', language: 'hi-IN', purpose: 'CONVERSATION' },
    }).success).toBe(false)
  })

  test('rejects synthesis requests outside the shared conversation voice purpose', () => {
    expect(grade3StaffPreviewSynthesizeSchema.safeParse({
      body: { experienceId: 'g03-l01', text: 'Our word is age.', language: 'en-IN', purpose: 'LESSON' },
    }).success).toBe(false)
  })

  test('accepts a bounded transcript-only recording without any database session ID', () => {
    expect(grade3StaffPreviewTranscribeSchema.safeParse({
      body: { experienceId: 'g03-l01', durationMs: '1800', mode: 'fast' },
    }).success).toBe(true)
    expect(grade3StaffPreviewTranscribeSchema.safeParse({
      body: { experienceId: 'g03-l01', durationMs: '1800', sessionId: '0123456789abcdef01234567' },
    }).success).toBe(false)
    expect(grade3StaffPreviewTranscribeSchema.safeParse({
      body: { experienceId: 'g03-l01', durationMs: '12001' },
    }).success).toBe(false)
  })
})
