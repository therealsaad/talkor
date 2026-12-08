import { useId } from 'react'
import styles from './class2-student-world.module.css'

/** Original editable vector illustrations; never supply an answer to a listening or independent check. */
export const adventureArt = {
  'class2-l01-v1-welcome-feeling': 'morning',
  'class2-l01-v1-vocab-holiday': 'holiday',
  'class2-l01-v1-vocab-glad': 'glad',
  'class2-l01-v1-vocab-uniform': 'uniform',
  'class2-l01-v1-vocab-class-teacher': 'teacher',
  'class2-l01-v1-vocab-everything': 'everything',
  'class2-l01-v1-listening-bag': 'listening',
  'class2-l01-v1-listening-blazer-colour': 'listening',
  'class2-l01-v1-chapter-school-return': 'school',
  'class2-l01-v1-sentence-frame-brought': 'bag',
  'class2-l01-v1-guided-speaking-brought': 'desk',
  'class2-l01-v1-independent-feeling': 'courtyard',
} as const
type Art = typeof adventureArt[keyof typeof adventureArt]

function Bag({x=0,y=0}: {x?:number;y?:number}) {
  return <g transform={`translate(${x} ${y})`} stroke="#27446e" strokeWidth="3" strokeLinejoin="round"><path d="M49 24V17q17-18 34 0v7" fill="none" strokeWidth="7"/><rect x="21" y="25" width="90" height="110" rx="26" fill="#5686d9"/><path d="M36 43q30-17 60 0" stroke="#a8d5ff" fill="none" strokeWidth="6"/><rect x="32" y="84" width="68" height="42" rx="13" fill="#f2b958"/><path d="M40 95h52M66 95v10" strokeLinecap="round" fill="none"/><path d="M21 63h-8v48h8m90-48h8v48h-8" fill="#78a6e5"/></g>
}
function Books({x=0,y=0}: {x?:number;y?:number}) {
  return <g transform={`translate(${x} ${y})`} stroke="#385b73" strokeWidth="2.5" strokeLinejoin="round"><rect x="0" y="40" width="102" height="22" rx="5" fill="#d98975"/><rect x="5" y="44" width="91" height="12" rx="2" fill="#fff5d9"/><rect x="8" y="20" width="92" height="22" rx="5" fill="#6caa98"/><rect x="13" y="24" width="81" height="12" rx="2" fill="#fff5d9"/><rect x="0" y="0" width="96" height="22" rx="5" fill="#f2ba59"/><rect x="5" y="4" width="85" height="12" rx="2" fill="#fff5d9"/></g>
}
function School({x=0,y=0}: {x?:number;y?:number}) {
  return <g transform={`translate(${x} ${y})`} stroke="#925c45" strokeWidth="3" strokeLinejoin="round"><rect x="16" y="59" width="178" height="100" rx="6" fill="#f7d4a0"/><path d="M5 64 105 12 205 64z" fill="#cb765e"/><rect x="83" y="108" width="44" height="51" rx="4" fill="#608e91"/>{[35,145].map(n=><g key={n}><rect x={n} y="80" width="30" height="34" rx="3" fill="#b9e6ef"/><path d={`M${n+15} 80v34M${n} 97h30`} stroke="#fff6dc"/></g>)}<circle cx="105" cy="47" r="13" fill="#fff8e4"/><path d="M105 39v9l6 4" fill="none" strokeLinecap="round"/></g>
}
function Person({x=0,y=0,happy=false}: {x?:number;y?:number;happy?:boolean}) {
  return <g transform={`translate(${x} ${y})`} stroke="#68463e" strokeWidth="3" strokeLinejoin="round"><path d="M20 124q0-37 40-37t40 37v17H20z" fill="#81b6de"/><circle cx="60" cy="58" r="34" fill="#efbd90"/><path d="M26 54Q12 19 49 17q47-12 49 37-21-6-33-22-15 15-39 22z" fill="#59443f"/><ellipse cx="48" cy="59" rx="3" ry="5" fill="#59443f"/><ellipse cx="73" cy="59" rx="3" ry="5" fill="#59443f"/>{happy?<path d="M45 72q15 21 30 0z" fill="#fff6df"/>:<path d="M52 76q8 5 16 0" fill="none" strokeLinecap="round"/>}</g>
}
function Uniform() {
  return <g stroke="#3b5370" strokeWidth="3" strokeLinejoin="round"><path d="M125 43 92 56 75 96l35 13 9-18v56h82V91l9 18 35-13-17-40-33-13-35 20z" fill="#eaf5ff"/><path d="m125 43 35 20-17 19-23-21m75-18-35 20 17 19 23-21" fill="#fff"/><path d="m160 65-9 13 9 7 9-7zm0 20-9 43 9 10 9-10z" fill="#5288b3"/><path d="M122 152h76l13 44h-40l-11-23-11 23h-40z" fill="#426a9e"/></g>
}
export function Class2AdventureArt({kind}: {kind:Art}) {
  const id=useId()
  const indoor=['morning','uniform','teacher','everything','bag','desk'].includes(kind)
  const sound=kind==='listening'
  return <svg className={styles.adventureIllustration} viewBox="0 0 320 220" aria-hidden="true" focusable="false">
    <defs><linearGradient id={id+'sky'} x1="0" y1="0" x2="0" y2="1"><stop stopColor={sound?'#d9e5fc':indoor?'#fff2d2':'#bfe7f4'}/><stop offset="1" stopColor={sound?'#f1e4fa':indoor?'#f2d6ad':'#e8f3cb'}/></linearGradient></defs>
    <rect x="3" y="3" width="314" height="214" rx="24" fill={`url(#${id}sky)`} stroke="#fffdf5" strokeWidth="5"/>
    {!sound && (indoor?<g opacity=".75"><rect x="20" y="20" width="83" height="90" rx="8" fill="#fff9e8"/><rect x="27" y="27" width="69" height="76" rx="4" fill="#b5dfea"/><path d="M61 27v76M27 65h69" stroke="#fff9e8" strokeWidth="5"/><path d="M7 173h306v40H7z" fill="#dcb589"/></g>:<g><circle cx="260" cy="42" r="24" fill="#ffe6a0"/><path d="M5 139Q83 65 173 139T315 132v82H5z" fill="#abd2a1"/><path d="M5 176q72-35 141 0t169-3v41H5z" fill="#83bca0"/><path d="M156 173l-41 41h118l-52-41z" fill="#f6d8aa"/></g>)}
    <g className={styles.artForeground}>
      {kind==='morning'&&<g><rect x="32" y="110" width="155" height="71" rx="13" fill="#6e9ed0"/><rect x="36" y="92" width="50" height="38" rx="12" fill="#fff8e6"/><rect x="82" y="106" width="106" height="69" rx="13" fill="#b3d9eb"/><path d="M43 181v17m135-17v17" stroke="#855c48" strokeWidth="7" strokeLinecap="round"/><g transform="translate(204 36)"><rect width="85" height="86" rx="10" fill="#fffaf0" stroke="#cb8162" strokeWidth="3"/><rect width="85" height="20" rx="8" fill="#d47c66"/>{[0,1,2,3,4,5,6,7,8].map(i=><circle key={i} cx={22+(i%3)*20} cy={34+Math.floor(i/3)*18} r="4" fill={i===8?'#41896e':'#b7c6c3'}/>)}</g><g transform="translate(206 120) scale(.63)"><Bag/></g></g>}
      {kind==='holiday'&&<g><path d="M25 174q30-60 75-17t101-2 94 19v38H25z" fill="#f2d398"/><path d="M38 158q35-32 70 0" fill="none" stroke="#69aebf" strokeWidth="10" strokeLinecap="round"/><path d="M159 65q46-27 95 30h-102z" fill="#ed947e" stroke="#925d50" strokeWidth="3"/><path d="M203 66v114" stroke="#925d50" strokeWidth="5"/><g transform="translate(86 92) scale(.7)"><Person happy/></g><circle cx="154" cy="174" r="20" fill="#f6ca64" stroke="#af7941" strokeWidth="3"/><path d="m142 160 24 28m-31-13 39-4" stroke="#fff5d9" strokeWidth="4"/></g>}
      {kind==='glad'&&<g transform="translate(82 23) scale(1.3)"><Person happy/></g>}
      {kind==='uniform'&&<Uniform/>}
      {kind==='teacher'&&<g><rect x="117" y="32" width="170" height="118" rx="9" fill="#52837b" stroke="#a16d49" strokeWidth="6"/><path d="M140 64h92m-92 20h68" stroke="#e8f4d2" strokeWidth="4" strokeLinecap="round"/><rect x="136" y="160" width="149" height="26" rx="6" fill="#dca96d"/><image href="/miss-julie/teaching.webp" x="30" y="17" width="135" height="181" preserveAspectRatio="xMidYMax meet"/></g>}
      {kind==='everything'&&<g><Bag x={35} y={35}/><Books x={157} y={124}/><rect x="218" y="56" width="35" height="68" rx="13" fill="#f4a87c" stroke="#a85f49" strokeWidth="3"/><rect x="225" y="46" width="21" height="13" rx="4" fill="#6b9cb9"/><path d="M155 70l26-16 12 22-26 16z" fill="#f5d16e" stroke="#af8d4c" strokeWidth="3"/></g>}
      {kind==='listening'&&<g><circle cx="160" cy="108" r="78" fill="#fff9ef" opacity=".9"/><path d="M102 116V94a58 58 0 0 1 116 0v22" fill="none" stroke="#526eac" strokeWidth="12" strokeLinecap="round"/><rect x="93" y="105" width="27" height="48" rx="11" fill="#7c98d1"/><rect x="200" y="105" width="27" height="48" rx="11" fill="#7c98d1"/><path d="M134 122h8l8-15 11 30 12-30 8 15h6" fill="none" stroke="#438b84" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/></g>}
      {kind==='school'&&<School x={55} y={30}/>}
      {kind==='bag'&&<g><g transform="translate(91 19) scale(1.15)"><Bag/></g><rect x="34" y="174" width="252" height="18" rx="9" fill="#d5aa79"/></g>}
      {kind==='desk'&&<g><rect x="26" y="169" width="268" height="24" rx="8" fill="#c99461"/><Bag x={28} y={27}/><Books x={160} y={106}/><rect x="250" y="66" width="26" height="43" rx="8" fill="#80bdb0" stroke="#3d8278" strokeWidth="3"/></g>}
      {kind==='courtyard'&&<g><School x={55} y={15}/><path d="M21 166h62m154 0h62" stroke="#699887" strokeWidth="10" strokeLinecap="round"/><circle cx="38" cy="138" r="16" fill="#78ad89"/><circle cx="280" cy="138" r="16" fill="#78ad89"/></g>}
    </g>
    {kind==='glad'&&<g fill="#f4be60"><path d="m68 54 4 10 10 4-10 4-4 10-4-10-10-4 10-4z"/><path d="m252 47 4 10 10 4-10 4-4 10-4-10-10-4 10-4z"/></g>}
  </svg>
}
