import assert from 'node:assert/strict'
import { test } from 'node:test'
import ts from 'typescript'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const source=readFileSync(new URL('../../features/lessons/spoken-v2/runtime/story-state.ts',import.meta.url),'utf8')
const exports={}
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports})
const {initialStoryState,storyTransition,canShowModel}=exports
const steps=[{id:'1',module:'listen_repeat',independent:false,recall:false,model:'Hello',words:['hello']},{id:'2',module:'assessment',independent:true,recall:true,model:null,words:['hello']}]
test('preview navigation clears support, rejects unrelated words and never exposes independent models',()=>{
 let s=storyTransition(initialStoryState,{type:'SELECT',word:'wrong'},steps)
 assert.equal(s.selected,null)
 s=storyTransition(s,{type:'SUPPORT'},steps)
 assert.equal(s.support,true)
 s=storyTransition(s,{type:'NEXT'},steps)
 assert.equal(s.index,1);assert.equal(s.support,false)
 assert.equal(canShowModel(steps[1]),false)
 assert.equal(storyTransition(s,{type:'SUPPORT'},steps).support,false)
 s=storyTransition(s,{type:'NEXT'},steps)
 assert.equal(s.finished,true)
 assert.equal(storyTransition(s,{type:'NEXT'},steps).index,1)
 assert.equal(storyTransition(s,{type:'RESET'},steps).index,0)
 assert.equal(storyTransition(s,{type:'BACK'},steps).finished,false)
})

test('staff scene jumps reject invalid indices and clear previous activity state',()=>{
 const prior={index:0,selected:'hello',support:true,finished:false}
 const next=storyTransition(prior,{type:'JUMP',index:1},steps)
 assert.equal(next.index,1);assert.equal(next.support,false);assert.equal(next.selected,null);assert.equal(next.finished,false)
 assert.equal(storyTransition(prior,{type:'JUMP',index:2},steps),prior)
 assert.equal(storyTransition(prior,{type:'JUMP',index:0.5},steps),prior)
 assert.equal(storyTransition({...next,finished:true},{type:'JUMP',index:0},steps).finished,false)
})
