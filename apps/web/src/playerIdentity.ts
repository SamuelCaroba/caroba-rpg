import { nativeApp, serverOrigin } from './serverAddress';

// The old Android keys were scoped only by room code. Keep them with the
// previously configured PC so they cannot be sent to another installation.
if(nativeApp&&!localStorage.getItem('caroba-legacy-player-origin')){
  try{
    localStorage.setItem('caroba-legacy-player-origin',serverOrigin());
  }catch{}
}

function roomKey(kind:'name'|'session',code:string):string{
  return nativeApp?`caroba-${kind}:${serverOrigin()}:${code}`:`caroba-${kind}-${code}`;
}

function loadRoomValue(kind:'name'|'session',code:string):string|null{
  if(!code)return null;
  try{
    const key=roomKey(kind,code),value=localStorage.getItem(key);
    if(value||!nativeApp||localStorage.getItem('caroba-legacy-player-origin')!==serverOrigin())return value;
    return localStorage.getItem(`caroba-${kind}-${code}`);
  }catch{return null;}
}

export const playerToken=(code:string)=>loadRoomValue('session',code);
export const savedRoomPlayerName=(code:string)=>loadRoomValue('name',code)??'';
const nameKey=()=>`caroba-player-name:${serverOrigin()}`;
export const savedPlayerName=()=>localStorage.getItem(nameKey())??'';

export function rememberPlayer(code:string,name:string,token:string){
  localStorage.setItem(roomKey('session',code),token);
  localStorage.setItem(roomKey('name',code),name);
  localStorage.setItem(nameKey(),name);
}

export function forgetPlayerToken(code:string){
  localStorage.removeItem(roomKey('session',code));
  if(nativeApp&&localStorage.getItem('caroba-legacy-player-origin')===serverOrigin()){
    localStorage.removeItem(`caroba-session-${code}`);
  }
}
