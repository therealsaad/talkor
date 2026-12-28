import Image from 'next/image'
import { talkoraAssets } from '@/config/talkora-assets'
import styles from './hello-and-me.module.css'

/** Original UI illustrations, no new teacher identity or copyrighted artwork. */
export function StoryProp({word}:{word:string}){
 if(word==='teacher'||word==='boy'||word==='girl'||word==='friend'){
  return <span className={styles.propPortrait} aria-hidden="true">
   <Image src={word==='teacher'?talkoraAssets.julie.welcome:word==='girl'?talkoraAssets.students.GIRL:talkoraAssets.students.BOY} width={96} height={104} alt="" className={styles.propPerson}/>
   {word==='friend'&&<Image src={talkoraAssets.students.GIRL} width={96} height={104} alt="" className={styles.propFriend}/>}
  </span>
 }
 return <svg className={styles.propArt} viewBox="0 0 112 104" fill="none" aria-hidden="true">
  <ellipse cx="56" cy="94" rx="37" ry="6" fill="#253765" opacity=".12"/>
  {word==='book'?<g stroke="#1b4d8a" strokeWidth="2.5" strokeLinejoin="round"><path d="M17 17Q39 9 56 24Q76 9 95 17V82Q75 75 56 89Q38 76 17 82Z" fill="#2d73ce"/><path d="M21 13Q40 11 56 26V83Q37 69 21 76Z" fill="#fff5da"/><path d="M56 26Q75 11 91 13V76Q74 70 56 83Z" fill="#fff"/><path d="M30 32L45 35M30 43L45 46M30 54L45 57M65 35L81 31M65 46L81 42M65 57L81 53" stroke="#99b2d6" strokeLinecap="round"/><path d="M67 15V49L75 44L82 46V13" fill="#f77260" stroke="none"/></g>:
  word==='bag'?<g stroke="#183d7c" strokeWidth="2.5" strokeLinejoin="round"><path d="M41 25V17Q41 7 56 7Q71 7 71 17V25" stroke="#3656bd" strokeWidth="8"/><path d="M22 76V42Q22 19 56 19Q90 19 90 42V80Q90 90 80 90H31Q22 90 22 76Z" fill="#6a74e7"/><path d="M33 27Q56 17 79 27V48Q79 53 74 53H38Q33 53 33 48Z" fill="#9ca8ff"/><path d="M34 61H78V85H34Z" fill="#ffbd52"/><path d="M40 65H72" stroke="#925725" strokeLinecap="round"/><path d="M23 49H17V76H23M89 49H95V76H89" fill="#4b58bf"/><circle cx="56" cy="43" r="4" fill="#ffed9e"/></g>:
  word==='school'?<g stroke="#894a39" strokeWidth="2.5" strokeLinejoin="round"><path d="M13 46L56 9L99 46Z" fill="#f48161"/><path d="M21 44H91V89H21Z" fill="#ffdd92"/><path d="M44 89V62Q56 49 68 62V89" fill="#7195dc"/><path d="M29 52H40V66H29ZM73 52H84V66H73Z" fill="#b9f1ff"/><circle cx="56" cy="35" r="9" fill="#fff8db"/><path d="M56 30V35L60 37" strokeLinecap="round"/><path d="M56 9V2L76 7L56 12" fill="#e47b5c"/></g>:
  word==='name'?<g stroke="#355b99" strokeWidth="2.5" strokeLinejoin="round"><path d="M46 10H66V30H46Z" fill="#7c9bf3"/><rect x="16" y="25" width="80" height="57" rx="12" fill="#fff8e5"/><rect x="22" y="31" width="68" height="14" rx="4" fill="#6a74e7" stroke="none"/><circle cx="37" cy="57" r="8" fill="#e8ac77" stroke="none"/><path d="M25 75Q25 63 37 63Q49 63 49 75" fill="#72c6d7" stroke="none"/><path d="M57 55H83M57 65H79" strokeLinecap="round" stroke="#99b2d6"/></g>:
  <g strokeLinecap="round" strokeLinejoin="round"><path d="M30 68Q12 49 23 40Q28 36 37 47L31 23Q29 15 36 14Q41 13 44 20L51 38L48 13Q48 6 55 6Q60 6 62 14L65 37L69 17Q70 10 76 11Q82 13 81 20L78 43L85 30Q89 24 95 28Q100 31 96 38L87 64Q82 83 61 89Q41 94 30 68Z" fill="#ffd1a1" stroke="#ba7648" strokeWidth="2.5"/><path d="M47 63Q60 54 74 60" stroke="#c78c5d" strokeWidth="2.5"/><path d={word==='goodbye'?'M10 20Q4 31 10 43M18 13Q11 22 15 33':'M13 13Q5 18 6 29M22 7Q14 9 13 16'} stroke="#547bd7" strokeWidth="3"/><path d="M99 7L104 12L99 17L94 12Z" fill="#f6b948"/></g>}
 </svg>
}
