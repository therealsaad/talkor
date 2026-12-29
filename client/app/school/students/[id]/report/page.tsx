'use client'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { SchoolShell } from '@/components/school/school-shell'
import { EvidenceReport } from '@/components/school/evidence-report'
import { GuidedLearningInsights } from '@/components/school/guided-learning-insights'

export default function PrintableStudentReport() {
  const { id } = useParams<{ id: string }>()
  return <SchoolShell title="Parent & teacher progress report" subtitle="Recorded learning evidence for a private parent report.">
    <div className="a4-controls"><Link href={'/school/students/' + encodeURIComponent(id)}>← Student details</Link></div>
    <EvidenceReport studentId={id} />
    <div className="a4-noprint"><GuidedLearningInsights studentId={id} /></div>
  </SchoolShell>
}
