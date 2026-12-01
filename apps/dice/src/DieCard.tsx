import { useRef, useState, type PointerEvent } from 'react';
import type { DieDefinition, PresetDie } from '@caroba/dice-core';
import { DiceArt } from './DiceArt';
import { dieColor } from './diceColor';
import { appearanceForDie } from './diceVisualModels';
import { compactProgrammedRolls } from './programRolls';
import { useDieImage } from './DieImage';

interface Props {item:PresetDie;definition:DieDefinition;index:number;reorder:boolean;editing?:boolean;dropIndex:number|null;programmed?:number[];onRoll:(id:string)=>void;onOptions:(id:string)=>void;onMove:(id:string,index:number)=>void;onDropHint:(index:number|null)=>void;loadImage?:(id:string)=>Promise<Blob|null>}
type Press={pointer:number;x:number;y:number;started:number;origin:DOMRect;held:boolean;dragging:boolean;cancelled:boolean;timer:number;target:number};
const noImage=async()=>null;
export function DieCard({item,definition,index,reorder,editing=false,dropIndex,programmed,onRoll,onOptions,onMove,onDropHint,loadImage=noImage}:Props){
  const press=useRef<Press|null>(null);
  const [holding,setHolding]=useState(false);
  const [dragOffset,setDragOffset]=useState<{x:number;y:number}|null>(null);
  const label=item.name||definition.name,appearance=appearanceForDie(item,definition),icon=item.icon||definition.icon;
  const color=dieColor(item,definition);
  const imageUrl=useDieImage(item.imageId,loadImage);
  function down(e:PointerEvent<HTMLDivElement>){
    e.currentTarget.setPointerCapture(e.pointerId);
    if(e.pointerType==='mouse'&&e.button!==0)return;
    const state:Press={pointer:e.pointerId,x:e.clientX,y:e.clientY,started:performance.now(),origin:e.currentTarget.getBoundingClientRect(),held:false,dragging:false,cancelled:false,timer:0,target:index};
    state.timer=window.setTimeout(()=>{if(press.current!==state||state.cancelled)return;state.held=true;setHolding(true);},420);
    press.current=state;
  }
  function move(e:PointerEvent<HTMLDivElement>){
    const p=press.current;if(!p||p.pointer!==e.pointerId||p.cancelled)return;
    const dx=e.clientX-p.x,dy=e.clientY-p.y;
    if(!p.dragging&&Math.hypot(dx,dy)>14){
      if(!p.held&&!reorder&&(e.pointerType==='touch'||performance.now()-p.started<170)){p.cancelled=true;clearTimeout(p.timer);return;}
      clearTimeout(p.timer);p.dragging=true;p.held=true;setHolding(false);
    }
    if(!p.dragging)return;
    e.preventDefault();setDragOffset({x:dx,y:dy});
    let closest=index,score=Infinity;
    for(const card of document.querySelectorAll<HTMLElement>('[data-die-index]')){
      const candidate=Number(card.dataset.dieIndex);
      const box=candidate===index?p.origin:card.getBoundingClientRect(),distance=Math.hypot(e.clientX-(box.left+box.width/2),e.clientY-(box.top+box.height/2));
      if(distance<score){score=distance;closest=candidate;}
    }
    p.target=closest;onDropHint(closest===index?null:closest);
  }
  function finish(e:PointerEvent<HTMLDivElement>){
    const p=press.current;if(!p||p.pointer!==e.pointerId)return;
    clearTimeout(p.timer);press.current=null;setHolding(false);setDragOffset(null);onDropHint(null);
    if(e.type==='pointercancel'||p.cancelled)return;
    if(p.dragging){if(p.target!==index)onMove(item.id,p.target);return;}
    e.currentTarget.focus({preventScroll:true});
    if(p.held)onOptions(item.id);else onRoll(item.id);
  }
  return <div className={`die-card ${holding?'holding':''} ${dragOffset?'dragging':''} ${reorder?'reordering':''} ${dropIndex===index?'drop-target':''}`} style={dragOffset?{transform:`translate3d(${dragOffset.x}px,${dragOffset.y}px,0) scale(1.04)`}:undefined} data-die-index={index} role="button" tabIndex={0} aria-label={`${label}, dado de ${definition.sides} lados. ${editing?'Toque para personalizar':'Toque para rolar'}; segure para opções; segure e arraste para mover.`} onPointerDown={down} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onContextMenu={e=>e.preventDefault()} onKeyDown={e=>{if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();onOptions(item.id);}else if(!e.repeat&&(e.key==='Enter'||e.key===' ')){e.preventDefault();onRoll(item.id);}}}>
    {item.imageId&&imageUrl?<img className="die-face die-custom-image" src={imageUrl} alt="" draggable={false}/>:<DiceArt sides={definition.sides} color={color} icon={icon} visual={appearance==='generic'?'card':'facet'} appearance={appearance}/>}
    {programmed&&programmed.length>0&&<span className="die-programmed" aria-label={`${programmed.length} resultados programados`}>{compactProgrammedRolls(programmed)}</span>}
    <span className={label === `d${definition.sides}` && label.length > 7 ? "die-label die-label-long" : "die-label"}>{label}</span>
    {label!==`d${definition.sides}`&&<span className="die-subtitle">d{definition.sides}</span>}
  </div>;
}
