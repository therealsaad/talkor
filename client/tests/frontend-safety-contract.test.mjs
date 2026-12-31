import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

function read(relativePath) {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8')
}

test('five-digit PIN login is both restricted and submitted without persistent student storage', () => {
  const login = read('../app/page.tsx')
  const studentLoginRoute = read('../app/login/student/page.tsx')
  const service = read('../services/auth-service.ts')
  const api = read('../lib/api-client.ts')

  assert.match(studentLoginRoute, /await loginStudentByPin\(pin\)/)
  assert.match(studentLoginRoute, /maxLength=\{5\}/)
  assert.match(studentLoginRoute, /inputMode="numeric"/)
  assert.doesNotMatch(studentLoginRoute, /localStorage|sessionStorage/)
  assert.match(login, /\/\^\\d\{5\}\$\//)
  assert.match(login, /pattern="\[0-9\]\{5\}"/)
  assert.match(login, /replace\(\/\\D\/g, ''\)/)
  assert.match(service, /\/auth\/student\/pin-login/)
  assert.match(service, /setStoredToken\(data\.token, true\)/)
  assert.match(api, /const storage = labSession \? window\.sessionStorage : window\.localStorage/)
})

test('frontend resume and progress services use server-authoritative endpoints', () => {
  const resume = read('../app/student/continue/page.tsx')
  const curriculum = read('../services/curriculum-service.ts')
  const progress = read('../services/progress-service.ts')

  assert.match(resume, /Never trust the URL/)
  assert.match(resume, /curriculumService\.getNextLesson\(\)/)
  assert.match(curriculum, /\/students\/me\/next-lesson/)
  assert.match(curriculum, /\/students\/me\/curriculum/)
  assert.match(progress, /\/students\/me\/progress/)
  assert.doesNotMatch(resume, /lessonId\s*===|status\s*===\s*['"]completed/)
})

test('student route guard and canonical lesson registry remain in place', () => {
  const layout = read('../app/student/layout.tsx')
  const registry = read('../features/lessons/registry.ts')

  assert.match(layout, /status !== 'authenticated' \|\| role !== 'STUDENT' \|\| !student/)
  assert.match(layout, /router\.replace/)
  assert.match(registry, /\/\*\* Student resolver/)
  assert.match(registry, /studentPlayable/)
  assert.match(registry, /staffOnlyPreview/)
  assert.match(registry, /not available to students/)
})

test('giving-directions direct route is student-guarded and requests a server checkpoint', () => {
  const layout = read('../app/student/layout.tsx')
  const page = read('../app/student/giving-directions/page.tsx')
  assert.match(layout, /pathname === '\/student\/giving-directions'/)
  assert.match(layout, /status !== 'authenticated' \|\| role !== 'STUDENT' \|\| !student/)
  assert.match(page, /\/spoken-v2-student\/directions\/start/)
  assert.match(page, /AbortController/)
})

test('retired Class 1 volume links return to the canonical lesson flow', () => {
  const home = read('../app/student/home/page.tsx')
  const catalog = read('../app/student/class-1/page.tsx')
  const volume = read('../app/student/class-1/volumes/[volumeId]/page.tsx')
  assert.doesNotMatch(home, /Class 1 Volumes|href="\/student\/class-1"/)
  assert.match(catalog, /redirect\('\/student\/continue'\)/)
  assert.match(volume, /redirect\('\/student\/continue'\)/)
})

test('shared multilingual message catalog contains both support languages',()=>{
  const messages=JSON.parse(read('../components/i18n/messages.json'))
  assert.ok(Object.keys(messages).length>70)
  for(const item of Object.values(messages)){
    assert.match(item.mr,/[\u0900-\u097f]/)
    assert.match(item.hi,/[\u0900-\u097f]/)
  }
  const provider=read('../components/i18n/language-provider.tsx')
  assert.match(provider,/document\.documentElement\.lang=locale/)
  assert.doesNotMatch(provider,/localStorage|sessionStorage/)
  assert.match(read('../app/layout.tsx'),/<AuthProvider><LanguageProvider>/)
})

test('KG and other legacy grades retain existing student UI locale and no V2 selector',()=>{
  const provider=read('../components/i18n/language-provider.tsx')
  const shell=read('../components/student/shell/student-portal-shell.tsx')
  const layout=read('../app/student/layout.tsx')
  assert.match(provider,/student\.grade>=1&&student\.grade<=8/)
  assert.match(provider,/studentRoute&&!spokenGrade/)
  assert.match(provider,/locale:AppLocale=legacyRoute\?'en':selectedLocale/)
  assert.match(shell,/\{spokenGrade && <LanguageSelector \/>\}/)
  assert.match(layout,/message="Miss Julie is opening your letter garden\.\.\."/)
  assert.doesNotMatch(layout,/useLanguage/)
})
