'use client'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { SchoolShell } from '@/components/school/school-shell'
import { EvidenceReport } from '@/components/school/evidence-report'

export default function PrintableStudentReport() {
  const { id } = useParams<{ id: string }>()
  return <SchoolShell title="Parent & teacher progress report" subtitle="Recorded learning evidence for a private parent report.">
    <div className="a4-controls"><Link href={'/school/students/' + encodeURIComponent(id)}>← Student details</Link></div>
    <EvidenceReport studentId={id} />
  </SchoolShell>
}
