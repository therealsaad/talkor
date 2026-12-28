export function ClubScene({topic}:{topic:string}) {
  const sports=topic==='sport'
  const school=topic==='subject'
  const music=['music','enjoy','hate'].includes(topic)
  return <svg viewBox="0 0 320 160" aria-hidden="true" fill="none" stroke="#243657" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round">
    <path fill="#cdeee6" stroke="none" d="M48 126C-4 48 111 4 158 21S267-7 288 73 98 176 48 126"/>
    <ellipse cx="162" cy="139" rx="112" ry="9" fill="#89cfc1" stroke="none"/>
    <path d="M52 54h16m-8-8v16m201-26h16m-8-8v16" stroke="#ef9844" strokeWidth="6"/>
    {topic==='favourite'?<g>
      <rect x="98" y="55" width="116" height="79" rx="14" fill="#2977df"/>
      <ellipse cx="156" cy="55" rx="58" ry="13" fill="#8acaff"/>
      <path d="M98 58q58 122 116 0" stroke="#fff" strokeWidth="5"/>
      <path d="M199 82l45-63q10-9 14 5l-40 65Z" fill="#ffba58"/>
      <path d="M199 82q-22 5-22 34 38-2 41-27Z" fill="#2977df"/>
    </g>:sports?<g>
      {[194,212,230].map(x=><rect key={x} x={x} y="51" width="9" height="86" rx="4" fill="#ffc56a"/>)}
      <path d="M196 48h40" strokeWidth="6"/>
      <g transform="rotate(35 142 85)">
        <rect x="135" y="0" width="14" height="58" rx="6" fill="#2fa698"/>
        <path d="M120 63l22-19 22 19v71q-22 8-44 0Z" fill="#ffdc96"/>
        <path d="M121 73l21 12 21-12v16l-21 12-21-12" fill="#ef6957"/>
      </g>
      <circle cx="164" cy="119" r="22" fill="#dd4353"/>
      <path d="M150 104q3 22 28 30" stroke="white" strokeDasharray="3 4"/>
    </g>:school?<g>
      {['#f48061','#6bb9e9','#ffce64'].map((color,i)=><g key={color} transform={'translate('+(75+i%2*12)+' '+(111-29*i)+')'}>
        <rect width="156" height="28" rx="11" fill={color}/><path d="M151 7H40a7 7 0 0 0 0 14h111" fill="#fffdf2"/>
      </g>)}
      <path d="M120 50Q90 10 134 18Q174 8 149 50Z" fill="#ef6158"/>
      <path d="M134 19l-4-12m5 9q7-15 23-10-7 15-23 10" fill="#51b88d"/>
      <path d="M224 120l-10-20 29-73 18 8-29 73Z" fill="#ffc760"/>
    </g>:music?<g>
      <path d="M93 100C85-4 231-4 225 100" strokeWidth="20"/>
      <path d="M93 100C85-4 231-4 225 100" stroke="#62c6b4" strokeWidth="12"/>
      {[81,202].map(x=><rect key={x} x={x} y="77" width="37" height="59" rx="15" fill="#f58769"/>)}
      <path d="M146 112V73l39-10v41" strokeWidth="6"/>
      <ellipse cx="137" cy="113" rx="11" ry="8" fill="#ffca51"/><ellipse cx="176" cy="105" rx="11" ry="8" fill="#ffca51"/>
    </g>:topic==='cartoon'?<g>
      <path d="M130 20l30 23 32-30M111 126l-9 12m106-12 9 12"/>
      <rect x="76" y="40" width="168" height="88" rx="18" fill="#6271c7"/>
      <rect x="86" y="49" width="122" height="69" rx="13" fill="#a9e3fc"/>
      <path d="M117 94V58l19 15h24l18-15v36q-30 35-61 0" fill="#ffc56a"/>
      <path d="M135 86v3m25-3v3m-19 7q6 8 13 0" strokeWidth="5"/>
      <circle cx="225" cy="68" r="8" fill="#ffce64"/>
    </g>:<g>
      <path d="M89 120C19 48 169-14 220 54s-47 93-53 68 21-35-8-38-28 66-70 36Z" fill="#ffd289"/>
      {['#ef6158','#7465ce','#44ab99','#4da4e4'].map((color,i)=><circle key={color} cx={[102,129,167,201][i]} cy={[78,50,43,65][i]} r="13" fill={color}/>)}
      <path d="M172 116L254 17q14-10 10 6l-74 104Z" fill="#ee8360"/>
      <path d="M174 111q-26-5-37 27 47 7 51-14Z" fill="#397ed1"/>
    </g>}
  </svg>
}
