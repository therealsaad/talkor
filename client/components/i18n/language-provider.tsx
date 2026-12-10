'use client'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import translations from './messages.json'
import { usePathname } from 'next/navigation'
import { useAuth } from '@/components/auth/auth-provider'

export type AppLocale = 'en' | 'mr' | 'hi'
export type MessageKey = keyof typeof translations
export function isAppLocale(value:unknown): value is AppLocale {
  return value === 'en' || value === 'mr' || value === 'hi'
}
type LocaleContext = {locale:AppLocale;setLocale:(locale:AppLocale)=>void;t:(key:MessageKey)=>string}
const Context=createContext<LocaleContext | null>(null)
export function LanguageProvider({children}:{children:ReactNode}){
  // In-memory preference: no student identity, token or language stored on shared school PCs.
  const [selectedLocale,setSelectedLocale]=useState<AppLocale>('en')
  const pathname=usePathname() || ''
  const {student,status}=useAuth()
  // KG and other legacy grades never inherit V2 localization or document fonts.
  const studentRoute=pathname==='/student'||pathname.startsWith('/student/')
  const spokenGrade=status==='authenticated'&&typeof student?.grade==='number'&&Number.isInteger(student.grade)&&student.grade>=1&&student.grade<=8
  const legacyRoute=pathname==='/student/kg'||pathname.startsWith('/student/kg/')||pathname.startsWith('/school/kg-')||(studentRoute&&!spokenGrade)
  const locale:AppLocale=legacyRoute?'en':selectedLocale
  useEffect(()=>{document.documentElement.lang=locale},[locale])
  const value=useMemo<LocaleContext>(()=>({locale,setLocale:setSelectedLocale,t:(key)=>locale==='en'?key:translations[key][locale]}),[locale])
  return <Context.Provider value={value}>{children}</Context.Provider>
}
export function useLanguage(){
  const context=useContext(Context)
  if(!context)throw new Error('LanguageProvider is missing')
  return context
}
export function LanguageSelector(){
  const {locale,setLocale,t}=useLanguage()
  return <label className="talkora-language-select">
    <span>{t('Language')}</span>
    <select value={locale} onChange={e=>{if(isAppLocale(e.target.value))setLocale(e.target.value)}}>
      <option value="en" lang="en">English</option>
      <option value="mr" lang="mr">मराठी</option>
      <option value="hi" lang="hi">हिन्दी</option>
    </select>
  </label>
}
