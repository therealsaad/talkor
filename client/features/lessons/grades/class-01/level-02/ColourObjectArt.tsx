/**
 * Original, bright, child-friendly SVG illustrations for all 10 Colours vocabulary words.
 * Deliberately contains ZERO text labels so recall and independent assessment turns
 * never leak target colour names. Shared identically by student and staff classrooms.
 */
export const COLOUR_HEX: Readonly<Record<string, string>> = Object.freeze({
  red: '#e43e42',
  blue: '#287ae6',
  green: '#24934f',
  yellow: '#f8d329',
  black: '#202026',
  white: '#ffffff',
  pink: '#ec73af',
  orange: '#f58b24',
  brown: '#87502f',
  purple: '#8244c9',
})

const STROKE = '#3b2d56'

function PaintPot({ fill }: { fill: string }) {
  return (
    <g transform="translate(54 50) scale(0.44)">
      <path d="M20 34h60l-5 49q-25 15-50 0z" fill={fill} stroke={STROKE} strokeWidth="5.5" />
      <ellipse cx="50" cy="34" rx="30" ry="12" fill={fill} stroke={STROKE} strokeWidth="5.5" />
      <path d="M29 43l3 30M33 32q15-8 29-3" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="6" strokeLinecap="round" />
    </g>
  )
}

export function ColourObjectArt({ colour }: { colour: string }) {
  const fill = COLOUR_HEX[colour] ?? '#ddd'
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      {colour === 'red' && (
        <g>
          <circle cx="44" cy="54" r="30" fill="#e43e42" stroke={STROKE} strokeWidth="2.8" />
          <path d="M44 25q2-12 9-16" fill="none" stroke="#6c4529" strokeWidth="4" strokeLinecap="round" />
          <path d="M46 21q14-10 21-1-10 9-21 1z" fill="#35a85a" stroke={STROKE} strokeWidth="2.2" />
          <path d="M28 40q-4 10 0 20" fill="none" stroke="#fff" strokeOpacity=".65" strokeWidth="4.5" strokeLinecap="round" />
        </g>
      )}
      {colour === 'blue' && (
        <g>
          <path d="M44 16q27 30 27 45a27 27 0 0 1-54 0q0-15 27-45z" fill="#287ae6" stroke={STROKE} strokeWidth="2.8" />
          <path d="M31 54q-3 11 4 17" fill="none" stroke="#fff" strokeOpacity=".65" strokeWidth="4.5" strokeLinecap="round" />
        </g>
      )}
      {colour === 'green' && (
        <g>
          <path d="M18 72Q16 20 74 18Q74 74 18 72z" fill="#24934f" stroke={STROKE} strokeWidth="2.8" />
          <path d="M18 72L60 32M34 56l-2-16M46 44l14 2" fill="none" stroke="#d5f7dc" strokeWidth="3.2" strokeLinecap="round" />
        </g>
      )}
      {colour === 'yellow' && (
        <g>
          <g stroke="#f5a623" strokeWidth="4.5" strokeLinecap="round">
            <path d="M44 10v10M44 74v10M8 47h10M70 47h10M18 21l7 7M63 66l7 7M70 21l-7 7M25 66l-7 7" />
          </g>
          <circle cx="44" cy="47" r="22" fill="#f8d329" stroke={STROKE} strokeWidth="2.8" />
          <circle cx="37" cy="43" r="2.6" fill={STROKE} />
          <circle cx="51" cy="43" r="2.6" fill={STROKE} />
          <path d="M37 52q7 7 14 0" fill="none" stroke={STROKE} strokeWidth="2.8" strokeLinecap="round" />
        </g>
      )}
      {colour === 'black' && (
        <g>
          <path d="M26 36l-4-18 16 11h12l16-11-4 18a26 26 0 1 1-36 0z" fill="#202026" stroke={STROKE} strokeWidth="2.6" />
          <circle cx="36" cy="52" r="3.4" fill="#ffe16a" />
          <circle cx="52" cy="52" r="3.4" fill="#ffe16a" />
          <path d="M42 58l2 3 2-3z" fill="#f497b6" />
          <path d="M18 55h12M18 61h12M58 55h12M58 61h12" stroke="#b9b5d0" strokeWidth="2" strokeLinecap="round" />
        </g>
      )}
      {colour === 'white' && (
        <g>
          <rect x="8" y="14" width="76" height="68" rx="18" fill="#bfe3ff" opacity=".55" />
          <path d="M24 65h42a13 13 0 0 0 2-25.8A18 18 0 0 0 34 35a14 14 0 0 0-10 30z" fill="#ffffff" stroke={STROKE} strokeWidth="2.8" />
          <path d="M29 44q8-7 17-3" fill="none" stroke="#dbeafe" strokeWidth="3.5" strokeLinecap="round" />
        </g>
      )}
      {colour === 'pink' && (
        <g>
          <g fill="#ec73af" stroke={STROKE} strokeWidth="2.4">
            <circle cx="44" cy="25" r="13" />
            <circle cx="64" cy="40" r="13" />
            <circle cx="56" cy="63" r="13" />
            <circle cx="32" cy="63" r="13" />
            <circle cx="24" cy="40" r="13" />
          </g>
          <circle cx="44" cy="46" r="11" fill="#ffd95a" stroke={STROKE} strokeWidth="2.5" />
        </g>
      )}
      {colour === 'orange' && (
        <g>
          <circle cx="44" cy="54" r="29" fill="#f58b24" stroke={STROKE} strokeWidth="2.8" />
          <path d="M44 25q12-12 21-2-10 8-21 2z" fill="#35a85a" stroke={STROKE} strokeWidth="2.2" />
          <path d="M28 41q-4 10 0 18" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="4.5" strokeLinecap="round" />
          <circle cx="54" cy="44" r="1.8" fill="#ffe1b5" />
          <circle cx="60" cy="55" r="1.8" fill="#ffe1b5" />
          <circle cx="48" cy="64" r="1.8" fill="#ffe1b5" />
        </g>
      )}
      {colour === 'brown' && (
        <g>
          <circle cx="24" cy="30" r="11" fill="#87502f" stroke={STROKE} strokeWidth="2.6" />
          <circle cx="64" cy="30" r="11" fill="#87502f" stroke={STROKE} strokeWidth="2.6" />
          <circle cx="24" cy="30" r="5" fill="#c9966f" />
          <circle cx="64" cy="30" r="5" fill="#c9966f" />
          <circle cx="44" cy="52" r="26" fill="#87502f" stroke={STROKE} strokeWidth="2.8" />
          <ellipse cx="44" cy="59" rx="12" ry="9" fill="#c9966f" />
          <circle cx="35" cy="47" r="3" fill="#202026" />
          <circle cx="53" cy="47" r="3" fill="#202026" />
          <ellipse cx="44" cy="55" rx="4" ry="2.8" fill="#202026" />
        </g>
      )}
      {colour === 'purple' && (
        <g>
          <path d="M44 26q3-11 11-12" fill="none" stroke="#5b3a24" strokeWidth="4" strokeLinecap="round" />
          <path d="M46 21q14-8 19 2-11 5-19-2z" fill="#35a85a" stroke={STROKE} strokeWidth="2.1" />
          <g fill="#8244c9" stroke={STROKE} strokeWidth="2.3">
            <circle cx="31" cy="36" r="10" />
            <circle cx="45" cy="36" r="10" />
            <circle cx="59" cy="36" r="10" />
            <circle cx="37" cy="51" r="10" />
            <circle cx="51" cy="51" r="10" />
            <circle cx="44" cy="66" r="10" />
          </g>
          <g fill="#d9b8ff" opacity=".6">
            <circle cx="28" cy="33" r="2.5" />
            <circle cx="42" cy="33" r="2.5" />
            <circle cx="56" cy="33" r="2.5" />
            <circle cx="34" cy="48" r="2.5" />
          </g>
        </g>
      )}
      {!COLOUR_HEX[colour] && (
        <circle cx="44" cy="50" r="28" fill={fill} stroke={STROKE} strokeWidth="2.8" />
      )}
      <PaintPot fill={fill} />
    </svg>
  )
}
