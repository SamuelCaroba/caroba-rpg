import React from 'react';
import type { GridMode } from '@caroba/shared';

export function ModeControl({area,isMaster,mode,onChange}:{area:string;isMaster:boolean;mode:GridMode;onChange:(mode:GridMode)=>void}){
  if(isMaster&&area==='grid')return <select className="mode-control" aria-label="Modo da mesa" value={mode} onChange={event=>onChange(event.target.value as GridMode)}><option value="free">Livre</option><option value="combat">Combate</option></select>;
  return <span className="mode-label">{mode==='combat'?'Combate':'Livre'}</span>;
}
