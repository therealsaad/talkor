/** Never display missing measurement as zero or add rounded per-learner minutes. */
export function formatLearningDuration(seconds?: number | null): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return 'No time recorded'
  const whole = Math.floor(seconds)
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  const remainder = whole % 60
  return [hours && hours + 'h', minutes && minutes + 'm', (remainder || !whole) ? remainder + 's' : ''].filter(Boolean).join(' ')
}
