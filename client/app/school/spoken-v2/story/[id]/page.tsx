import { ToysPreview } from '@/features/lessons/grades/class-02/level-03/ToysPreview'
import { HomePreview } from '@/features/lessons/grades/class-02/level-02/HomePreview'
import { GreetingsPreview } from '@/features/lessons/grades/class-02/level-01/GreetingsPreview'
import { Class2StaffPreviewGuard } from '@/features/lessons/grades/class-02/Class2StaffPreviewGuard'
import { notFound } from 'next/navigation'
import { HelloAndMePreview } from '@/features/lessons/grades/class-01/level-01/HelloAndMePreview'
import { ColoursPreview } from '@/features/lessons/grades/class-01/level-02/ColoursPreview'
export default async function SpokenStoryPage({params}:{params:Promise<{id:string}>}){
 const {id}=await params
 if(id==='spoken-v2-g02-l03')return <Class2StaffPreviewGuard><ToysPreview/></Class2StaffPreviewGuard>
 if(id==='spoken-v2-g02-l02')return <Class2StaffPreviewGuard><HomePreview/></Class2StaffPreviewGuard>
 if(id==='spoken-v2-g02-l01')return <Class2StaffPreviewGuard><GreetingsPreview/></Class2StaffPreviewGuard>
 if(id==='spoken-v2-g01-l02')return <ColoursPreview/>
 if(id!=='spoken-v2-g01-l01')notFound()
 return <HelloAndMePreview/>
}
