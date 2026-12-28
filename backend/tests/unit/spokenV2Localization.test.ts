import { spokenCatalog } from '../../src/curriculum/spoken-v2/contract'
import { spokenLocalization, spokenLocalizationSchema, localizedSpokenUnit, localizedReferenceSessions, spokenSpeechLocale } from '../../src/curriculum/spoken-v2/localization'
describe('Spoken V2 multilingual overlay',()=>{
  it('covers every canonical unit and vocabulary target in three languages',()=>{
    expect(spokenLocalization.units.flatMap(u=>u.vocabulary)).toHaveLength(640)
    for(const unit of spokenCatalog.levels){
      for(const locale of ['en','mr','hi'] as const){
        const localized=localizedSpokenUnit(unit.id,locale)!
        expect(localized.id).toBe(unit.id)
        expect(localized.vocabulary).toEqual(unit.vocabulary)
        expect(localized.vocabularyDisplay.map(w=>w.target)).toEqual(unit.vocabulary)
        expect(localized.theme).toEqual(unit.theme)
      }
    }
  })
  it('keeps English prompts and session IDs when changing support language',()=>{
    const en=localizedReferenceSessions('en')
    const mr=localizedReferenceSessions('mr')
    const hi=localizedReferenceSessions('hi')
    expect(mr.map(s=>s.id)).toEqual(en.map(s=>s.id))
    expect(hi.map(s=>s.englishPrompt)).toEqual(en.map(s=>s.prompt))
    expect(mr[0].instruction).not.toBe(hi[0].instruction)
    expect(spokenSpeechLocale.mr).toBe('mr-IN')
  })
  it('rejects missing or mismatched translations',()=>{
    const copy=JSON.parse(JSON.stringify(spokenLocalization))
    copy.units[0].vocabulary[0].en='wrong'
    expect(spokenLocalizationSchema.safeParse(copy).success).toBe(false)
    copy.units[0].vocabulary[0].en='hello'
    copy.units[0].vocabulary[0].mr=''
    expect(spokenLocalizationSchema.safeParse(copy).success).toBe(false)
  })
})
