'use client'
import { useEffect, useState } from 'react'
import Image from 'next/image'
import { Volume2 } from 'lucide-react'
import data from '../../../../../../backend/src/curriculum/spoken-v2/health-and-doctor.json'
import styles from './health-doctor.module.css'

type Session=(typeof data.sessions)[number]
type Character=(typeof data.characters)[number]
type Locale='en'|'hi'|'mr'
type Evaluation={rubric:{vocabulary:{score:number};grammar:{score:number};fluency:{score:number|null};pronunciation:{score:number|null}},wordCount:number,sentenceCount:number,focusSkill:string}
const byId=new Map(data.characters.map(c=>[c.id,c]))
const core=new Map(data.coreVocabulary.map(w=>[w.word,w]))
function CharacterActor({character,active,animate,canExplore,onSelect}:{character:Character,active:boolean,animate:boolean,canExplore:boolean,onSelect:()=>void}) {
  const [motion,setMotion]=useState(false)
  const [failed,setFailed]=useState(false)
  useEffect(()=>{const query=window.matchMedia('(prefers-reduced-motion: reduce)');const sync=()=>setMotion(!query.matches);sync();query.addEventListener('change',sync);return()=>query.removeEventListener('change',sync)},[])
  const action=character.id==='nurse-kavya'?'/lessons/class-05/level-02/nurse-kavya-welcome.gif':undefined
  const showAction=Boolean(action&&animate&&motion&&!failed)
  return <div className={styles.campusCharSlot}>
    <button type="button" className={styles.campusChar} data-character={character.id} data-role={character.role} data-highlighted={active} disabled={!canExplore}
      aria-label={`Meet ${character.name}`} onClick={onSelect} style={{'--char-accent':character.accentColor} as React.CSSProperties}>
      <span className={styles.charSpotlightRing} aria-hidden="true"/>
      <div className={styles.campusCharFigure}>
        <Image src={character.image} alt={character.name} width={300} height={440} className={styles.campusCharImg} style={{visibility:showAction?"hidden":"visible"}} unoptimized />
        {action&&showAction&&<div className={styles.characterAction}>
          <Image src={action} alt="" aria-hidden="true" width={440} height={440} unoptimized className={styles.campusCharImg} onError={()=>setFailed(true)}/>
        </div>}
      </div>
      <span className={styles.charGroundShadow} aria-hidden="true"/>
      <span className={styles.charNameBadge}><strong>{character.name}</strong></span>
    </button>
  </div>
}
export function HealthSceneStage({session,stage,demonstrating,locale,lastEvaluation,highlightedCharacterId,onSpeakWord}:{
  session:Session;stage:number;demonstrating:boolean;locale:Locale;lastEvaluation:Evaluation|null;highlightedCharacterId?:string|null;onSpeakWord:(word:string)=>void
}) {
  const [selected,setSelected]=useState<string|null>(null)
  const hidden=stage===3||session.acceptance.independent||session.sentenceMode==='independent'||session.sentenceMode==='assessment'
  const support=!hidden&&!demonstrating
  const selectedWord=support&&selected?core.get(selected):undefined
  const selectedChar=support&&selected?byId.get(selected):undefined
  const words=session.order===9?data.pronunciationLab.pSounds.words:session.order===10?data.pronunciationLab.tkSounds.words:session.order===11?session.coreWords:session.coreWords
  return <div className={styles.stageContent}>
    {support&&<div className={styles.vocabStrip} aria-label="Listen to reviewed English vocabulary">
      {words.slice(0,5).map(word=><button key={word} type="button" className={styles.vocabChip} data-selected={selected===word}
        onClick={()=>{setSelected(word);onSpeakWord(word)}} aria-label={`Listen to ${word}`}><Volume2 size={15} aria-hidden="true"/>{word}</button>)}
    </div>}
    <div className={styles.campusStageRow} data-count={session.characters.length}>
      {session.characters.map(id=>{
        const char=byId.get(id)
        if(!char)return null
        return <CharacterActor key={id} character={char} active={!hidden&&(highlightedCharacterId===id||selected===id)}
          animate={demonstrating&&!hidden&&id==='nurse-kavya'&&stage===0&&[1,2].includes(session.order)}
          canExplore={support} onSelect={()=>{setSelected(id);onSpeakWord(char.name)}}/>
      })}
    </div>
    {selectedWord&&<div className={styles.wordDetailToast} role="note"><strong>{selectedWord.word}:</strong>
      <span>{locale==='hi'?selectedWord.meaningHi:locale==='mr'?selectedWord.meaningMr:selectedWord.meaningEn}</span>
    </div>}
    {selectedChar&&<div className={styles.wordDetailToast} role="note"><strong>{selectedChar.name}</strong> {selectedChar.bio}</div>}
    {stage===3&&lastEvaluation&&session.order>=15&&<div className={styles.rubricPanel} aria-label="English speaking evidence">
      <div className={styles.rubricGrid}>
        <div className={styles.rubricCell}><small>Vocabulary</small><strong>{lastEvaluation.rubric.vocabulary.score}/4</strong></div>
        <div className={styles.rubricCell}><small>Grammar</small><strong>{lastEvaluation.rubric.grammar.score}/4</strong></div>
        <div className={styles.rubricCell} data-unverified="true"><small>Fluency</small><strong>Unverified</strong></div>
        <div className={styles.rubricCell} data-unverified="true"><small>Pronunciation</small><strong>Unverified</strong></div>
      </div>
    </div>}
  </div>
}
