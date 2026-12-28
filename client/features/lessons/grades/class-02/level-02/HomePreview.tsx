'use client'

import cards from '../../../../../../backend/src/curriculum/spoken-v2/my-home.json'
import { ClassTwoLesson, StaffLesson } from '../ClassTwoLesson'
import { HomeScene } from './HomeScene'

export const homeMovie = '/lessons/spoken-v2/class-02/level-02/my-home-introduction.mp4'
const home = {
  title:'My Home', level:2 as const, movie:homeMovie, duration:80, cards,
  scene: (card:typeof cards[number], index:number, last:boolean) =>
    <HomeScene scene={card.scene} plural={index===10} independent={last}/>,
}

export function HomePreview() {
  return <StaffLesson lesson={home}/>
}

export function HomeLesson(props:{student?:boolean;cursor?:number;replay?:boolean}) {
  return <ClassTwoLesson lesson={home} {...props}/>
}
