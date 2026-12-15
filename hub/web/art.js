// Original, deterministic vector landscapes. All artwork is rendered locally.
let serial=0;
export function landscape(kind){
  const hero=kind==='hero',port=kind==='fogharbor',pier=kind==='skypier',well=kind==='echowell';
  const id='l'+serial++,w=hero?1200:640,h=320;
  let seed=2743;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  const times=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
  const [top,mid,base,shadow,far,sun,shine]=hero?
    ['#081936','#165672','#9ce0d7','#081a32','#397d86','#ffdaa0','#ffbc71']:
    port?['#1e3358','#5486a4','#ffbc8d','#121e36','#6c6a82','#fff1b0','#ffb765']:
    pier?['#424881','#fa9381','#ffe29f','#322947','#b96676','#fffadc','#ffdc94']:
    well?['#05142a','#0c495d','#179b9f','#031826','#144459','#59fff1','#98ffdd']:
    ['#211d58','#805393','#ffaf95','#171e44','#533a6b','#fff0bf','#ffd582'];
  const ref=s=>'url(#'+id+s+')';
  const star=()=>`<circle cx="${rand()*w}" cy="${rand()*239}" r="${rand()*1.6}" opacity="${rand()*.72+.15}" fill="#f8fbdf"/>`;
  const x=hero?893:port?421:pier?397:320;
  const rock=(a,b,s,color)=>`<g transform="translate(${a} ${b}) scale(${s})">
    <path d="M-115 -5L-61 -17 -38 -32 11 -36 54 -25 82 -21 116 -8 94 1 77 5 40 48 24 49 4 93 -14 67 -42 64 -55 35 -76 30 -90 8Z" fill="${color}"/>
    <path d="M-113 -5L-62 -13 -20 -12 60 -19 115 -8 55 1 6 7 -30 2Z" fill="${shine}" opacity=".32"/>
    <path d="M2 7L55 1 37 16 6 77 20 14 -30 2 -18 37 -61 2Z" fill="#6489a2" opacity=".35"/>
    ${times(12,()=>`<rect x="${-80+rand()*155}" y="${-9-rand()*9}" width="${rand()*8}" height="${rand()*5}" fill="${sun}"/>`)}
  </g>`;
  const ship=`<g transform="translate(${hero?872:315} ${hero?152:158}) scale(${hero?1.1:1.22})">
    <path d="M-133 60L111 43 72 71 -30 80Z" fill="#061f39"/>
    <path d="M-133 60L-25 64 111 43 -29 78Z" fill="#cc8050"/>
    <path d="M-133 60L111 43 -31 61Z" fill="#ffe6ad"/>
    <path d="M-19 56L-23 -117M-125 56L-23 -108 110 44M-19 28L-104 58" fill="none" stroke="#fdd496" stroke-width="1.6"/>
    <path d="M-23 -110L-85 8 -113 48 -21 31Z" fill="#94fff1"/>
    <path d="M-23 -110L-55 14 -113 48 -21 31Z" fill="#2ba6b4"/>
    <path d="M-23 -110L-57 13 -21 31Z" fill="#19718b"/>
    <path d="M-17 -91L18 19 -16 52Z" fill="#ffbc74"/>
    <path d="M-17 -91L57 -10 94 36 18 19Z" fill="#fff6cc"/>
    <path d="M-17 -91L32 -9 18 19Z" fill="#ffdfa0"/>
    <path d="M18 19L94 36 -16 52Z" fill="#db894b"/>
    <path d="M-23 -114L32 -106 -23 -97Z" fill="#ffc15d"/>
    <path d="M-17 52L87 36 31 49Z" fill="#fbf8db"/>
    <g fill="#f7ffcf">${times(7,i=>`<circle cx="${i*11-17}" cy="${69-i*1.23}" r="1.8"/>`)}</g>
    <g fill="none" stroke="#9dfaff" stroke-linecap="round">${times(5,i=>`<path d="M-55 ${80+i*2}Q-184 ${122+i*2} -410 ${64+i*9}" opacity="${.55-i*.08}"/>`)}</g>
  </g>`;
  return `<svg class="land" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="${id}sky" x2="0" y2="1"><stop stop-color="${top}"/><stop offset=".52" stop-color="${mid}"/><stop offset=".82" stop-color="${base}"/><stop offset="1" stop-color="${far}"/></linearGradient>
    <linearGradient id="${id}fade"><stop stop-color="#0b192f"/><stop offset=".25" stop-color="#0c203c" stop-opacity=".98"/><stop offset=".64" stop-color="#0b1c39" stop-opacity="0"/></linearGradient>
    <radialGradient id="${id}aura"><stop stop-color="${sun}" stop-opacity=".65"/><stop offset="1" stop-color="${sun}" stop-opacity="0"/></radialGradient>
  </defs>
  <path fill="${ref('sky')}" d="M0 0H${w}V320H0Z"/>
  ${times(hero?290:138,star)}
  <circle cx="${x}" cy="156" r="202" fill="${ref('aura')}"/>
  <circle cx="${x}" cy="156" r="${hero?114:well?79:66}" fill="${sun}" opacity="${hero?.25:well?.22:.94}"/>
  ${times(3,i=>`<path d="M0 310 ${times(38,j=>`L${w*j/36} ${(hero?166:189)+i*35-rand()*58+(j%3)*16}`)} V330 H0Z" fill="${i===2?shadow:far}" opacity="${.43+i*.17}"/>`)}
  ${times(45,()=>`<ellipse cx="${rand()*w}" cy="${219+rand()*106}" rx="${rand()*135}" ry="${rand()*19}" fill="${base}" opacity="${.06+rand()*.19}"/>`)}
  ${hero||(!port&&!pier&&!well)?`<g fill="none" stroke="${sun}" stroke-width="1">
    <circle cx="${x}" cy="155" r="133" opacity=".57"/><circle cx="${x}" cy="155" r="140" opacity=".65" stroke-dasharray="2 9"/>
    <ellipse cx="${x}" cy="165" rx="320" ry="54" transform="rotate(-18 ${x} 165)" opacity=".63"/>
    <ellipse cx="${x}" cy="165" rx="357" ry="60" transform="rotate(-14 ${x} 165)" opacity=".48"/>
    </g>${times(18,i=>`<circle cx="${x+Math.cos(i*2.01)*133}" cy="${155+Math.sin(i*2.01)*133}" fill="${sun}" r="${i%3?1.7:3.4}"/>`)}
    ${rock(hero?590:44,189,.48,shadow)}${rock(w-22,201,.85,shadow)}${rock(w-132,275,.44,far)}${ship}`:''}
  ${port?`<path d="M0 222H640V320H0Z" fill="#243952"/>
    ${times(115,()=>`<rect x="${rand()*640}" y="${222+rand()*100}" width="${rand()*68}" height="${rand()*3}" fill="#f3cfab" opacity=".34"/>`)}
    <path d="M0 320V110L235 160 313 233 471 320Z" fill="#17263c"/><path d="M0 50L301 126 322 155 0 113Z" fill="#121a2b"/>
    <path d="M51 320L307 226 325 226 255 320Z" fill="#69859b"/>
    ${times(6,i=>`<g transform="translate(${292-i*i*10} ${191-i*i*2.6}) scale(${.3+i*i*.031})"><rect x="-5" y="-80" width="10" height="187" fill="#0b1d2d"/><rect x="5" y="-5" width="32" height="57" fill="#fbbc69"/><rect x="19" y="-6" width="4" height="58" fill="#82533a"/></g>`)}
    <path d="M330 242H502L640 307V320H287Z" fill="#182535"/>
    <path d="M486 244V87H537V103M355 240V157H381" stroke="#101e33" stroke-width="9" fill="none"/><circle cx="536" cy="110" r="11" fill="${sun}"/>
    <path d="M0 175Q385 95 640 30M0 123Q400 132 640 86" stroke="#233349" stroke-width="3" fill="none"/>`:''}
  ${pier?`<g fill="none" stroke="#ffe3b5" stroke-width="3" opacity=".92">${times(4,i=>`<ellipse cx="315" cy="205" rx="${148+i*22}" ry="${177+i*24}" />`)}</g>
    ${rock(308,255,1.55,shadow)}
    <path d="M262 229L286 88H337L360 229Z" fill="#efdbbe"/><path d="M303 229L305 88H337L360 229Z" fill="#c07867"/>
    <path d="M277 142L283 111H341L346 142ZM267 196L274 165H350L355 196Z" fill="#953e48"/>
    <path d="M267 90H354V105H267ZM274 49L310 19 348 49Z" fill="${shadow}"/><rect x="286" y="49" width="51" height="41" fill="#fffaac"/><path d="M286 49V90M337 49V90M310 49V90" stroke="#592c45" stroke-width="5"/>
    <path d="M294 70L0 119V20ZM331 70L640 100V35Z" fill="#fff5c8" opacity=".34"/>
    ${times(27,()=>`<ellipse cx="${rand()*640}" cy="${272+rand()*68}" rx="${rand()*140}" ry="${rand()*40}" fill="#ffe4bb" opacity=".55"/>`)}`:''}
  ${well?`<g fill="none" stroke="${sun}">${times(5,i=>`<circle cx="320" cy="170" r="${112+i*17}" stroke-width="${i%2?1:3}" opacity=".58"/>`)}</g>
    ${times(8,i=>`<rect x="${i<4?i*51:480+(i-4)*51}" width="27" height="260" fill="#062435"/><path d="M${i<4?i*51:480+(i-4)*51} 12v219" stroke="${sun}" opacity=".55" stroke-width="2"/>`)}
    <path d="M320 0V72" stroke="#ffc779" stroke-width="6"/><circle cx="320" cy="75" r="19" stroke="#fbb56a" stroke-width="7" fill="none"/>
    <path d="M226 221Q258 210 260 140Q264 86 320 86T380 140Q382 210 414 221Z" fill="#095054" stroke="#dbab6e" stroke-width="6"/>
    <path d="M255 180H385M259 128H381M238 207H402" stroke="#ffcf79" stroke-width="6"/>
    ${times(7,i=>`<path d="M${273+i*16} 137l7 16 -7 16 -7 -16Z" fill="#ffe2a3"/>`)}
    <circle cx="320" cy="237" r="13" fill="#ffcc75"/>
    ${times(4,i=>`<ellipse cx="320" cy="277" rx="${95+i*57}" ry="${8+i*9}" stroke="${sun}" fill="none" opacity=".6"/>`)}`:''}
  ${hero?`<path fill="${ref('fade')}" d="M0 0H1200V320H0Z"/>`:''}
</svg>`;
}
