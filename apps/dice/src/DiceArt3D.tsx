import { useId, type CSSProperties } from 'react';
import { diceGeometry, type DiceGeometry, type FaceEngraving } from './diceGeometry3D';
const standard=[4,6,8,10,12,20,100];
const glyphs:Record<string,string>={none:'',spark:'✦',star:'★',bolt:'ϟ',moon:'☾',skull:'☠',sun:'☀',heart:'♥',shield:'⬟',flame:'♨'};
const tint=(shade:number)=>shade>1?`color-mix(in srgb,var(--die-color) ${Math.max(65,100-(shade-1)*100)}%,#fff6df)`:`color-mix(in srgb,var(--die-color) ${Math.max(30,shade*100)}%,#09101b)`;
function CompactEngraving({value,matrix,id}:{value:string;matrix:number[];id:string}){
  const shrink=Math.min(1,2.1/value.length),transform=matrix.map((v,i)=>i<4?v*shrink:v);
  return <g clipPath={`url(#${id})`}><text className="art-number" data-engraving={value} transform={`matrix(${transform.join(' ')})`} x="0" y=".06" style={{fontSize:'1px',strokeWidth:'.025px',fontWeight:400}}>{value}</text></g>;
}
function FaceNumber({engraving}: {engraving: FaceEngraving}) {
  const {value, x, y, angle, size} = engraving;
  return <text className="art-number" data-engraving={value} x={0} y={size * .35}
    transform={`translate(${x} ${y}) rotate(${angle})`}
    style={{
      fontSize: size,
      fontWeight: 700,
      dominantBaseline: 'alphabetic',
      strokeWidth: Math.max(.6, size * .046),
      strokeOpacity: .72,
      strokeLinejoin: 'round',
    }}>{value}</text>;
}

function Solid({geometry, id, compactLabels}: {geometry: DiceGeometry; id: string; compactLabels?: string[]}) {
  const engraved = !compactLabels;
  const compactFaces = compactLabels ? geometry.faces.map((face, index) => ({face, index}))
    .filter(({face, index}) => index === geometry.main || (face.area > 130 && face.normal[2] > .20))
    .sort((a, b) => a.index === geometry.main ? -1 : b.index === geometry.main ? 1 : b.face.area - a.face.area)
    .slice(0, compactLabels.length) : [];
  return <g className="art-solid" data-physical-faces={geometry.totalFaces}>
    <defs>
      <clipPath id={`${id}-body`}><path d={geometry.outline}/></clipPath>
      <linearGradient id={`${id}-rim`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff9eb"/><stop offset=".45" stopColor="#dddaca"/><stop offset="1" stopColor="#a6b0b4"/></linearGradient>
      {engraved && <linearGradient id={`${id}-bevel-light`} x1="0" y1="0" x2=".65" y2="1">
        <stop stopColor="#fff4d9" stopOpacity=".65"/>
        <stop offset=".56" stopColor="#fff4d9" stopOpacity=".15"/>
        <stop offset="1" stopColor="#fff4d9" stopOpacity="0"/>
      </linearGradient>}
      {geometry.faces.map((face,index)=><g key={index}>
        <linearGradient id={`${id}-face-${index}`} x1="0" y1="0" x2=".8" y2="1"><stop offset="0" style={{stopColor:tint(face.shade+(engraved ? .24 : .16))}}/><stop offset=".48" style={{stopColor:tint(face.shade+.015)}}/><stop offset="1" style={{stopColor:tint(face.shade-(engraved ? .18 : .12))}}/></linearGradient>
        {compactLabels && <clipPath id={`${id}-number-${index}`}><path d={face.path}/></clipPath>}
      </g>)}
    </defs>
    <g clipPath={`url(#${id}-body)`}>
      <path className="art-base" d={geometry.outline}/>
      {geometry.faces.map((face,index)=><path key={index} className="art-facet" data-face-vertices={face.points.length} d={face.path} fill={`url(#${id}-face-${index})`}/>)}
      {engraved && <path d={geometry.outline} fill="none" stroke={`url(#${id}-bevel-light)`} strokeWidth="4" strokeLinejoin="round"/>}
      <g className="art-edges">{geometry.faces.map((face,index)=><path key={index} d={face.path}/>)}</g>
      {geometry.faces.map(({engraving}, index) => engraving && <FaceNumber key={index} engraving={engraving}/>)}
      {compactLabels && compactFaces.map(({face, index}, rank) =>
        <CompactEngraving key={index} value={compactLabels[rank]} matrix={face.matrix} id={`${id}-number-${index}`}/>,
      )}
    </g>
    <path className="art-bevel" d={geometry.outline}/><path className="art-outline" style={{stroke:`url(#${id}-rim)`}} d={geometry.outline}/>
  </g>;
}
export function DiceArt3D({sides,color,icon}:{sides:number;color:string;icon:string}){
  const id=useId().replace(/[^a-zA-Z0-9_-]/g,''),custom=!standard.includes(sides);
  return <svg className="die-face die-3d" viewBox="0 0 120 124" aria-hidden="true" style={{'--die-color':color} as CSSProperties}>
    <ellipse className="art-shadow" cx="60" cy="115" rx="37" ry="3.5"/>
    {sides===100?<>
      <g transform="translate(78 44) rotate(17) scale(.61) translate(-60 -60)"><Solid geometry={diceGeometry[100]} id={`${id}-tens`} compactLabels={['00','20','70']}/></g>
      <g transform="translate(44 78) rotate(-12) scale(.67) translate(-60 -60)"><Solid geometry={diceGeometry[100]} id={`${id}-units`} compactLabels={['0','3','7']}/></g>
    </>:<Solid geometry={diceGeometry[custom?0:sides]} id={id} compactLabels={custom ? [`d${sides}`] : undefined}/>}
    {glyphs[icon]&&<text className="art-icon" x="60" y="108">{glyphs[icon]}</text>}
  </svg>;
}
