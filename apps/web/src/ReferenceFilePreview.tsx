import { useEffect, useRef, useState } from 'react';
import type { ReferenceMime } from '@caroba/shared';

type Props={mimeType:ReferenceMime;name:string;size:number;state:string;loadLocal:()=>Promise<Blob|null>};

export function ReferenceFilePreview({mimeType,name,size,state,loadLocal}:Props){
  const node=useRef<HTMLSpanElement>(null);
  const loader=useRef(loadLocal);
  loader.current=loadLocal;
  const [visible,setVisible]=useState(false);
  const [image,setImage]=useState<string|null>(null);
  const [excerpt,setExcerpt]=useState('');
  useEffect(()=>{
    if(!node.current)return;
    if(typeof IntersectionObserver==='undefined'){setVisible(true);return;}
    const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){setVisible(true);observer.disconnect();}});
    observer.observe(node.current);return()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    if(!visible||mimeType==='application/pdf')return;
    let cancelled=false,url:string|null=null;
    void loader.current().then(async blob=>{
      if(!blob||cancelled)return;
      if(mimeType==='text/markdown'){const value=await blob.slice(0,220).text();if(!cancelled)setExcerpt(value.replace(/[#*`>_\[\]()]/g,' ').replace(/\s+/g,' ').trim().slice(0,90));}
      else {url=URL.createObjectURL(blob);if(!cancelled)setImage(url);}
    }).catch(()=>{});
    return()=>{cancelled=true;if(url)URL.revokeObjectURL(url);};
  },[visible,mimeType]);
  return <span className="reference-preview-row" ref={node}><span className="reference-preview">{image?<img src={image} loading="lazy" alt=""/>:<span className="reference-file-icon">{mimeType==='application/pdf'?'PDF':mimeType==='text/markdown'?'MD':'IMG'}</span>}</span><span className="reference-file-copy"><strong>{name}</strong><small>{Math.max(1,Math.ceil(size/1024))} KB · {state}</small>{excerpt&&<small className="reference-preview-excerpt">{excerpt}</small>}</span></span>;
}
