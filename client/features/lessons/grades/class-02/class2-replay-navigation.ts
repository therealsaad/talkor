const studentRoutes = new Set([
  '/student/greetings',
  '/student/my-home',
  '/student/toys-and-play',
])

export function class2ReplayContinueHref() {
  if (typeof window === 'undefined') return '/student/levels'
  const requested = new URLSearchParams(window.location.search).get('returnTo')
  return requested && studentRoutes.has(requested) ? requested : '/student/levels'
}
