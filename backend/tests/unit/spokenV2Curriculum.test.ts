import { spokenCatalog, spokenCatalogSchema, findSpokenLevel, sessionBlueprint } from '../../src/curriculum/spoken-v2/contract'
describe('spoken V2 isolated content contract',()=>{
  it('contains 64 uniquely themed levels and 640 vocabulary targets',()=>{
    expect(spokenCatalog.levels).toHaveLength(64)
    expect(spokenCatalog.levels.flatMap(l=>l.vocabulary)).toHaveLength(640)
    for(let grade=1;grade<=8;grade++) expect(spokenCatalog.levels.filter(l=>l.grade===grade)).toHaveLength(8)
    expect(new Set(spokenCatalog.levels.map(l=>l.theme.scene)).size).toBe(64)
    expect(findSpokenLevel('g01-l01')).toBeUndefined()
    expect(findSpokenLevel('spoken-v2-g01-l01')?.title).toBe('Hello and Me')
  })
  it('has a 16-session reference plan and 12-session older-grade blueprint',()=>{
    expect(sessionBlueprint('spoken-v2-g01-l01')).toHaveLength(16)
    expect(sessionBlueprint('spoken-v2-g08-l08')).toHaveLength(12)
    expect(spokenCatalog.referenceSessions[15].module).toBe('assessment')
    expect(spokenCatalog.referenceSessions[15].independent).toBe(true)
  })
  it('rejects duplicated identities and unplanned publication',()=>{
    const copy=JSON.parse(JSON.stringify(spokenCatalog))
    copy.levels[1].id=copy.levels[0].id
    expect(spokenCatalogSchema.safeParse(copy).success).toBe(false)
    copy.levels[1].contentStatus='published'
    expect(spokenCatalogSchema.safeParse(copy).success).toBe(false)
  })
})
