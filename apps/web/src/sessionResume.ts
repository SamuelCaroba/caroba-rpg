// Web lifecycle adapter. A future native adapter can call resume/suspend directly.
export function watchSessionResume(options:{socket:()=>WebSocket|null;reconnect:()=>void}){
  let timer:ReturnType<typeof setTimeout>|undefined;
  const suspend=()=>{clearTimeout(timer);timer=undefined;};
  const resume=()=>{
    if(document.visibilityState==='hidden')return;
    suspend();
    const socket=options.socket();if(!socket)return;
    if(socket.readyState===WebSocket.CLOSED){options.reconnect();return;}
    timer=setTimeout(()=>{timer=undefined;if(document.visibilityState!=='hidden'&&options.socket()===socket)options.reconnect();},5000);
    if(socket.readyState===WebSocket.OPEN){try{socket.send(JSON.stringify({type:'snapshot'}));}catch{suspend();options.reconnect();}}
  };
  const visibility=()=>document.visibilityState==='hidden'?suspend():resume();
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('online',resume);
  window.addEventListener('pageshow',resume);
  return {resume,suspend,receivedSnapshot:suspend,dispose(){suspend();document.removeEventListener('visibilitychange',visibility);window.removeEventListener('online',resume);window.removeEventListener('pageshow',resume);}};
}
