'use client'

import { FormEvent, useEffect, useState } from 'react'
import { Megaphone, Plus, RefreshCw } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { PageHeader, MetricCard, SectionCard, FilterBar, DataTable, StatusIndicator, PaginationControls, ConfirmDialog, FormField, ApplicationState } from '@/components/educator-ui'
import { announcementsService, type AnnouncementRecord, type AnnouncementInput, type AnnouncementAudience } from '@/services/announcements-service'
import './announcements.css'

type Tab = 'all' | 'published' | 'scheduled' | 'draft' | 'archived'

export default function AnnouncementsPage() {
  const [tab, setTab] = useState<Tab>('all')
  const [summary, setSummary] = useState<{ total:number;published:number;scheduled:number;draft:number;archived:number } | null>(null)
  const [rows, setRows] = useState<AnnouncementRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [reload, setReload] = useState(0)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [category, setCategory] = useState<AnnouncementRecord['category']>('general')
  const [priority, setPriority] = useState<AnnouncementRecord['priority']>('normal')
  const [audience, setAudience] = useState<AnnouncementAudience>({ type: 'all_teachers' })
  const [publishAt, setPublishAt] = useState('')
  const [expiresAt, setExpiresAt] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    Promise.all([
      announcementsService.summary(),
      announcementsService.list({ page, limit: 25, search: search || undefined, status: tab === 'all' ? undefined : tab }),
    ]).then(([counts, listing]) => {
      if (!active) return
      setSummary(counts)
      setRows(listing.rows)
      setPages(listing.pagination.pages)
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Announcements could not be loaded.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [tab, page, search, reload])

  function resetForm() {
    setTitle('')
    setMessage('')
    setCategory('general')
    setPriority('normal')
    setAudience({ type: 'all_teachers' })
    setPublishAt('')
    setExpiresAt('')
    setFormError('')
  }

  async function save(status: 'draft' | 'scheduled' | 'published') {
    setBusy(true)
    setFormError('')
    try {
      if (title.trim().length < 3) throw new Error('Use at least 3 characters for the title.')
      if (message.trim().length < 1) throw new Error('Message is required.')
      const input: AnnouncementInput = {
        title: title.trim(),
        message: message.trim(),
        category,
        priority,
        audience,
        publishAt: publishAt ? new Date(publishAt).toISOString() : undefined,
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : undefined,
        status,
      }
      await announcementsService.create(input)
      setDialogOpen(false)
      resetForm()
      setReload((value) => value + 1)
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : 'Announcement could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
  }

  async function transition(row: AnnouncementRecord, action: 'publish' | 'archive' | 'cancel') {
    setBusy(true)
    setError('')
    try {
      await announcementsService.transition(row._id, action)
      setReload((value) => value + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Announcement status could not be changed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SchoolShell title="Announcements" subtitle="School-to-educator announcements and communication." workspaceClassName="announcements-workspace">
      <main className="announcements-page">
        <PageHeader
          title="Announcements & Communication"
          description="Create, schedule and manage persisted school notices"
          icon={Megaphone}
          actions={(
            <>
              <button type="button" className="announcement-action" onClick={() => setReload((value) => value + 1)}><RefreshCw size={16} /> Refresh</button>
              <button type="button" className="announcement-action announcement-action--primary" onClick={() => setDialogOpen(true)}><Plus size={16} /> Create announcement</button>
            </>
          )}
        />
        {error ? <ApplicationState kind="error" title="Announcements could not be loaded" description={error} /> : null}
        <section className="announcement-metrics" aria-label="Announcement overview">
          <MetricCard label="Total" value={summary?.total ?? null} loading={loading} unavailable={!loading && summary == null} icon={Megaphone} />
          <MetricCard label="Published" value={summary?.published ?? null} loading={loading} unavailable={!loading && summary == null} variant="success" />
          <MetricCard label="Scheduled" value={summary?.scheduled ?? null} loading={loading} unavailable={!loading && summary == null} />
          <MetricCard label="Draft" value={summary?.draft ?? null} loading={loading} unavailable={!loading && summary == null} variant="warning" />
          <MetricCard label="Archived" value={summary?.archived ?? null} loading={loading} unavailable={!loading && summary == null} variant="neutral" />
        </section>

        <SectionCard title="Announcement management" actions={
          <div className="announcement-tabs" role="tablist" aria-label="Announcement status">
            {(['all', 'published', 'scheduled', 'draft', 'archived'] as Tab[]).map((id) => (
              <button type="button" role="tab" aria-selected={tab === id} key={id} onClick={() => { setTab(id); setPage(1) }}>
                {id === 'all' ? 'All' : id[0].toUpperCase() + id.slice(1)}
              </button>
            ))}
          </div>
        }>
          <FilterBar search={search} onSearchChange={(value) => { setSearch(value); setPage(1) }} onClear={() => { setSearch(''); setPage(1) }} clearDisabled={!search} />
          <DataTable
            caption="School announcements"
            loading={loading}
            error={error || undefined}
            rows={rows}
            getRowId={(row) => row._id}
            emptyMessage="No announcements match this view."
            columns={[
              { id: 'title', header: 'Title', accessor: (row) => row.title },
              { id: 'category', header: 'Category', accessor: (row) => row.category },
              { id: 'priority', header: 'Priority', accessor: (row) => row.priority },
              { id: 'audience', header: 'Audience', accessor: (row) => row.audience.type.replaceAll('_', ' ') },
              { id: 'publish', header: 'Publication', accessor: (row) => new Date(row.publishAt).toLocaleString() },
              { id: 'status', header: 'Status', accessor: (row) => <StatusIndicator status={row.status} /> },
            ]}
            actions={[
              { label: 'Publish', onClick: (row) => void transition(row, 'publish'), disabled: (row) => row.status === 'published' || row.status === 'archived' || busy },
              { label: 'Archive', onClick: (row) => void transition(row, 'archive'), disabled: (row) => row.status === 'archived' || busy },
              { label: 'Cancel schedule', onClick: (row) => void transition(row, 'cancel'), disabled: (row) => row.status !== 'scheduled' || busy },
            ]}
          />
          <PaginationControls currentPage={page} totalPages={pages} onPageChange={setPage} />
        </SectionCard>

        {dialogOpen ? (
          <ConfirmDialog
            open={dialogOpen}
            onClose={() => { if (!busy) { setDialogOpen(false); resetForm() } }}
            title="Create announcement"
            description="The announcement is persisted in the selected lifecycle state."
            confirmLabel="Publish now"
            cancelLabel="Cancel"
            loading={busy}
            onConfirm={() => void save('published')}
          >
            <form className="announcement-form" onSubmit={submit}>
              {formError ? <p role="alert" className="announcement-form-error">{formError}</p> : null}
              <FormField label="Title" htmlFor="announcement-title" required helpText="Minimum 3 characters, maximum 160 characters.">
                <input id="announcement-title" className="announcement-input" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} />
              </FormField>
              <FormField label="Message" htmlFor="announcement-message" required helpText="Plain text only. Maximum 10,000 characters.">
                <textarea id="announcement-message" className="announcement-textarea" value={message} onChange={(event) => setMessage(event.target.value)} maxLength={10000} />
              </FormField>
              <div className="announcement-form-grid">
                <FormField label="Category" htmlFor="announcement-category">
                  <select id="announcement-category" className="announcement-input" value={category} onChange={(event) => setCategory(event.target.value as AnnouncementRecord['category'])}>
                    {['general', 'academic', 'curriculum', 'assessment', 'meeting', 'event', 'important'].map((value) => <option key={value} value={value}>{value}</option>)}
                  </select>
                </FormField>
                <FormField label="Priority" htmlFor="announcement-priority">
                  <select id="announcement-priority" className="announcement-input" value={priority} onChange={(event) => setPriority(event.target.value as AnnouncementRecord['priority'])}>
                    <option value="normal">Normal</option><option value="important">Important</option><option value="urgent">Urgent</option>
                  </select>
                </FormField>
              </div>
              <FormField label="Audience" htmlFor="announcement-audience" helpText="Initial audience support is all active teachers or selected teachers.">
                <select id="announcement-audience" className="announcement-input" value={audience.type} onChange={(event) => setAudience(event.target.value === 'all_teachers' ? { type: 'all_teachers' } : { type: 'selected_teachers', teacherIds: [] })}>
                  <option value="all_teachers">All active teachers</option>
                  <option value="selected_teachers" disabled>Selected teachers (requires teacher roster integration)</option>
                </select>
              </FormField>
              <div className="announcement-form-grid">
                <FormField label="Publication date and time" htmlFor="announcement-publish"><input id="announcement-publish" type="datetime-local" className="announcement-input" value={publishAt} onChange={(event) => setPublishAt(event.target.value)} /></FormField>
                <FormField label="Expiry date" htmlFor="announcement-expiry"><input id="announcement-expiry" type="datetime-local" className="announcement-input" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} /></FormField>
              </div>
              <div className="announcement-draft-actions">
                <button type="button" disabled={busy} onClick={() => void save('draft')}>Save draft</button>
                <button type="button" disabled={busy} onClick={() => void save('scheduled')}>Schedule</button>
              </div>
            </form>
          </ConfirmDialog>
        ) : null}
      </main>
    </SchoolShell>
  )
}
