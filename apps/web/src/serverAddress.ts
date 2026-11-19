import { Capacitor } from '@capacitor/core';

const key='caroba-lan-server';
export const nativeApp=Capacitor.isNativePlatform();

export function normalizeLanAddress(input:string):string {
  const raw=input.trim();
  if(!raw)throw Error('Informe o endereço do PC na rede local.');
  const url=new URL(/^https?:\/\//i.test(raw)?raw:`http://${raw}`);
  const parts=url.hostname.split('.').map(Number);
  const privateIp=parts.length===4&&parts.every(part=>Number.isInteger(part)&&part>=0&&part<=255)&&(
    parts[0]===10||parts[0]===192&&parts[1]===168||parts[0]===172&&parts[1]>=16&&parts[1]<=31
  );
  if(url.protocol!=='http:'||!privateIp||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('Use o IP local do PC, por exemplo 192.168.1.100:4174.');
  const port=url.port||'4174';
  if(!/^\d+$/.test(port)||Number(port)<1||Number(port)>65535)throw Error('Porta inválida.');
  return `http://${url.hostname}:${port}`;
}

export function savedLanAddress():string {return localStorage.getItem(key)||'';}
export function saveLanAddress(value:string):string {const origin=normalizeLanAddress(value);localStorage.setItem(key,origin);return origin;}
export function serverOrigin():string {
  if(!nativeApp)return location.origin;
  const origin=savedLanAddress();
  if(!origin)throw Error('Configure o endereço do PC para entrar na sala.');
  return origin;
}
export function serverUrl(path:string):string {
  if(!nativeApp)return path;
  return new URL(path,serverOrigin()).toString();
}
export function serverFetch(path:string,options?:RequestInit):Promise<Response> {return fetch(serverUrl(path),options);}
const isPresetMap=(path:string):boolean=>path.startsWith('/presets/maps/');

export async function fetchMapImage(path:string,headers:Headers):Promise<Blob> {
  // Presets are public. Without custom headers the Android request needs no CORS preflight.
  const response=await serverFetch(path,isPresetMap(path)?undefined:{headers});
  if(!response.ok)throw Error('Imagem indisponível');
  return response.blob();
}

export function assetUrl(path:string):string {
  return nativeApp&&(/^\/(api|uploads)\//.test(path)||isPresetMap(path))?serverUrl(path):path;
}
