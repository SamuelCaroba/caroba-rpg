import { useId, type CSSProperties } from 'react';
import type { DiceAppearance } from '@caroba/dice-core';
import { flatDiceModels, type FlatNumber } from './diceFlatModels';
import { DiceArt3D } from './DiceArt3D';
import { defaultDiceAppearance } from './diceVisualModels';

const glyphs:Record<string,string>={none:'',spark:'✦',star:'★',bolt:'ϟ',moon:'☾',skull:'☠',sun:'☀',heart:'♥',shield:'⬟',flame:'♨'};
const traditional=[4,6,8,10,12,20,100];
function NumberOnFace({number}:{number:FlatNumber}){
  const [value, face, x, y, small, rotation, fontSize] = number;
  return <text className={small?'art-number minor':'art-number'} data-face-index={face} style={fontSize ? {fontSize} : undefined} x={x} y={y} transform={rotation?`rotate(${rotation} ${x} ${y})`:undefined}>{value}</text>;
}
function FlatDie({sides,id,numbers}:{sides:number;id:string;numbers?:FlatNumber[]}){
  const model=flatDiceModels[sides];
  return <g className="flat-die" data-flat-sides={sides}>
    <defs>
      <clipPath id={`${id}-body`}><path d={model.outline}/></clipPath>
      <linearGradient id={`${id}-polish`} x1="0" y1="0" x2=".7" y2="1">
        <stop stopColor="#fff4cd" stopOpacity=".32"/>
        <stop offset=".42" stopColor="#fff" stopOpacity="0"/>
        <stop offset="1" stopColor="#091324" stopOpacity=".32"/>
      </linearGradient>
    </defs>
    <g clipPath={`url(#${id}-body)`}>
      <path className="art-base" d={model.outline}/>
      {model.faces.map(([tone,points],index)=><polygon key={index} className={`art-face ${tone}`} points={points}/>)}
      <path className="art-material" fill={`url(#${id}-polish)`} d={model.outline}/>
      <path className="cut-bevel" d={model.outline}/>
      <path className="art-seam" d={model.seams}/>
    </g>
    <path className="art-outline" d={model.outline}/>
    <path className="cut-glint" d={model.outline} pathLength="100" strokeDasharray="16 84"/>
    {(numbers??model.numbers).map((number,index)=><NumberOnFace key={index} number={number}/>)}
  </g>;
}
// A cut stone with a broad table leaves room for arbitrary side counts.
function SpecialDie({sides}:{sides:number}) {
  const large = sides >= 1_000_000;
  const label = sides % 1_000_000_000 === 0 && sides > 0 ? `d${sides / 1_000_000_000}G`
    : sides % 1_000_000 === 0 && large ? `d${sides / 1_000_000}M` : `d${sides}`;
  const outer = large ? '60,6 94,16 110,40 111,78 90,102 60,116 29,104 9,80 10,40 29,17'
    : '38,12 82,12 109,39 109,83 80,110 40,110 11,83 11,39';
  const rim = outer.split(' ').map(point => point.split(',').map(Number));
  const table = rim.map(([x,y]) => [60+(x-60)*.82,60+(y-60)*.62]);
  return <g className="cut-special" data-sides={sides}>
    {rim.map((point,index) => {
      const next = (index+1) % rim.length;
      const [x,y] = point;
      const tone = y < 30 ? 'light' : x < 60 ? 'mid' : 'dark';
      return <polygon key={index} className={`art-face ${tone}`} points={[point,rim[next],table[next],table[index]].join(' ')}/>;
    })}
    <polygon className="special-table art-material" points={table.join(' ')}/>
    <polygon className="special-rim" points={outer}/>
    <path className="special-mark" d={large ? 'm51 43 9-9 9 9 m-12 0 3-3 3 3' : 'm54 41 6-6 6 6-6 6Z'}/>
    <text className="art-number" x="60" y="65" style={{fontSize:Math.min(25,112/label.length)}}>{label}</text>
    <path className="special-mark" d="M51 83h18"/>
  </g>;
}
export function DiceArt({sides,color,icon,visual,appearance=defaultDiceAppearance}:{sides:number;color:string;icon:string;visual:string;appearance?:DiceAppearance}){
  const id=useId().replace(/[^a-zA-Z0-9_-]/g,'');
  if(appearance==='3d')return <DiceArt3D sides={sides} color={color} icon={icon}/>;
  const custom=appearance==='generic'||visual==='card'||!traditional.includes(sides);
  return <svg className={`die-face die-${custom?'generic':'classic'} die-2d`} viewBox="0 0 120 124" aria-hidden="true" style={{'--die-color':color} as CSSProperties}>
    <ellipse className="art-shadow" cx="60" cy="116" rx="35" ry="3"/>
    {custom ? <SpecialDie sides={sides}/> : sides===100 ? <>
      <g transform="translate(78 41) rotate(14) scale(.65) translate(-60 -60)"><FlatDie sides={10} id={`${id}-tens`} numbers={[["00",0,57,43],["20",4,86,78,true,21],["70",3,33,78,true,-21]]}/></g>
      <g transform="translate(41 78) rotate(-10) scale(.66) translate(-60 -60)"><FlatDie sides={10} id={`${id}-units`} numbers={[["0",0,57,43],["3",3,33,78,true,-21],["7",4,86,78,true,21]]}/></g>
    </>:<FlatDie sides={sides} id={id}/>}
    {glyphs[icon]&&<text className="art-icon" x="60" y="106">{glyphs[icon]}</text>}
  </svg>;
}
