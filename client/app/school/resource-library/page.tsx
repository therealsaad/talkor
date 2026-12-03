'use client'

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { BookOpen, Heart, Layers3, Search, Star } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { PortalDialog } from '@/components/portal/portal-dialog'
import {
  teacherPortalService,
  type TeacherClassroom,
  type TeacherCurriculum,
  type TeacherResource,
  type TeacherResourceList,
  type TeacherResourceType,
} from '@/services/teacher-portal-service'
import styles from '../teacher-portal.module.css'

type Collection = 'all' | 'favorites' | 'recent'

function resourceTypeLabel(type: TeacherResourceType) {
  if (type === 'activity') return 'Published activity'
  return 'Published lesson'
}

export default function TeachingResourceLibraryPage() {
  const [classrooms, setClassrooms] = useState<TeacherClassroom[]>([])
  const [curricula, setCurricula] = useState<TeacherCurriculum[]>([])
  const [data, setData] = useState<TeacherResourceList | null>(null)
  const [items, setItems] = useState<TeacherResource[]>([])
  const [collection, setCollection] = useState<Collection>('all')
  const [type, setType] = useState<'all' | TeacherResourceType>('all')
  const [grade, setGrade] = useState('')
  const [levelId, setLevelId] = useState('')
  const [lessonId, setLessonId] = useState('')
  const [searchText, setSearchText] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [activeResource, setActiveResource] = useState<TeacherResource | null>(null)
  const [busyKey, setBusyKey] = useState('')

  useEffect(() => {
    const requestedLessonId = new URLSearchParams(window.location.search).get('lessonId')
    if (requestedLessonId) setLessonId(requestedLessonId)
  }, [])

  useEffect(() => {
    let active = true
    void teacherPortalService.getClassrooms()
      .then(async (assigned) => {
        const catalog = await Promise.all(assigned.map((classroom) => teacherPortalService.getCurriculum(classroom.classId)))
        if (!active) return
        setClassrooms(assigned)
        setCurricula(catalog.flat())
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Assigned curriculum could not be loaded.') })
    return () => { active = false }
  }, [])

  const load = useCallback(async (nextPage = 1, append = false) => {
    if (append) setLoadingMore(true)
    else setLoading(true)
    setError('')
    try {
      const result = await teacherPortalService.listResources({
        ...(grade ? { grade: Number(grade) } : {}),
        ...(levelId ? { levelId } : {}),
        ...(lessonId ? { lessonId } : {}),
        type,
        collection,
        ...(query ? { q: query } : {}),
        page: nextPage,
        limit: 40,
      })
      setData(result)
      setItems((current) => append ? [...current, ...result.items] : result.items)
      setPage(nextPage)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Published teaching resources could not be loaded.')
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [collection, grade, lessonId, levelId, query, type])

  useEffect(() => { void load(1) }, [load])

  const levelOptions = useMemo(() => curricula.flatMap((curriculum) =>
    curriculum.levels
      .filter((level) => !grade || level.grade === Number(grade))
      .map((level) => ({ id: level.id, grade: level.grade, number: level.number, title: level.title })),
  ), [curricula, grade])
  const lessonOptions = useMemo(() => curricula.flatMap((curriculum) =>
    curriculum.levels
      .filter((level) => (!grade || level.grade === Number(grade)) && (!levelId || level.id === levelId))
      .flatMap((level) => level.lessons.map((lesson) => ({
        id: lesson.id,
        title: lesson.title,
        grade: level.grade,
        levelTitle: level.title,
        levelNumber: level.number,
      }))),
  ), [curricula, grade, levelId])

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setQuery(searchText.trim())
  }

  async function toggleFavorite(resource: TeacherResource) {
    setBusyKey(resource.resourceKey)
    setError('')
    try {
      const result = await teacherPortalService.setFavorite(resource.resourceKey, !resource.favorite)
      setItems((current) => current.map((item) =>
        item.resourceKey === resource.resourceKey ? { ...item, favorite: result.favorite } : item,
      ))
      if (activeResource?.resourceKey === resource.resourceKey) {
        setActiveResource({ ...activeResource, favorite: result.favorite })
      }
      if (collection === 'favorites' && !result.favorite) {
        setItems((current) => current.filter((item) => item.resourceKey !== resource.resourceKey))
        setData((current) => current ? { ...current, total: Math.max(0, current.total - 1) } : current)
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The favorite could not be updated.')
    } finally {
      setBusyKey('')
    }
  }

  async function openResource(resource: TeacherResource) {
    setBusyKey(resource.resourceKey)
    setError('')
    try {
      const opened = await teacherPortalService.openResource(resource.resourceKey)
      setActiveResource(opened)
      setItems((current) => current.map((item) =>
        item.resourceKey === resource.resourceKey
          ? { ...item, lastUsedAt: opened.lastUsedAt, useCount: opened.useCount }
          : item,
      ))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'This published resource could not be opened.')
    } finally {
      setBusyKey('')
    }
  }

  return (
    <SchoolShell title="Teaching Resource Library" subtitle="Search published lessons and teacher-facing activities available to your assigned grades.">
      <main className={styles.page}>
        {error ? <div className={styles.alert} role="alert">{error}</div> : null}
        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div><h2><BookOpen size={19} /> Published Talkora materials</h2><p>Only active, published lesson text and teacher-facing activities appear here. No approved standalone audio, video, image, or download mapping is available yet.</p></div>
            <span className={styles.badge}>Assigned classes only</span>
          </div>
          <div className={styles.tabs} role="tablist" aria-label="Resource collection">
            {([
              ['all', 'All resources'],
              ['favorites', 'Favorites'],
              ['recent', 'Recently used'],
            ] as const).map(([key, label]) => <button
              type="button"
              role="tab"
              aria-selected={collection === key}
              key={key}
              className={`${styles.tab} ${collection === key ? styles.tabActive : ''}`}
              onClick={() => setCollection(key)}
            >{label}</button>)}
          </div>
          <div className={styles.filters} style={{ marginTop: 16 }}>
            <label className={styles.label}>Grade
              <select className={styles.select} value={grade} onChange={(event) => { setGrade(event.target.value); setLevelId(''); setLessonId('') }}>
                <option value="">All assigned grades</option>
                {[...new Set(classrooms.map((classroom) => classroom.grade))].sort((a, b) => a - b).map((value) => <option key={value} value={value}>{value === 0 ? 'Kindergarten' : `Grade ${value}`}</option>)}
              </select>
            </label>
            <label className={styles.label}>Lesson
              <select className={styles.select} value={lessonId} onChange={(event) => setLessonId(event.target.value)}>
                <option value="">All lessons</option>
                {lessonOptions.map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.grade === 0 ? 'KG' : `Grade ${lesson.grade}`} · Level {lesson.levelNumber} · {lesson.title}</option>)}
              </select>
            </label>
            <label className={styles.label}>Level
              <select className={styles.select} value={levelId} onChange={(event) => { setLevelId(event.target.value); setLessonId('') }}>
                <option value="">All levels</option>
                {levelOptions.map((level) => <option key={level.id} value={level.id}>{level.grade === 0 ? 'KG' : `Grade ${level.grade}`} · Level {level.number} · {level.title}</option>)}
              </select>
            </label>
            <label className={styles.label}>Resource type
              <select className={styles.select} value={type} onChange={(event) => setType(event.target.value as 'all' | TeacherResourceType)}>
                <option value="all">All published types</option>
                <option value="lesson">Lesson materials</option>
                <option value="activity">Activities</option>
              </select>
            </label>
            <form onSubmit={submitSearch} style={{ display: 'flex', alignItems: 'end', gap: 8, flex: '1 1 270px' }}>
              <label className={styles.label} style={{ flex: 1 }}>Search curriculum
                <input className={styles.search} value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Title, prompt, or learning objective" />
              </label>
              <button type="submit" className={styles.button} aria-label="Search resources"><Search size={15} /> Search</button>
            </form>
          </div>
          <div className={styles.statusText} role="status">{loading ? 'Loading resources…' : `${data?.total || 0} matching ${data?.total === 1 ? 'resource' : 'resources'}`}</div>
        </section>

        {items.length ? <section className={styles.resourceGrid} aria-label="Teaching resources">
          {items.map((resource) => <article className={styles.resourceCard} key={resource.resourceKey}>
            <div className={styles.actions} style={{ justifyContent: 'space-between' }}>
              <span className={styles.badge}>{resourceTypeLabel(resource.type)}</span>
              <button type="button" className={styles.buttonQuiet} disabled={busyKey === resource.resourceKey} aria-label={`${resource.favorite ? 'Remove' : 'Add'} ${resource.title} ${resource.favorite ? 'from' : 'to'} favorites`} onClick={() => void toggleFavorite(resource)}>
                <Heart size={15} fill={resource.favorite ? 'currentColor' : 'none'} />
              </button>
            </div>
            <h3>{resource.title}</h3>
            <p className={styles.muted}>{resource.description || 'Published lesson content'} </p>
            <div className={styles.statusText}>{resource.grade === 0 ? 'Kindergarten' : `Grade ${resource.grade}`} · Level {resource.levelNumber} · {resource.levelTitle}</div>
            <div className={styles.actions}>
              <button type="button" className={styles.buttonSecondary} disabled={busyKey === resource.resourceKey} onClick={() => void openResource(resource)}>
                <Layers3 size={14} /> Preview
              </button>
              {resource.lastUsedAt ? <span className={styles.statusText}><Star size={12} /> Used {resource.useCount}×</span> : null}
            </div>
          </article>)}
        </section> : !loading ? <div className={styles.empty}>
          {classrooms.length ? 'No resources match these filters. Try another grade, type, or search term.' : 'No assigned classrooms or published materials are available to this teacher account.'}
        </div> : null}

        {data && items.length < data.total ? <div className={styles.actions} style={{ justifyContent: 'center' }}>
          <button type="button" className={styles.buttonSecondary} disabled={loadingMore} onClick={() => void load(page + 1, true)}>{loadingMore ? 'Loading…' : 'Load more resources'}</button>
        </div> : null}

        <PortalDialog isOpen={Boolean(activeResource)} onClose={() => setActiveResource(null)} title={activeResource?.title || 'Resource preview'} subtitle={activeResource ? `${resourceTypeLabel(activeResource.type)} · ${activeResource.grade === 0 ? 'Kindergarten' : `Grade ${activeResource.grade}`} · Level ${activeResource.levelNumber}` : undefined} maxWidth={720}>
          {activeResource ? <div className={styles.page}>
            {activeResource.teacherIntroduction ? <p>{activeResource.teacherIntroduction}</p> : null}
            {activeResource.teacherPrompt ? <div className={styles.info}><strong>Teacher prompt</strong><p>{activeResource.teacherPrompt}</p></div> : null}
            {activeResource.instruction ? <div><strong>Instruction</strong><p className={styles.muted}>{activeResource.instruction}</p></div> : null}
            {activeResource.prompt && activeResource.prompt !== activeResource.teacherPrompt ? <div><strong>Published prompt</strong><p className={styles.muted}>{activeResource.prompt}</p></div> : null}
            {activeResource.learningObjectives.length ? <div><strong>Learning objectives</strong><ul>{activeResource.learningObjectives.map((objective) => <li key={objective}>{objective}</li>)}</ul></div> : null}
            <div className={styles.info}>This preview is teacher-facing and contains no answer options, answer keys, or student records.</div>
            <div className={styles.actions}>
              <Link className={styles.button} href={`/school/classroom-studio?classId=${encodeURIComponent(activeResource.classId)}&lessonId=${encodeURIComponent(activeResource.lessonId)}`} onClick={() => setActiveResource(null)}>Open in Teaching Studio</Link>
              <button type="button" className={styles.buttonSecondary} onClick={() => void toggleFavorite(activeResource)}><Heart size={14} fill={activeResource.favorite ? 'currentColor' : 'none'} /> {activeResource.favorite ? 'Unfavorite' : 'Favorite'}</button>
            </div>
          </div> : null}
        </PortalDialog>
      </main>
    </SchoolShell>
  )
}
