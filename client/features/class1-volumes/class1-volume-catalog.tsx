'use client'

import Link from 'next/link'
import { ArrowRight, BookOpen, Check, Lock } from 'lucide-react'
import { useEffect, useState } from 'react'

import { TalkoraLoader } from '@/components/student/talkora-loader'
import { class1VolumeService, type Class1VolumeSummary } from '@/services/class1-volume-service'

import styles from './class1-volume-catalog.module.css'

function statusLabel(status: Class1VolumeSummary['status']): string {
  if (status === 'completed') return 'Completed'
  if (status === 'in-progress') return 'In progress'
  if (status === 'unlocked') return 'Ready to start'
  return 'Locked'
}

export function Class1VolumeCatalog() {
  const [volumes, setVolumes] = useState<Class1VolumeSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadCatalog = async () => {
    try {
      setVolumes(await class1VolumeService.getCatalog())
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Class 1 volumes could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    void class1VolumeService.getCatalog()
      .then((result) => {
        if (active) {
          setVolumes(result)
          setError('')
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : 'Class 1 volumes could not be loaded.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  if (loading) return <TalkoraLoader compact message="Finding your Class 1 volumes..." />

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <p className={styles.kicker}>A SEPARATE CLASS 1 LEARNING TRACK</p>
        <h1>Class 1 Volumes</h1>
        <p>Learn one topic at a time with Miss Julie. Your volume progress is saved separately from your Adventure Map.</p>
      </header>

      {error ? (
        <div className={styles.error} role="alert">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true)
              setError('')
              void loadCatalog()
            }}
          >
            Try again
          </button>
        </div>
      ) : volumes.length ? (
        <div className={styles.grid}>
          {volumes.map((volume) => {
            const available = volume.status !== 'locked'
            const card = (
              <>
                <span className={styles.volumeNumber}>VOLUME {String(volume.order).padStart(2, '0')}</span>
                <span className={styles.icon} aria-hidden="true">
                  {volume.status === 'completed' ? <Check size={24} /> : available ? <BookOpen size={24} /> : <Lock size={24} />}
                </span>
                <h2>{volume.title}</h2>
                <p>{volume.description}</p>
                <span className={`${styles.status} ${available ? styles.available : styles.locked}`}>
                  {statusLabel(volume.status)}
                </span>
                <span className={styles.progress}>
                  {volume.completedActivityCount} of {volume.activityCount} activities complete
                </span>
                <span className={styles.action}>
                  {available ? 'Open volume' : 'Complete the previous volume first'}
                  {available && <ArrowRight size={17} aria-hidden="true" />}
                </span>
              </>
            )

            return available ? (
              <Link className={styles.card} href={`/student/class-1/volumes/${encodeURIComponent(volume.id)}`} key={volume.id}>
                {card}
              </Link>
            ) : (
              <article className={`${styles.card} ${styles.cardLocked}`} key={volume.id} aria-label={`${volume.title}, locked`}>
                {card}
              </article>
            )
          })}
        </div>
      ) : (
        <p className={styles.empty} role="status">There are no published Class 1 volumes yet.</p>
      )}
    </main>
  )
}
