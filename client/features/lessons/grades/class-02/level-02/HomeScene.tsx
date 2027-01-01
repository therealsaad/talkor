import s from './home.module.css'

function Child({ high }: {high:boolean}) {
  return <g transform="translate(12 65)">
    <ellipse cx="85" cy="272" rx="63" ry="10" fill="#803d29" opacity=".17"/>
    <g stroke="#ac5230" strokeWidth="24" strokeLinecap="round">
      <path d="M66 207l-5 48M103 207l6 48"/>
    </g>
    {[44,92].map(x=><g key={x} transform={'translate('+x+' 0)'}>
      <path fill="#fffbea" d="M5 235h24v21H5z"/>
      <path fill="#075a76" d="M3 249q14 6 27 0l12 9q8 12-4 13H4q-7-8-1-22"/>
      <path d="M2 266h39" stroke="white" strokeWidth="5"/>
    </g>)}
    <path d="M52 148Q23 166 33 207" stroke="#c87343" strokeLinecap="round" strokeWidth="20" fill="none"/>
    <path d="M53 180h62l9 42-37 5-5-17-4 17-38-4z" fill="#12698b"/>
    <g className={s.point} transform={high?'rotate(-29)':undefined}>
      <path d="M110 152q27 9 58-10" stroke="#cf7845" strokeWidth="21" fill="none" strokeLinecap="round"/>
      <path d="M162 138l24-8q8-1 5 6l-14 7q3 15-15 9z" fill="#d98551"/>
    </g>
    <path fill="url(#shirt)" d="M66 124Q41 128 27 158l24 13-8 25q39 14 78 0l-6-31 19 1 4-27-39-14z"/>
    <path d="M65 126q13 28 33 0" fill="#b55732" stroke="#fff5cd" strokeWidth="6"/>
    <path fill="#fffbed" d="M84 152l6 10 12 2-9 8 2 12-11-6-11 6 2-12-9-8 12-2z"/>
    <circle cx="28" cy="47" r="27" fill="#39253c"/>
    <path d="M12 26q19-14 37 10" fill="none" stroke="#ff805e" strokeWidth="8"/>
    <path d="M40 109Q-1 56 42 18 84-16 128 23 155 54 126 99z" fill="#382337"/>
    <path d="M40 56Q92 52 106 33q32 30 24 67-7 32-48 30-33-2-41-29-24 0-19-23 5-12 17-5z" fill="url(#skin)"/>
    <path d="M38 67Q78 69 108 34Q82 60 38 55z" fill="#ac5036" opacity=".3"/>
    <path d="M31 57Q81 52 98 21q-20 49-66 46z" fill="#392339"/>
    <path d="M49 33Q71 11 95 17" stroke="#67405b" strokeWidth="6" fill="none" strokeLinecap="round"/>
    <circle cx="34" cy="98" r="5" fill="#ffe07c"/>
    {[69,112].map(x=><g key={x} transform={'translate('+x+' 82)'}>
      <path d="M-9-13q8-7 16-2" stroke="#51303a" strokeWidth="4" strokeLinecap="round" fill="none"/>
      <ellipse rx="10" ry="12" fill="white"/>
      <ellipse cx="3" rx="7" ry="10" fill="#342239"/>
      <circle cx="5" cy="-4" r="3" fill="white"/>
      <ellipse cy="17" rx="11" ry="5" fill="#e66656" opacity=".55"/>
    </g>)}
    <path d="M78 104q13 5 27-1-10 23-27 1" fill="#912f3e"/>
    <path d="M81 105q10 3 21-1" fill="none" stroke="white" strokeWidth="3"/>
  </g>
}

function WindowPane({ x=223, y=56, width=176, height=165 }) {
  return <g>
    <rect x={x} y={y} width={width} height={height} rx="10" fill="#9c5e43"/>
    <rect x={x+6} y={y+6} width={width-12} height={height-12} rx="6" fill="url(#sky)" stroke="white" strokeWidth="7"/>
    <circle cx={x+width*.72} cy={y+height*.26} r={width*.1} fill="#ffdc63"/>
    <path d={`M${x+10} ${y+height-10}q${width*.18} -${height*.55} ${width*.38} -${height*.19} Q${x+width*.68} ${y+height*.38} ${x+width-10} ${y+height-10}Z`} fill="#70ba77"/>
    <path d={`M${x+width/2} ${y+7}v${height-14}M${x+8} ${y+height/2}h${width-16}`} stroke="#fffdf1" strokeWidth="7"/>
    <rect x={x-6} y={y+height} width={width+12} height="10" rx="5" fill="#af663d"/>
  </g>
}

function Plant({x,y}:{x:number;y:number}) {
  return <g transform={`translate(${x} ${y})`}>
    <path d="M0 0q-42-8-36-45Q-9-42 0 0M0 0q-20-43 4-64Q24-40 0 0" fill="#399575"/>
    <path d="M0 0q5-53 39-45Q31-12 0 0" fill="#75bd59"/>
    <path d="M-24-5H24L17 30H-17Z" fill="#ed714b"/><rect x="-28" y="-7" width="56" height="11" rx="4" fill="#ff9b5d"/>
  </g>
}

function Furniture({ scene, plural }: {scene:string;plural:boolean}) {
  switch(scene){
    case 'house': return <>
      <path d="M177 140L296 54l118 86v147H177z" fill="#ffdf96"/>
      <path d="M348 97V56h32v63" fill="#b85133"/>
      <path d="M161 151L296 46l133 105" fill="none" stroke="#b74339" strokeWidth="30" strokeLinejoin="round"/>
      <path d="M155 142L296 34l140 108" fill="none" stroke="#ff7454" strokeWidth="12" strokeLinejoin="round"/>
      <circle cx="296" cy="117" r="26" fill="#53b9c4" stroke="#fff8dd" strokeWidth="8"/>
      <WindowPane x={197} y={169} width={76} height={76}/>
      <path d="M303 287V169h72v118" fill="#117b84" stroke="#fff5da" strokeWidth="8"/>
      <circle cx="360" cy="228" r="6" fill="#ffd572"/>
      <path d="M300 290h82l46 80H245z" fill="#ffdeb0"/>
      <Plant x={203} y={274}/>
    </>
    case 'bed': return <>
      <WindowPane x={244} y={30} width={117} height={87}/>
      <path d="M171 297V164q0-19 18-19h62v119h146v-53h21v86" fill="#ad5831"/>
      <rect x="190" y="196" width="216" height="62" rx="15" fill="#fff9e5"/>
      <rect x="189" y="177" width="85" height="36" rx="16" transform="rotate(-13 189 177)" fill="white" stroke="#ffd49b" strokeWidth="4"/>
      <path d="M254 182h140q14 0 14 24v57H237v-55q0-26 17-26" fill="#3985ba"/>
      <path d="M264 182q-20 0-19 27v54" stroke="#7de0db" strokeWidth="19" fill="none"/>
      {[280,327,374].map(x=><path key={x} d={`M${x} 210l5 9 10 3-8 6 1 10-8-5-9 5 2-10-8-6 10-3z`} fill="#ffe593"/>)}
    </>
    case 'table': return <>
      <WindowPane x={226} y={30} width={125} height={97}/>
      <path d="M217 200l-9 102m172-102 9 102M216 227h164" stroke="#9b5034" strokeWidth="19"/>
      <rect x="185" y="186" width="232" height="29" rx="9" fill="#ae5834"/>
      <rect x="182" y="178" width="236" height="19" rx="8" fill="#efa34e"/>
      <rect x="235" y="159" width="88" height="18" rx="4" fill="#fff4d7" stroke="#098e8a" strokeWidth="5"/>
      <Plant x={365} y={148}/>
    </>
    case 'door': return <>
      <rect x="208" y="28" width="179" height="270" rx="8" fill="#955338"/>
      <rect x="220" y="39" width="155" height="258" fill="#1a9795"/>
      {[58,181].map(y=><rect key={y} x="238" y={y} width="118" height="91" rx="8" fill="#2bb4a5" stroke="#087477" strokeWidth="6"/>)}
      <circle cx="348" cy="165" r="12" fill="#ffcd52" stroke="#a75b2c" strokeWidth="4"/>
      <path fill="#f87e59" d="M214 299h163l29 33H190z"/>
    </>
    case 'window': return plural ? <><WindowPane x={190} width={99}/><WindowPane x={311} width={99}/></> : <><WindowPane/><Plant x={380} y={273}/></>
    case 'fan': return <>
      <path stroke="#15516b" strokeWidth="17" d="M299 182v108m-59 0h118" strokeLinecap="round"/>
      <circle cx="299" cy="148" r="100" fill="#f7fffa" stroke="#17648a" strokeWidth="10"/>
      <g className={s.spin}>{[0,120,240].map(d=><path key={d} transform={`rotate(${d} 299 148)`} d="M298 151q-66-85 2-87 49 0-2 87" fill="#22b0b1"/>)}</g>
      <circle cx="299" cy="148" r="21" fill="#ffc752" stroke="#17648a" strokeWidth="5"/>
    </>
    case 'light': return <>
      <circle cx="300" cy="150" r="128" fill="url(#glow)" className={s.glow}/>
      <path d="M300 0v94" stroke="#634641" strokeWidth="7"/>
      <circle cx="300" cy="166" r="37" fill="#fffbd0" stroke="#ffe37a" strokeWidth="8"/>
      <path d="M212 153q13-83 88-83t88 83z" fill="#ee7352"/>
      <path stroke="#fff1a2" strokeWidth="11" strokeLinecap="round" d="M204 219l40-29m56 35v44m60-79 36 29"/>
    </>
    case 'kitchen': return <>
      <WindowPane x={204} y={34} width={119} height={92}/>
      <rect x="166" y="197" width="274" height="100" fill="#2aa9a1"/>
      {[184,267,350].map(x=><g key={x}><rect x={x} y="210" width="70" height="76" rx="5" fill="#147f80"/><circle cx={x+35} cy="226" r="5" fill="#fdda81"/></g>)}
      <rect x="157" y="183" width="283" height="20" rx="6" fill="#9a5438"/>
      <path d="M212 146h88v22q0 15-15 15h-58q-15 0-15-15" fill="#ea5e43"/>
      <path d="M203 146h105m-57-9h10" stroke="#803d36" strokeWidth="8" strokeLinecap="round"/>
      <Plant x={367} y={152}/>
    </>
    case 'garden': return <>
      <path stroke="#fff8d6" strokeWidth="20" d="M156 216h290m-290 47h290"/>
      {[175,218,261,304,347,390,433].map(x=><path key={x} d={`M${x} 282v-98`} strokeWidth="22" stroke="#fff8d6" strokeLinecap="round"/>)}
      {[212,276,336,399].map((x,i)=><g key={x} transform={`translate(${x} ${i%2 ? 140 : 196})`}>
        <path d="M0 0v122" stroke="#33865e" strokeWidth="8"/>
        <path d="M0 73q-44-8-31-37Q0 43 0 73q8-39 38-35Q32 67 0 73" fill="#248558"/>
        {[0,72,144,216,288].map(a=><ellipse key={a} cy="-21" rx="15" ry="23" transform={`rotate(${a})`} fill={i%2?'#fb6849':'#db4481'}/>)}
        <circle r="16" fill="#ffda54"/>
      </g>)}
    </>
    default: return <>
      <WindowPane x={219} y={35} width={125} height={100}/>
      <rect x="184" y="178" width="191" height="96" rx="26" fill="#176d84"/>
      <rect x="192" y="187" width="174" height="66" rx="20" fill="#329db0"/>
      <rect x="210" y="196" width="46" height="46" rx="10" transform="rotate(-10 210 196)" fill="#ffca44"/>
      <rect x="173" y="233" width="211" height="55" rx="19" fill="#1d7b90"/>
      <Plant x={395} y={267}/>
    </>
  }
}

export function HomeScene({scene, plural, independent}:{scene:string;plural:boolean;independent:boolean}) {
  const outside = scene === 'house' || scene === 'garden'
  return <svg viewBox="0 0 440 370" role="img" className={s.scene}
    aria-label={independent?'Imagine your room':`A child showing ${plural ? 'two windows' : 'the '+scene}`}>
    <defs>
      <linearGradient id="sky" x2="0" y2="1"><stop stopColor="#77d9f8"/><stop offset="1" stopColor="#fff9ca"/></linearGradient>
      <linearGradient id="shirt" x2=".6" y2="1"><stop stopColor="#ffb33d"/><stop offset="1" stopColor="#f4752c"/></linearGradient>
      <radialGradient id="skin" cx=".64" cy=".42" r=".73"><stop stopColor="#ffbd80"/><stop offset="1" stopColor="#c96e43"/></radialGradient>
      <radialGradient id="glow"><stop stopColor="#fffda2"/><stop offset="1" stopColor="#ffeb89" stopOpacity="0"/></radialGradient>
    </defs>
    {outside ? <>
      <rect width="440" height="370" fill="url(#sky)"/>
      <circle cx="72" cy="52" r="33" fill="#ffdc50" stroke="#fff8c7" strokeWidth="7"/>
      <path d="M0 240Q62 137 175 203T440 152V370H0Z" fill="#68bb78"/>
      <path d="M0 283Q210 229 440 276V370H0Z" fill="#a6d963"/>
    </> : <>
      <rect width="440" height="370" fill={scene==='light'?'#5376a6':'#ffdfaa'}/>
      <path d="M0 215h440v79H0z" fill="#88cbc2"/>
      <path d="M0 215h440M0 289h440" stroke="#fffbe0" strokeWidth="10"/>
      <path d="M0 294h440v76H0z" fill="#e5a36a"/>
      <path d="M0 323h440M0 358h440M140 294l-40 76m201-76 36 76" stroke="#cf8357" strokeWidth="3"/>
      <path d="M0 0h97l221 294H143L0 106" opacity=".19" fill="#fffbd8"/>
      <ellipse cx="253" cy="316" rx="159" ry="31" fill="#f58b72" stroke="#fff2cd" strokeWidth="6"/>
    </>}
    {!independent && <Furniture scene={scene} plural={plural}/>}
    <Child high={['house','fan','light','window','garden'].includes(scene)}/>
  </svg>
}
