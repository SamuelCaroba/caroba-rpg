import type { ArsenalIcon as IconName } from '@caroba/dice-core';
import type { ReactNode } from 'react';

export const arsenalIcons:IconName[]=['sword','shield','bow','staff','armor','potion','scroll','spark','dice','none'];
export const arsenalIconLabels:Record<IconName,string>={sword:'Espada',shield:'Escudo',bow:'Arco',staff:'Cajado',armor:'Armadura',potion:'Poção',scroll:'Pergaminho',spark:'Magia',dice:'Dado',none:'Sem ícone'};

export function ArsenalIconArt({icon}:{icon:IconName}){
  const paths:Record<IconName,ReactNode>={
    sword:<><path d="M30 8h4l2 28-4 5-4-5z"/><path d="M21 39h22l-4 5H25zM30 44h4v11l-2 3-2-3z"/></>,
    shield:<><path d="M32 7 51 14v17c0 13-9 21-19 26-10-5-19-13-19-26V14z"/><path d="M32 13v36M18 22h28"/></>,
    bow:<><path d="M21 9c26 11 26 35 0 46M21 9v46M23 32h30m-8-6 8 6-8 6"/></>,
    staff:<><circle cx="32" cy="14" r="8"/><path d="M32 22v35M26 31h12M28 57h8"/></>,
    armor:<><path d="m22 9 10 5 10-5 10 8-6 10-4-3v28H22V24l-4 3-6-10z"/><path d="M22 24h20M32 15v37"/></>,
    potion:<><path d="M25 8h14v8H25zM28 16v8c-8 5-13 12-13 21 0 7 6 12 17 12s17-5 17-12c0-9-5-16-13-21v-8"/><path d="M19 40h26M27 47h10"/></>,
    scroll:<><path d="M17 13h30v37H17c-5 0-8 3-8 6V18c0-3 3-5 8-5zM17 13c-5 0-8 3-8 6s3 5 8 5h3"/><path d="M25 31h15M25 38h11"/></>,
    spark:<><path d="m32 5 5 18 18 9-18 5-5 18-5-18-18-5 18-9z"/><path d="M32 22v20M22 32h20"/></>,
    dice:<><path d="m32 7 22 12v26L32 57 10 45V19zM10 19l22 12 22-12M32 31v26"/><circle cx="32" cy="19" r="2"/><circle cx="21" cy="38" r="2"/><circle cx="43" cy="38" r="2"/></>,
    none:<><circle cx="32" cy="32" r="23"/><path d="M16 48 48 16"/></>
  };
  return <svg className={`arsenal-symbol arsenal-symbol-${icon}`} viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">{paths[icon]}</svg>;
}
