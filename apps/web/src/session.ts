import type { GridMode, Role, Snapshot } from '@caroba/shared';

export interface SessionState {
  user: {name:string;playerId:string|null}|null;
  roomId: string|null;
  role: Role|null;
  code: string|null;
  connected: boolean;
  mode: GridMode|null;
}

export function sessionState(snapshot:Snapshot|null,connected:boolean):SessionState {
  return {
    user:snapshot?{name:snapshot.me.name,playerId:snapshot.me.playerId}:null,
    roomId:snapshot?.room.id??null,
    role:snapshot?.me.role??null,
    code:snapshot?.room.code??null,
    connected:!!snapshot&&connected,
    mode:snapshot?.room.mode??null
  };
}

// A troca futura do transporte não afeta o protocolo nem o estado da sessão.
export function localSessionSocket(origin:string):WebSocket {
  const url=new URL('/ws',origin);
  url.protocol=url.protocol==='https:'?'wss:':'ws:';
  return new WebSocket(url);
}
