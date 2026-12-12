import { notFound } from 'next/navigation'
import { HelloAndMePreview } from '@/features/lessons/spoken-v2/worlds/HelloAndMePreview'
import { ColoursPreview } from '@/features/lessons/spoken-v2/worlds/ColoursPreview'
export default async function SpokenStoryPage({params}:{params:Promise<{id:string}>}){
 const {id}=await params
 if(id==='spoken-v2-g01-l02')return <ColoursPreview/>
 if(id!=='spoken-v2-g01-l01')notFound()
 return <HelloAndMePreview/>
}
