import { useId, type CSSProperties } from 'react';
import type { DiceAppearance } from '@caroba/dice-core';
import { flatDiceModels, type FlatNumber } from './diceFlatModels';
import { DiceArt3D } from './DiceArt3D';

const glyphs:Record<string,string>={none:'',spark:'✦',star:'★',bolt:'ϟ',moon:'☾',skull:'☠',sun:'☀',heart:'♥',shield:'⬟',flame:'♨'};
const traditional=[4,6,8,10,12,20,100];
function NumberOnFace({number}:{number:FlatNumber}){
  const [value,x,y,small,rotation]=number;
  const size=value.startsWith('d')&&value.length>6?Math.min(16,66/(value.length*.6)):undefined;
  return <text className={small?'art-number minor':'art-number'} style={size?{fontSize:size}:undefined} x={x} y={y} transform={rotation?`rotate(${rotation} ${x} ${y})`:undefined}>{value}</text>;
}
function FlatDie({sides,id,numbers}:{sides:number;id:string;numbers?:FlatNumber[]}){
  const model=flatDiceModels[sides];
  return <g className="flat-die" data-flat-sides={sides}>
    <defs>
      <clipPath id={`${id}-body`}><path d={model.outline}/></clipPath>
      <filter id={`${id}-grain`} x="0" y="0" width="120" height="124" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency=".28 .34" numOctaves="3" seed={sides+3} result="noise"/>
        <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.5 1.5 1.5 0 -1.8"/>
      </filter>
    </defs>
    <g clipPath={`url(#${id}-body)`}>
      <path className="art-base" d={model.outline}/>
      {model.faces.map(([tone,points],index)=><polygon key={index} className={`art-face ${tone}`} points={points}/>)}
      <g className="art-material"><rect width="120" height="124" filter={`url(#${id}-grain)`} opacity=".18"/></g>
      <path className="art-seam" d={model.seams}/>
    </g>
    <path className="art-outline" d={model.outline}/>
    {(numbers??model.numbers).map((number,index)=><NumberOnFace key={index} number={number}/>)}
  </g>;
}
export function DiceArt({sides,color,icon,visual,appearance}:{sides:number;color:string;icon:string;visual:string;appearance?:DiceAppearance}){
  const id=useId().replace(/[^a-zA-Z0-9_-]/g,'');
  if(appearance==='3d')return <DiceArt3D sides={sides} color={color} icon={icon}/>;
  const custom=appearance==='generic'||visual==='card'||!traditional.includes(sides);
  return <svg className={`die-face die-${custom?'generic':'classic'} die-2d`} viewBox="0 0 120 124" aria-hidden="true" style={{'--die-color':color} as CSSProperties}>
    <ellipse className="art-shadow" cx="60" cy="116" rx="35" ry="3"/>
    {sides===100&&!custom?<>
      <g transform="translate(76 44) rotate(14) scale(.63) translate(-60 -60)"><FlatDie sides={10} id={`${id}-tens`} numbers={[["00",60,35],["20",86,78,true,21],["70",33,78,true,-21]]}/></g>
      <g transform="translate(44 77) rotate(-10) scale(.68) translate(-60 -60)"><FlatDie sides={10} id={`${id}-units`} numbers={[["0",60,35],["3",33,78,true,-21],["7",86,78,true,21]]}/></g>
    </>:<FlatDie sides={custom?0:sides} id={id} numbers={custom?[[`d${sides}`,60,37,String(sides).length>4]]:undefined}/>}
    {glyphs[icon]&&<text className="art-icon" x="60" y="106">{glyphs[icon]}</text>}
  </svg>;
}
