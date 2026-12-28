'use client'

import cards from '../../../../../../backend/src/curriculum/spoken-v2/toys-and-play.json'
import intro from '../../../../../../backend/src/curriculum/spoken-v2/toys-intro.json'
import { ClassTwoLesson, StaffLesson } from '../ClassTwoLesson'
import { ToyScene } from './ToyScene'
import styles from './toys.module.css'

const lesson = {
  title:'Toys and Play', level:3 as const, cards, theme:styles.playroom,
  duration:intro.durationSeconds,
  movie:intro.accepted && intro.durationSeconds ? intro.source : null,
  scene: (card:typeof cards[number]) => <ToyScene scene={card.scene} label={card.word}/>,
}

export function ToysPreview() {
  return <StaffLesson lesson={lesson}/>
}

export function ToysLesson(props:{student?:boolean;cursor?:number;replay?:boolean}) {
  return <ClassTwoLesson lesson={lesson} {...props}/>
}
