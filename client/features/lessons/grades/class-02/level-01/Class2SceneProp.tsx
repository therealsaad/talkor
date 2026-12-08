'use client'

import { useState } from 'react'
import { adventureArt, Class2AdventureArt } from './Class2AdventureArt'
import styles from './class2-student-world.module.css'

type PropKind = 'sun' | 'smile' | 'uniform' | 'teacher' | 'basket' | 'sound' | 'school' | 'bag' | 'book' | 'postcard'

/** One relevant picture per canonical activity; listening/independent checks do not reveal answers. */
const activityProps: Record<string, { kind: PropKind; label: string; interactive: boolean }> = {
  'class2-l01-v1-welcome-feeling': { kind: 'postcard', label: 'A postcard from the holidays', interactive: true },
  'class2-l01-v1-vocab-holiday': { kind: 'sun', label: 'A sunny day away from school', interactive: true },
  'class2-l01-v1-vocab-glad': { kind: 'smile', label: 'A happy face', interactive: true },
  'class2-l01-v1-vocab-uniform': { kind: 'uniform', label: 'School clothes', interactive: true },
  'class2-l01-v1-vocab-class-teacher': { kind: 'teacher', label: 'A teacher with a book', interactive: true },
  'class2-l01-v1-vocab-everything': { kind: 'basket', label: 'A basket filled with school things', interactive: true },
  'class2-l01-v1-listening-bag': { kind: 'sound', label: 'Listen carefully', interactive: false },
  'class2-l01-v1-listening-blazer-colour': { kind: 'sound', label: 'Listen carefully', interactive: false },
  'class2-l01-v1-chapter-school-return': { kind: 'school', label: 'Our school', interactive: false },
  'class2-l01-v1-sentence-frame-brought': { kind: 'bag', label: 'A school bag', interactive: true },
  'class2-l01-v1-guided-speaking-brought': { kind: 'book', label: 'A school book', interactive: true },
  'class2-l01-v1-independent-feeling': { kind: 'postcard', label: 'Our school day', interactive: false },
}

function PropArt({ kind }: { kind: PropKind }) {
  return <svg viewBox="0 0 160 160" aria-hidden="true" focusable="false">
    <ellipse cx="80" cy="144" rx="55" ry="8" fill="#24483a" opacity=".18"/>
    {kind === 'sun' && <g stroke="#cf8138" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M80 14v15M80 113v15M23 71h15M122 71h15M40 31l11 11M109 100l11 11M40 111l11-11M109 42l11-11" stroke="#efb944" strokeWidth="8"/>
      <circle cx="80" cy="71" r="39" fill="#ffda69"/><path d="M57 62q7-9 14 0M89 62q7-9 14 0M65 81q15 16 30 0" fill="none"/>
      <path d="M13 126q23-18 47 0q26-20 49 0q21-14 38 0v13H13z" fill="#8fcf9b" stroke="#4a9269"/>
    </g>}
    {kind === 'smile' && <g><circle cx="80" cy="76" r="56" fill="#ffcf65" stroke="#b97c40" strokeWidth="4"/><ellipse cx="58" cy="66" rx="6" ry="9" fill="#493b31"/><ellipse cx="102" cy="66" rx="6" ry="9" fill="#493b31"/><circle cx="46" cy="84" r="9" fill="#f39b86"/><circle cx="114" cy="84" r="9" fill="#f39b86"/><path d="M55 90q25 32 50 0" fill="#fff8e2" stroke="#493b31" strokeWidth="4" strokeLinejoin="round"/><path d="M35 32q14-12 30-12" fill="none" stroke="#fff4b4" strokeWidth="7" strokeLinecap="round"/></g>}
    {kind === 'uniform' && <g stroke="#25475c" strokeWidth="4" strokeLinejoin="round"><path d="M59 26l-32 17-17 37 29 14 8-23v60h66V71l8 23 29-14-17-37-32-17z" fill="#a8d6ec"/><path d="M59 26l21 18 21-18 13 17-19 22-15-21-15 21-19-22z" fill="#fffdf3"/><path d="M80 44v87" fill="none"/><path d="M88 80h18v23H88z" fill="#d4eaf1"/><circle cx="84" cy="73" r="2" fill="#25475c"/><circle cx="84" cy="108" r="2" fill="#25475c"/></g>}
    {kind === 'teacher' && <g stroke="#365260" strokeWidth="3" strokeLinejoin="round"><path d="M25 138v-21q3-32 55-32t55 32v21" fill="#527fa9"/><path d="M51 50q0-34 29-34t29 34v33H51z" fill="#59413d"/><circle cx="80" cy="58" r="25" fill="#efc2a0"/><path d="M55 43q27-27 52 0" fill="#59413d"/><path d="M71 63h2m14 0h2M72 74q8 7 16 0" fill="none" strokeLinecap="round"/><path d="M43 103q23-8 37 4q14-12 37-4v32q-23-6-37 5q-14-11-37-5z" fill="#fff5d5"/><path d="M80 107v33" fill="none"/></g>}
    {kind === 'basket' && <g stroke="#6b523a" strokeWidth="3" strokeLinejoin="round"><path d="M47 81V53q0-33 33-33t33 33v28" fill="none" stroke="#af8654" strokeWidth="10"/><path d="M37 84l-5-36 27-4 5 36M69 85V37h26v48M102 86l14-46 22 8-15 42" fill="#a8d6ec"/><path d="M22 78h116l-14 56H36z" fill="#e1b579"/><path d="M26 94h108M31 111h98M52 82l7 51M80 82v51M108 82l-7 51" stroke="#ac784a" fill="none"/><rect x="19" y="74" width="122" height="12" rx="6" fill="#f0ca90"/></g>}
    {kind === 'sound' && <g><circle cx="80" cy="78" r="57" fill="#d8edee" stroke="#4e8e91" strokeWidth="3"/><path d="M40 78h9l9-20 11 42 13-61 12 77 10-49 10 11h7" fill="none" stroke="#286e72" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"/></g>}
    {kind === 'school' && <g stroke="#745447" strokeWidth="4" strokeLinejoin="round"><path d="M26 69h108v66H26z" fill="#f1cc91"/><path d="M15 72L80 25l65 47z" fill="#b96251"/><path d="M65 135V98h30v37" fill="#618b82"/><path d="M40 84h17v18H40zM103 84h17v18h-17z" fill="#b9e3ed"/><circle cx="80" cy="62" r="12" fill="#fff6dc"/><path d="M80 55v8l6 3" fill="none" strokeLinecap="round"/></g>}
    {kind === 'bag' && <g stroke="#315b65" strokeWidth="4" strokeLinejoin="round"><path d="M65 35v-9q15-13 30 0v9" fill="none"/><rect x="31" y="33" width="98" height="104" rx="26" fill="#539caa"/><path d="M45 72q35-12 70 0v53H45z" fill="#f1b964"/><path d="M52 85h56M80 85v10" fill="none" strokeLinecap="round"/><path d="M38 49q0-12 18-12" fill="none" stroke="#b3e2df"/></g>}
    {kind === 'book' && <g stroke="#42565e" strokeWidth="4" strokeLinejoin="round"><path d="M18 35q36-12 62 11q26-23 62-11v90q-35-10-62 10q-27-20-62-10z" fill="#4f91a2"/><path d="M23 27q32-12 57 11q25-23 57-11v88q-32-11-57 11q-25-22-57-11z" fill="#fff5d7"/><path d="M80 38v88M36 53q21-4 32 5M36 70q21-4 32 5M92 58q18-10 32-5M92 75q18-10 32-5" fill="none" strokeLinecap="round"/></g>}
    {kind === 'postcard' && <g stroke="#7f6547" strokeWidth="3" strokeLinejoin="round"><rect x="15" y="30" width="130" height="97" rx="8" fill="#fff3d4"/><rect x="25" y="40" width="80" height="64" rx="4" fill="#bce4f1"/><circle cx="87" cy="54" r="10" fill="#f6bf58"/><path d="M25 104V83l27-27 27 29 14-12 12 13v18z" fill="#7fb59a"/><path d="M25 104l35-26 45 26z" fill="#a2cf9c"/><rect x="115" y="41" width="18" height="23" rx="2" fill="#e2a6a0"/><path d="M113 77h22M113 86h22M113 95h15M26 114h108" fill="none" strokeLinecap="round"/></g>}
  </svg>
}

export function Class2SceneProp({ activityKey, cue, disabled, speaking }: {
  activityKey: string; cue: string; disabled: boolean; speaking: boolean
}) {
  const [pulse, setPulse] = useState(0)
  const prop = activityProps[activityKey]
  if (!prop) return null
  const art = adventureArt[activityKey as keyof typeof adventureArt]
  const visual = <span key={pulse} className={styles.propArt} data-cue={cue} data-speaking={speaking && prop.kind === 'sound'}>{art ? <Class2AdventureArt kind={art}/> : <PropArt kind={prop.kind}/>}</span>
  // Picture interactions are visual only: they never answer, score, advance, or request audio.
  return prop.interactive
    ? <button type="button" className={styles.sceneProp} aria-label={`Explore picture: ${prop.label}`} disabled={disabled} onClick={() => setPulse(value => value + 1)}>{visual}</button>
    : <div className={styles.sceneProp} role="img" aria-label={prop.label}>{visual}</div>
}
