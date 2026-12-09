import { redirect } from 'next/navigation'

// Retired volume track: use the existing server-authoritative lesson resume.
export default function Class1VolumesPage() {
  redirect('/student/continue')
}
