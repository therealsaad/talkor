import { buildColoursNarrationReview } from '../../src/services/colours-narration-review'
import { coloursMicroturnNarrationDraft,coloursDraft } from '../../src/curriculum/spoken-v2/colours-authoring'

const hash='a'.repeat(64)
const rows=coloursMicroturnNarrationDraft().map(x=>({id:x.id,text:x.text,output:x.output,sha256:hash}))
it('creates one offline, unreviewed audio control for every exact manifest line',()=>{
 const html=buildColoursNarrationReview(coloursDraft.revision,hash,rows)
 expect(rows).toHaveLength(133)
 expect(html.match(/<audio controls/g)).toHaveLength(133)
 expect(html.match(/Not reviewed/g)).toHaveLength(133)
 expect(html).toContain(rows[0].output)
 expect(html).toContain(hash)
 expect(html).toContain('allPassed:reviews.every')
})
it('rejects incomplete or unsafe file manifests and escapes text',()=>{
 expect(()=>buildColoursNarrationReview(coloursDraft.revision,hash,rows.slice(1))).toThrow()
 expect(()=>buildColoursNarrationReview(coloursDraft.revision,hash,[{...rows[0],output:'../outside.wav'},...rows.slice(1)])).toThrow()
 expect(buildColoursNarrationReview(coloursDraft.revision,hash,[{...rows[0],text:'<img onerror=alert(1)>'},...rows.slice(1)])).not.toContain('<img onerror')
})
