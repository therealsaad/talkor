/** Checked build-time projection: canonical data remains in backend. No DB writes. */
const fs=require('node:fs')
const path=require('node:path')
const root=path.resolve(__dirname,'..')
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'))
const project=(catalog,overlay)=>{
  const ids=new Set(),scenes=new Set();
  if(catalog.version!=="spoken-v2"||overlay.version!==catalog.version||catalog.levels.length!==64||catalog.profiles.length!==8||overlay.units.length!==64)throw Error("Invalid spoken V2 scope");
  const grades=Array.from({length:8},(_,i)=>{const grade=i+1;const profile=catalog.profiles.find(p=>p.grade===grade);if(!profile)throw Error("Missing grade "+grade);const levels=Array.from({length:8},(_,j)=>{const level=j+1,id=`spoken-v2-g0${grade}-l0${level}`;const l=catalog.levels.find(x=>x.id===id),t=overlay.units.find(x=>x.id===id);if(!l||!t||l.grade!==grade||l.level!==level||l.title!==t.englishTitle||ids.has(id)||scenes.has(l.theme.scene)||l.vocabulary.length!==10||t.vocabulary.length!==10||!t.title.mr||!t.title.hi||t.vocabulary.some((w,k)=>w.en!==l.vocabulary[k]||!w.mr||!w.hi))throw Error("Missing, duplicate or mismatched level: "+id);ids.add(id);scenes.add(l.theme.scene);return {id,grade,level,term:l.term,title:{en:l.title,mr:t.title.mr,hi:t.title.hi},theme:l.theme,contentStatus:l.contentStatus,sessionCount:4*profile.sessionsPerWeek,vocabularyCount:l.vocabulary.length,studentPlayable:false};});return {grade,profile,levels};});
  return {version:catalog.version,localizationRevision:overlay.revision,developmentScope:{grades:8,levelsPerGrade:8,levels:64,legacyWorkspaces:110,legacyOutsideScope:46},grades};
}
module.exports={project}
if(require.main===module){
 const args=process.argv.slice(2)
 if(args.length>1||(args.length===1&&args[0]!=='--write'&&args[0]!=='--check')) throw Error('Use --check or --write')
 const target=path.join(root,'client/features/lessons/spoken-v2/manifest.generated.json')
 const content=JSON.stringify(project(read('backend/src/curriculum/spoken-v2/catalog.json'),read('backend/src/curriculum/spoken-v2/localization.json')),null,2)+'\n'
 if(args[0]==='--write'){fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,content)}
 else if(!fs.existsSync(target)||fs.readFileSync(target,'utf8').replace(/\r\n/g,'\n')!==content)throw Error('Spoken V2 manifest stale: run node tools/sync-spoken-v2-manifest.cjs --write')
 console.log('Spoken V2: 64 scoped plans, 64 scenes, 640 multilingual vocabulary entries; no student publication')
}
