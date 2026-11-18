import { useEffect, useState } from 'react';

export function useDieImage(imageId:string|undefined,load:(id:string)=>Promise<Blob|null>){
  const [url,setUrl]=useState<string|null>(null);
  useEffect(()=>{
    if(!imageId){setUrl(null);return;}
    let active=true,objectUrl:string|null=null;
    load(imageId).then(blob=>{if(!active||!blob)return;objectUrl=URL.createObjectURL(blob);setUrl(objectUrl);}).catch(()=>{if(active)setUrl(null);});
    return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[imageId,load]);
  return url;
}

export async function checkDieImage(file:File):Promise<void>{
  if(file.size>5_000_000)throw Error('Imagem maior que 5 MB.');
  const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const png=bytes.length>=8&&[137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n);
  const jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  const webp=String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP';
  if(!((png&&file.type==='image/png')||(jpeg&&file.type==='image/jpeg')||(webp&&file.type==='image/webp')))throw Error('Use uma imagem PNG, JPG ou WebP válida.');
}
