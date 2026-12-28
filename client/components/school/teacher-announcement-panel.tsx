'use client'

import { useEffect, useState } from 'react'
import { apiClient } from '@/lib/api-client'
import { SectionCard } from '@/components/educator-ui'

type TeacherNotice = {
  id: string
  title: string
  message: string
  category: string
  priority: string
  publishAt: string
  expiresAt: string | null
  acknowledged: boolean
}

export function TeacherAnnouncementPanel() {
  const [rows, setRows] = useState<TeacherNotice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function load() {
    try {
      setRows(await apiClient<TeacherNotice[]>('/teacher/announcements'))
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Announcements could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [])

  async function acknowledge(id: string) {
    try {
      await apiClient(`/teacher/announcements/${id}/acknowledge`, { method: 'POST', body: '{}' })
      setRows((current) => current.map((row) => row.id === id ? { ...row, acknowledged: true } : row))
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Acknowledgment could not be saved.')
    }
  }

  return (
    <SectionCard title="School announcements" description="Published notices for your classrooms">
      {error ? <p role="alert" style={{ color: '#b42318' }}>{error}</p> : null}
      {loading ? <p>Loading announcements…</p> : null}
      {!loading && !rows.length && !error ? <p>No published announcements for your classrooms.</p> : null}
      <div style={{ display: 'grid', gap: 10 }}>
        {rows.map((row) => (
          <details key={row.id} style={{ border: '1px solid #d5e5f2', borderRadius: 10, padding: 12 }}>
            <summary style={{ cursor: 'pointer', color: '#102a43', fontWeight: 700 }}>
              {row.title} <small> · {row.priority} · {row.category}</small>
            </summary>
            <p style={{ whiteSpace: 'pre-wrap' }}>{row.message}</p>
            <small>Published {new Date(row.publishAt).toLocaleString()}</small>
            {row.acknowledged
              ? <p role="status">Acknowledged</p>
              : <button type="button" onClick={() => void acknowledge(row.id)} style={{ display: 'block', marginTop: 10, border: 0, borderRadius: 8, padding: '9px 12px', background: '#eaf4fc', color: '#0757b5', fontWeight: 700, cursor: 'pointer' }}>Acknowledge</button>}
          </details>
        ))}
      </div>
    </SectionCard>
  )
}
