'use client'

import { LoaderCircle } from 'lucide-react'
import { RegisteredLevelExperience } from '@/features/lessons/RegisteredLevelExperience'

export default function KGLevel6Page() {
  return <RegisteredLevelExperience
    grade={0}
    level={6}
    experienceProps={{ studentMode: true, studentStartLetter: 'A' }}
    fallback={<main className="kg-alpha kg-alpha-loading"><LoaderCircle className="kg-spin" size={24} /> Checking your Level 6 access...</main>}
  />
}
