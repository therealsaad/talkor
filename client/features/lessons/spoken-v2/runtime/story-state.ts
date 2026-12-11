/** Shared, pure story navigation. Preview is not student mastery or progress. */
export type StoryStep = { id:string; module:string; independent:boolean; recall:boolean; model:string|null; words:readonly string[] }
export type StoryState = { index:number; selected:string|null; support:boolean; finished:boolean }
export type StoryEvent = {type:'SELECT';word:string}|{type:'SUPPORT'}|{type:'NEXT'}|{type:'BACK'}|{type:'RESET'}|{type:'JUMP';index:number}
export const initialStoryState:StoryState={index:0,selected:null,support:false,finished:false}
export function storyTransition(state:StoryState,event:StoryEvent,steps:readonly StoryStep[]):StoryState{
 if(!steps.length||!steps[state.index])return initialStoryState
 if(event.type==='RESET')return initialStoryState
 if(event.type==='JUMP')return Number.isInteger(event.index)&&event.index>=0&&event.index<steps.length?{index:event.index,selected:null,support:false,finished:false}:state
 if(event.type==='BACK')return {index:state.finished?state.index:Math.max(0,state.index-1),selected:null,support:false,finished:false}
 if(state.finished)return state
 const step=steps[state.index]
 if(event.type==='SELECT')return step.words.includes(event.word)?{...state,selected:event.word}:state
 if(event.type==='SUPPORT')return step.recall||step.independent||!step.model?state:{...state,support:!state.support}
 if(event.type==='NEXT')return state.index===steps.length-1?{...state,finished:true,selected:null,support:false}:{index:state.index+1,selected:null,support:false,finished:false}
 return state
}
export function canShowModel(step:StoryStep){return !step.independent&&!step.recall&&!!step.model}
