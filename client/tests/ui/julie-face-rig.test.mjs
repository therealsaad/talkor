import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import vm from 'node:vm'
import ts from 'typescript'

const source = await readFile(new URL('../../lib/julie-face-rig.ts', import.meta.url), 'utf8')
const exports = {}
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
  { exports, Uint8ClampedArray })
const { mouthPose, deformMouthPatch, sourceMouthPixel, MOUTH_PATCH } = exports
const { width, height } = MOUTH_PATCH

test('rig is calibrated to the exact original approved image', async () => {
  const bytes = await readFile(new URL('../../public/miss-julie/speaking.webp', import.meta.url))
  const sha = createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')
  assert.equal(sha, '3346522d0daacaa975dbe56d0273ab1dc2f2d560',
    'Changed artwork requires manual mouth-region recalibration and review')
})
test('all 22 visemes have bounded poses; invalid or absent IDs do not invent mouth shapes', () => {
  for (let id=0;id<22;id++) {
    const pose=mouthPose(id)
    assert.ok(pose[0]>=.5&&pose[0]<=1.2)
    assert.ok(pose[1]>=.05&&pose[1]<=1.4)
  }
  for(const value of [null,undefined,-1,22,1.5,'1',NaN]) assert.equal(mouthPose(value),null)
  assert.ok(mouthPose(0)[1]<.15&&mouthPose(21)[1]<.15)
  assert.ok(mouthPose(2)[1]>mouthPose(6)[1])
  assert.ok(mouthPose(7)[0]<mouthPose(6)[0])
})
test('deformation is bounded, keeps patch edges exact, and never mutates original pixels', () => {
  const original=Uint8ClampedArray.from({length:width*height*4},(_,i)=>(i*23)%256)
  const immutable=original.slice()
  for(let id=0;id<22;id++){
    const pose=mouthPose(id)
    const patch=deformMouthPatch(original,pose)
    assert.equal(patch.length,original.length)
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const [sx,sy]=sourceMouthPixel(x,y,pose)
      assert.ok(Number.isFinite(sx)&&Number.isFinite(sy))
      if(x===0||y===0||x===width-1||y===height-1){
        const i=(y*width+x)*4
        assert.deepEqual(patch.slice(i,i+4),original.slice(i,i+4))
      }
    }
  }
  assert.deepEqual(original,immutable)
  assert.notDeepEqual(deformMouthPatch(original,mouthPose(21)),deformMouthPatch(original,mouthPose(2)))
  assert.throws(()=>deformMouthPatch(original,[0,1]))
})
test('rig uses current provider timing and original asset; it is opt-in and leaves lesson progression alone',async()=>{
  const character=await readFile(new URL('../../components/student/lesson/miss-julie-character.tsx',import.meta.url),'utf8')
  const rig=await readFile(new URL('../../components/student/lesson/julie-face-rig.tsx',import.meta.url),'utf8')
  const world=await readFile(new URL('../../features/lessons/grades/class-02/level-01/Class2StudentWorld.tsx',import.meta.url),'utf8')
  const playback=await readFile(new URL('../../services/progressive-support-audio.ts',import.meta.url),'utf8')
  assert.match(character,/enableFaceRig = false/)
  assert.match(character,/enableFaceRig && !reducedMotion && isSpeaking && pose === JULIE_SPEAKING_ASSET/)
  assert.match(character,/animationSrc && !showRig/)
  assert.match(world,/NEXT_PUBLIC_TALKORA_JULIE_FACE_RIG_ENABLED === 'true'/)
  assert.match(rig,/currentTeacherViseme\(\)/)
  assert.match(rig,/putImageData/)
  assert.match(playback,/input\.audio\.currentTime \* 1000/)
  assert.match(playback,/if \(input\.isCurrent\(\)\) publish\(null, 'end'\)/)
  assert.doesNotMatch(rig,/submitAttempt|acknowledge|onAdvance|getUserMedia|speechSynthesis/)
})
