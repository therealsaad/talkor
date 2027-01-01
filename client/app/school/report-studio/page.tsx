'use client'
import { SchoolShell } from '@/components/school/school-shell'
import { EvidenceReport } from '@/components/school/evidence-report'

export default function ReportStudioPage() {
  return <SchoolShell title="A4 report studio" subtitle="Fresh school and class reports. Select a period and class, then print or save as PDF.">
    <EvidenceReport />
  </SchoolShell>
}
