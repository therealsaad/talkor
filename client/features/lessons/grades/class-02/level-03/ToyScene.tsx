import s from './toys.module.css'

type Point = [number,number]

function Arm({end, left=false}:{end:Point;left?:boolean}) {
  const x=left?-29:29
  return <g fill="none" strokeLinecap="round">
    <path d={'M'+x+' 2 Q'+(x*1.45)+' '+(end[1]+10)+' '+end.join(' ')} stroke="#b95f3b" strokeWidth="16"/>
    <circle cx={end[0]} cy={end[1]} r="10" fill="#e68b59"/>
  </g>
}

function Child({hand=[77,32],other=[-46,52],seated=false,friend=false}:{
  hand?:Point; other?:Point; seated?:boolean; friend?:boolean
}) {
  return <g>
    <g strokeLinecap="round">
      {[-1,1].map(sign=>{
        const footX=seated?sign*24+30:sign*28
        const footY=seated?120:144
        return <g key={sign}>
          <path d={'M'+(sign*16)+' 69 L'+(seated?footX:sign*22)+' 99 L'+footX+' '+footY}
            stroke="#bd6746" strokeWidth="20" fill="none"/>
          <path d={'M'+footX+' '+(footY-7)+'v9'} stroke="#fff6e2" strokeWidth="21"/>
          <path d={'M'+footX+' '+footY+'l10 3'} stroke="#213b64" strokeWidth="20"/>
          <path d={'M'+(footX-8)+' '+(footY+8)+'h26'} stroke="#fff9df" strokeWidth="5"/>
        </g>
      })}
    </g>
    <path fill="#28528a" d="M-33 48h66l6 39-32 4-7-17-5 17-33-4z"/>
    <Arm end={other} left/>
    <Arm end={hand}/>
    <path d="M-15-15Q-39-12-46 10l17 10-6 38Q0 67 35 58l-5-41 16-6Q40-13 16-15Z" fill={friend?'#1eafa6':'#ff754b'}/>
    <path d="M-14-10Q0 12 14-10" fill="#c96943" stroke="#fff9d9" strokeWidth="5"/>
    <path d="M0 9l6 11 13 2-10 9 2 13-11-6-12 6 2-13-9-9 13-2z" fill="#fff5bd"/>
    <g className={s.nod}>
      {!friend&&<><circle cx="-48" cy="-100" r="28" fill="#3c2643"/><path d="M-64-86l31-22" stroke="#ffb726" strokeWidth="9"/></>}
      <path d="M-47-38C-81-112-17-145 31-120Q72-99 53-40Z" fill="#3c2643"/>
      {friend&&<path d="M-40-92q-26-46 3-32 7-25 25-9 23-23 30 9l-16 31Z" fill="#3c2643"/>}
      <circle cx="-46" cy="-50" r="13" fill="#d57b4f"/>
      <path d="M-43-77Q-10-74 24-104Q51-87 51-54C51 8-43 2-43-50Z" fill="#f39964"/>
      <path d="M-42-76Q3-66 27-106Q-7-85-42-76Z" fill="#3c2643"/>
      <path d="M-37-103Q-19-118 7-116" fill="none" stroke="#714360" strokeWidth="6" strokeLinecap="round"/>
      {[-14,27].map(x=><g key={x} transform={'translate('+x+' -56)'}>
        <path d="M-8-14q7-5 14 0" stroke="#663347" strokeWidth="3" strokeLinecap="round" fill="none"/>
        <ellipse rx="9" ry="12" fill="#fff"/>
        <ellipse cx="2" rx="7" ry="10" fill="#33233c"/>
        <circle cx="4" cy="-4" r="3" fill="white"/>
        <ellipse cy="14" rx="10" ry="4" fill="#ef785b"/>
      </g>)}
      <path d="M-3-35h22Q8-16-3-35Z" fill="#8d3542"/>
      <path d="M0-34h16" stroke="white" strokeWidth="3" strokeLinecap="round"/>
    </g>
  </g>
}

function Ball({x,y,r=46}:{x:number;y:number;r?:number}) {
  return <g transform={'translate('+x+' '+y+') scale('+(r/46)+')'}>
    <circle r="46" fill="#ff614e"/>
    <path d="M-45-9Q-8-48 28-36Q-14-18-17 43Q-49 29-45-9" fill="#fff5c2"/>
    <path d="M28-36Q60-9 32 33Q14 2-17 43Q-9 1 28-36" fill="#087eab"/>
    <path d="M-34-23q9-10 20-12" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".8"/>
  </g>
}

function Toys({scene}:{scene:string}) {
  switch(scene){
    case 'ball': return <g transform="translate(168 183)">
      <Child hand={[99,44]} other={[32,57]}/>
      <g className={s.lift}><Ball x={69} y={24}/><path d="M32 50l11 8m54-9 7-10" stroke="#ef9561" strokeWidth="15" strokeLinecap="round"/></g>
    </g>
    case 'doll': return <g transform="translate(175 184)">
      <Child hand={[101,49]} other={[29,45]}/>
      <g className={s.rock}>
        <path d="M52 56v27m22-27v27M39 14l-10 21m56-21 14 20" stroke="#87482f" strokeWidth="12" strokeLinecap="round"/>
        <path d="M42 4h38l17 60H27Z" fill="#a468c6" stroke="#fff1f4" strokeWidth="4"/>
        <circle cx="61" cy="-19" r="33" fill="#542b45"/>
        <circle cx="61" cy="-14" r="27" fill="#ffbb84"/>
        <circle cx="51" cy="-14" r="3"/><circle cx="71" cy="-14" r="3"/>
        <path d="M54-3q7 7 14 0" stroke="#913952" strokeWidth="3" fill="none"/>
        <path d="M61-41l-20-9v20l40-20v20z" fill="#fa496f"/>
        <circle cx="62" cy="25" r="7" fill="white"/>
      </g>
    </g>
    case 'kite': return <>
      <g transform="translate(112 188)"><Child hand={[82,-28]}/></g>
      <path d="M194 160Q302 170 361 87" stroke="#416481" strokeWidth="3" fill="none"/>
      <g className={s.fly}>
        <path d="M357 20l76 58-76 92-75-92Z" fill="#ff694e"/>
        <path d="M357 20v58h-75zm0 58h76l-76 92Z" fill="#ffce40"/>
        <path d="M357 20v150m-75-92h151" stroke="#fff4d0" strokeWidth="4"/>
        <path d="M357 170c0 57 74 15 52 85" stroke="#227394" strokeWidth="3" fill="none"/>
        <path d="M345 188l37-9-9 22zm45 23 38-17-8 26z" fill="#eb4c64"/>
      </g>
    </>
    case 'car': return <>
      <g transform="translate(140 180) rotate(13)"><Child hand={[114,69]} seated/></g>
      <g className={s.roll}>
        <path d="M231 290l27-39h67l37 39 38 7v34H202v-33Z" fill="#ef5342"/>
        <path d="M267 261h22v28h-41zm32 0h21l25 28h-46z" fill="#d5f5ff"/>
        {[242,361].map(x=><g key={x}><circle cx={x} cy="328" r="23" fill="#213452"/><circle cx={x} cy="328" r="11" fill="#fff4c8"/></g>)}
        <path d="M382 304h15" stroke="#fff1a1" strokeWidth="9"/>
      </g>
    </>
    case 'top': return <>
      <g transform="translate(125 182)"><Child hand={[98,0]}/></g>
      <ellipse cx="343" cy="338" rx="61" ry="9" fill="#386070" opacity=".2"/>
      <g className={s.wobble}>
        <path d="M343 162v63" stroke="#754533" strokeWidth="22" strokeLinecap="round"/>
        <path d="M254 228Q343 144 432 228Q417 289 343 338Q268 288 254 228" fill="#ff9344"/>
        <path d="M254 228Q343 268 432 228l-16 33q-75 31-146 0Z" fill="#156ca1"/>
        <path d="M287 284q55 22 112 0l-20 20q-33 14-72 0Z" fill="#fff3b2"/>
        <ellipse className={s.twirl} cx="342" cy="223" rx="44" ry="11" fill="#fff2ae"/>
      </g>
    </>
    case 'bat': return <g transform="translate(171 180)">
      <Child hand={[96,40]}/>
      <g className={s.rock}>
        <path d="M95 38L166-112" stroke="#184369" strokeWidth="19" strokeLinecap="round"/>
        <path d="M109-29l-6-21 51-98q25 1 49 23L152-18l-24 4Z" fill="#f1ba62" stroke="#b4753b" strokeWidth="5"/>
        <path d="M129-53l26-54" stroke="#ffefb4" strokeWidth="12"/>
        <circle cx="96" cy="40" r="12" fill="#ed9463"/>
      </g>
      <circle cx="186" cy="140" r="21" fill="#de4557"/><path d="M173 125l25 29" stroke="#fff" strokeWidth="3" strokeDasharray="4 3"/>
    </g>
    case 'game': return <>
      <g transform="translate(102 191) scale(.85)"><Child hand={[81,10]}/></g>
      <g transform="translate(374 191) scale(-.85 .85)"><Child friend hand={[81,10]}/></g>
      <g className={s.toss}><Ball x={238} y={178} r={26}/></g>
    </>
    case 'swing': return <>
      <path d="M52 350L126 30H355L432 350" fill="none" stroke="#135f78" strokeWidth="19" strokeLinecap="round"/>
      <g className={s.swing}>
        <path d="M170 32v219m140-219v219" stroke="#9c6635" strokeWidth="6"/>
        <path d="M157 251h166" stroke="#d84f42" strokeWidth="19" strokeLinecap="round"/>
        <g transform="translate(240 183) scale(.84)"><Child hand={[83,-10]} other={[-83,-10]} seated/></g>
      </g>
    </>
    case 'slide': return <>
      <path d="M43 335L99 143H166L119 335M62 279h70m-51-67h70" stroke="#246182" strokeWidth="11" fill="none"/>
      <path d="M95 154H171Q210 154 344 294Q375 330 432 320" fill="none" stroke="#d95c38" strokeWidth="38" strokeLinecap="round"/>
      <path d="M95 143H171Q210 143 344 283Q375 319 432 309" fill="none" stroke="#ffbf3b" strokeWidth="16" strokeLinecap="round"/>
      <g className={s.slide}><g transform="translate(242 146) rotate(-15) scale(.77)"><Child seated hand={[76,-46]}/></g></g>
    </>
    case 'balloon': return <>
      <g transform="translate(149 185)"><Child hand={[97,16]}/></g>
      <g className={s.float}>
        <path d="M246 201Q306 216 337 153" fill="none" stroke="#984962" strokeWidth="3"/>
        <path d="M337 163C249 121 259 24 337 24S425 121 337 163l10 12h-20Z" fill="#f44d79"/>
        <path d="M301 80q0-22 22-30" stroke="white" strokeWidth="11" strokeLinecap="round" fill="none" opacity=".8"/>
      </g>
    </>
    default: return <>
      <g transform="translate(204 184)"><Child hand={[49,-38]}/></g>
      <g className={s.float}><path d="M312 35h99q30 0 30 30v24q0 30-30 30h-70l-40 26 9-26q-24-3-24-30V65q0-30 26-30" fill="white"/>
      {[328,363,398].map(x=><circle key={x} cx={x} cy="78" r="9" fill="#7861c7"/>)}</g>
    </>
  }
}

export function ToyScene({scene,label}:{scene:string;label:string}) {
  return <svg className={s.picture} viewBox="0 0 480 390" role="img" aria-label={label} data-toy={scene}>
    <rect width="480" height="390" fill="#b8ebf4"/>
    <circle cx="55" cy="48" r="31" fill="#ffe58a"/>
    <path d="M0 152Q114 89 224 181T480 108V360H0" fill="#92d7a1"/>
    <path d="M0 221Q89 145 230 216T480 158V390H0" fill="#51b89c"/>
    <path d="M0 284Q265 238 480 274V390H0" fill="#ffdf9e"/>
    <ellipse cx="240" cy="337" rx="204" ry="22" fill="#df9553" opacity=".3"/>
    <Toys scene={scene}/>
  </svg>
}
