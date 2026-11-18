import { timingSafeEqual } from 'node:crypto';
import { hash, Store } from './db.js';
import type { Actor } from './game.js';

export function sameSecret(value:string,expected:string):boolean {
  const a=Buffer.from(value),b=Buffer.from(expected);
  return a.length===b.length&&timingSafeEqual(a,b);
}

export function isLoopbackAddress(address:string|undefined):boolean {
  return ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(address||'');
}

export function authenticateRoom(store:Store,code:string,credentials:{masterKey?:unknown;sessionToken?:unknown},masterKey:string):Actor {
  const room=store.room(code);if(!room)throw Error('Sala inexistente');
  if(typeof credentials.masterKey==='string'&&sameSecret(credentials.masterKey,masterKey))return {role:'master',player:null,roomId:room.id,name:'Mestre'};
  const player=typeof credentials.sessionToken==='string'?store.playerByToken(credentials.sessionToken):undefined;
  if(!player||player.roomId!==room.id)throw Error('Sessão inválida');
  return {role:'player',player,roomId:room.id,name:player.name};
}

export function authenticateDisplay(store:Store,code:string,token:unknown) {
  const room=store.room(code);
  if(!room||typeof token!=='string'||token.length<40||token.length>100)throw Error('Acesso à Tela da Mesa inválido.');
  const saved=store.roomDisplayTokenHash(room.id);
  if(!saved||!sameSecret(hash(token),saved))throw Error('Acesso à Tela da Mesa inválido.');
  return room;
}
