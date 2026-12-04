'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Mic, Square, RotateCcw, Save } from 'lucide-react'
import { useAudioRecorder } from '@/hooks/use-audio-recorder'
import { progressService } from '@/services/progress-service'
import styles from './class2-homework.module.css'

export function Class2Homework({ tasks, localDraftAcceptance }: { tasks: string[]; localDraftAcceptance: boolean }) {
  const recorder = useAudioRecorder({ maxDurationMs: 30000, minDurationMs: 800 })
  const [answers, setAnswers] = useState(['', '', ''])
  const [phase, setPhase] = useState<'loading' | 'ready' | 'saving' | 'saved'>('loading')
  const [error, setError] = useState('')
  const [savedText, setSavedText] = useState('')
  const [audioUrl, setAudioUrl] = useState('')
  useEffect(() => {
    let live = true
    progressService.getHomePractice('class2-holidays').then(saved => {
      if (!live) return
      setSavedText(saved?.reflection || '')
      setPhase(saved ? 'saved' : 'ready')
    }).catch(cause => { if (live) { setError(cause instanceof Error ? cause.message : 'Your saved homework could not load.'); setPhase('ready') } })
    return () => { live = false }
  }, [])
  useEffect(() => {
    if (!recorder.audioBlob) { setAudioUrl(''); return }
    const url = URL.createObjectURL(recorder.audioBlob)
    setAudioUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [recorder.audioBlob])
  const recording = recorder.status === 'recording'
  const canSave = phase === 'ready' && !recording &&
    (localDraftAcceptance ? answers.every(answer => answer.trim()) : Boolean(recorder.audioBlob))
  async function save() {
    if (!canSave) return
    setPhase('saving'); setError('')
    const reflection = localDraftAcceptance ? answers.map((answer, index) => `${index + 1}. ${answer.trim()}`).join('\n')
      : 'My Holidays Are Over homework: a holiday sentence, the five new words, and what I brought to school. Recording for teacher review.'
    try {
      await progressService.saveHomePractice(reflection, recorder.audioBlob || undefined, 'class2-holidays')
      setSavedText(reflection); setPhase('saved')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Your homework could not save. Please retry.'); setPhase('ready') }
  }
  return <main className={styles.garden} data-class2-homework>
    <div className={styles.teacher} aria-hidden="true"><img src="/miss-julie/encouraging.webp" alt="" /></div>
    <section className={styles.story} aria-labelledby="class2-homework-title">
      <p className={styles.eyebrow}>Holidays Are Over · Home Garden</p>
      <h1 id="class2-homework-title">A little story to share</h1>
      <p>You explored our new words. Share them with someone at home, then tell Miss Julie about it.</p>
      <h2>Homework:</h2>
      <form onSubmit={event => { event.preventDefault(); void save() }}>
        <ol>{tasks.map((task, index) => <li key={task}>
          <label htmlFor={`class2-homework-${index}`}>{task}</label>
          {localDraftAcceptance && phase !== 'saved' && <textarea id={`class2-homework-${index}`} value={answers[index] || ''} maxLength={240}
            disabled={phase === 'loading' || phase === 'saving'} onChange={event => setAnswers(current => current.map((value, i) => i === index ? event.target.value : value))} />}
        </li>)}</ol>
        {phase === 'saved' ? <div role="status"><strong>Your practice is saved for your teacher.</strong><p className={styles.saved}>{savedText}</p></div>
          : <>
            {!localDraftAcceptance && <div className={styles.actions}>
              {recording ? <button type="button" onClick={recorder.stopRecording}><Square />Finish recording</button>
                : <button type="button" onClick={() => void recorder.startRecording()} disabled={phase === 'saving' || phase === 'loading'}><Mic />Record my homework</button>}
              {recorder.audioBlob && <button type="button" onClick={recorder.reset}><RotateCcw />Try again</button>}
              {recording && <button type="button" onClick={recorder.cancelRecording}>Cancel recording</button>}
            </div>}
            {audioUrl && <audio controls src={audioUrl} aria-label="Listen to your homework recording" />}
            <button type="submit" disabled={!canSave}><Save />{phase === 'saving' ? 'Saving your practice…' : 'Save my homework'}</button>
          </>}
        {(error || recorder.error) && <p role="alert">{error || recorder.error}</p>}
        {phase === 'loading' && <p role="status">Opening your homework…</p>}
      </form>
      <Link href="/student/home">Back to my classroom</Link>
    </section>
  </main>
}
