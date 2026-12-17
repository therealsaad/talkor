import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8')
test('Colours has original registered artwork and a locked staff preview',async()=>{
 const root='features/lessons/grades/class-01/level-02/'
 const [p,svg,lab,config,plan]=await Promise.all([read(root+'ColoursPreview.tsx'),read('public/lessons/class-01/level-02/rainbow-workshop.svg'),read(root+'RainbowPaintLab.tsx'),read(root+'config.ts'),read(root+'colours-draft.json')])
 assert.match(p,/rainbow-workshop\.svg/)
 assert.match(p,/visualPreview/)
 assert.match(p,/SCHOOL_ADMIN/)
 assert.match(svg,/viewBox="0 0 1600 900"/)
 assert.match(lab,/aria-pressed/)
 assert.match(lab,/aria-live/)
 assert.match(config,/"studentPlayable": false/)
 assert.equal(JSON.parse(plan).sessions.length,16)
})
