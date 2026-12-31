/** Read-only BSON-aware migration inventory/comparison. Never copies or deletes documents. */
import { createHash } from 'node:crypto'
import { MongoClient, BSON, type Db } from 'mongodb'

const source = 'test', destination = 'talkor'
function clusterUri(uri: string) {
  let parsed: URL
  try { parsed = new URL(uri) } catch { throw Error('Invalid Atlas configuration') }
  if (parsed.protocol !== 'mongodb+srv:' || !parsed.hostname.endsWith('.mongodb.net') ||
      parsed.pathname !== '/test' || parsed.hostname.toLowerCase() !== process.env.TALKORA_MIGRATION_CLUSTER_HOST?.toLowerCase())
    throw Error('Explicit approved test source and cluster required')
  return uri
}
const encode = (value: unknown) => BSON.EJSON.stringify(value, { relaxed: false })
const digest = (value: unknown) => createHash('sha256').update(encode(value)).digest('hex')
async function snapshot(db: Db, hashDocuments = true) {
  const collections = (await db.listCollections({}, {nameOnly:false}).toArray()).sort((a,b) => a.name.localeCompare(b.name))
  const rows = []
  for (const item of collections) {
    if (item.name.startsWith('system.')) continue // System-managed namespaces need DBA review if present.
    const collection = db.collection(item.name)
    const metadata = digest({type:item.type,options:item.options ?? {}})
    if (item.type === 'view') {
      rows.push({name:item.name, type:item.type, metadata, count:null, documents:null, indexes:null})
      continue
    }
    const hash = createHash('sha256')
    let count = 0
    if (hashDocuments) {
      for await (const doc of collection.find({}).sort({_id:1}).batchSize(200)) {
        hash.update(encode(doc)).update('\n')
        count++
      }
    } else {
      // Preparation mode reads counts and metadata only; it is safe while writers are active.
      count = await collection.countDocuments({})
    }
    const indexes = (await collection.listIndexes().toArray()).sort((a,b) => String(a.name).localeCompare(String(b.name)))
      .map(index => { const definition: Record<string,unknown> = {...index}; delete definition.ns; return definition })
    rows.push({name:item.name,type:item.type,metadata,count,documents:hashDocuments?hash.digest('hex'):null,indexes:digest(indexes),indexCount:indexes.length})
  }
  return { rows, systemNamespaces:collections.filter(c=>c.name.startsWith('system.')).map(c=>c.name) }
}
async function main() {
  const [mode,...extra] = process.argv.slice(2)
  if (extra.length || !['inventory','compare'].includes(mode)) throw Error('Use inventory or compare')
  const uri=clusterUri(process.env.MONGODB_URI ?? '')
  const client=new MongoClient(uri,{promoteValues:false})
  try {
    await client.connect()
    const before=await snapshot(client.db(source),mode==='compare')
    if (!before.rows.length) throw Error('Source database is empty')
    const after=await snapshot(client.db(destination),mode==='compare')
    const base={source,destination,sourceCollections:before.rows.length,destinationCollections:after.rows.length,
      sourceDocuments:before.rows.reduce((sum,row)=>sum+(row.count??0),0),
      sourceSystemNamespaces:before.systemNamespaces,destinationSystemNamespaces:after.systemNamespaces}
    if (mode==='inventory') {
      console.log(JSON.stringify({...base,mode,sourceInventory:before.rows.map(({name,type,count,indexCount})=>({name,type,count,indexCount})),
        sourceIndexes:before.rows.reduce((sum,row)=>sum+(row.indexCount??0),0),
        destinationEmpty:after.rows.length===0 && after.systemNamespaces.length===0,
        note:'Metadata/counts only. Active writers can cause drift; this is not a backup or cutover certificate.'},null,2))
      return
    }
    const sourceAgain=await snapshot(client.db(source))
    const destinationAgain=await snapshot(client.db(destination))
    const unchanged=encode(before)===encode(sourceAgain)
    const destinationUnchanged=encode(after)===encode(destinationAgain)
    const same=encode(before)===encode(after)
    const unsupported=before.systemNamespaces.length>0 || after.systemNamespaces.length>0 ||
      before.rows.some(row=>row.type!=='collection' && row.type!=='view')
    console.log(JSON.stringify({...base,mode,unchanged,destinationUnchanged,same,unsupported,
      matching:before.rows.filter(row=>encode(row)===encode(after.rows.find(other=>other.name===row.name)??null)).length,
      differences:before.rows.filter(row=>encode(row)!==encode(after.rows.find(other=>other.name===row.name)??null)).map(row=>row.name),
      extra:after.rows.filter(row=>!before.rows.some(other=>other.name===row.name)).map(row=>row.name)},null,2))
    if (!unchanged || !destinationUnchanged || !same || unsupported) throw Error('Verification failed or a DBA review is required')
  } finally { await client.close() }
}
main().catch(()=>{ console.error('Migration verification blocked. Check explicit source, database access, schema and write freeze.'); process.exitCode=1 })
