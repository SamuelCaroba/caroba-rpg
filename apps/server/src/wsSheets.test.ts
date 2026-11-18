import { Store } from './db.js';
import { afterAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import WebSocket from 'ws';
import { addField, addSection, type SheetTemplate } from '@caroba/sheet-core';
import type { ServerEvent } from '@caroba/shared';

const root=resolve(import.meta.dirname,'../../..');
const directory=mkdtempSync(join(tmpdir(),'caroba-ws-sheet-'));
let child:ChildProcess|undefined;
const children:ChildProcess[]=[];
const sockets:WebSocket[]=[];
afterAll(async()=>{for(const socket of sockets)socket.close();for(const process of children)process.kill();await new Promise(resolve=>setTimeout(resolve,100));rmSync(directory,{recursive:true,force:true});});

async function freePort():Promise<number>{return await new Promise((resolvePort,reject)=>{const server=createServer();server.once('error',reject);server.listen(0,'127.0.0.1',()=>{const address=server.address();const port=typeof address==='object'&&address?address.port:0;server.close(()=>resolvePort(port));});});}
async function start(port:number){child=spawn(process.execPath,['node_modules/tsx/dist/cli.mjs','apps/server/src/index.ts'],{cwd:root,env:{...process.env,PORT:String(port),CAROBA_DATA_DIR:directory},stdio:'ignore'});children.push(child);for(let attempt=0;attempt<100;attempt++){try{const response=await fetch(`http://127.0.0.1:${port}/api/info`);if(response.ok)return;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}throw Error('Servidor não iniciou.');}
async function request<T>(port:number,path:string,method='GET',body?:unknown,key?:string):Promise<T>{const response=await fetch(`http://127.0.0.1:${port}${path}`,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(key?{Authorization:`Bearer ${key}`}:{})},body:body?JSON.stringify(body):undefined});const result=await response.json() as T & {error?:string};if(!response.ok)throw Error(result.error||`HTTP ${response.status}`);return result;}
async function socket(port:number,auth:{code:string;masterKey?:string;sessionToken?:string}){
  const ws=new WebSocket(`ws://127.0.0.1:${port}/ws`);sockets.push(ws);
  await new Promise<void>((resolveOpen,reject)=>{ws.once('open',()=>resolveOpen());ws.once('error',reject);});
  const events:ServerEvent[]=[];const listeners=new Set<()=>void>();ws.on('message',raw=>{events.push(JSON.parse(raw.toString()) as ServerEvent);for(const listener of listeners)listener();});
  const next=(predicate:(event:ServerEvent)=>boolean)=>new Promise<ServerEvent>((resolveEvent,reject)=>{const check=()=>{const index=events.findIndex(predicate);if(index<0)return;const [event]=events.splice(index,1);clearTimeout(timer);listeners.delete(check);resolveEvent(event);};const timer=setTimeout(()=>{listeners.delete(check);reject(Error('Evento WebSocket não chegou.'));},5000);listeners.add(check);check();});
  ws.send(JSON.stringify({type:'auth',...auth}));await next(event=>event.type==='snapshot');return {ws,next};
}

describe('sincronização real de fichas por WebSocket',()=>{
  it('salva campo do jogador e envia snapshot atualizado ao GM',async()=>{
    const port=await freePort();await start(port);
    const testStore=new Store(join(directory,'caroba.sqlite')),masterKey=testStore.masterKey();testStore.close();
    const campaign=await request<{id:string}>(port,'/api/campaigns','POST',{name:'Teste'},masterKey);
    await expect(request(port,'/api/sheet-templates','POST',{campaignId:campaign.id,name:'Proibido'})).rejects.toThrow('Acesso do mestre necessário');
    const room=await request<{code:string}>(port,'/api/rooms','POST',{campaignId:campaign.id,name:'Mesa'},masterKey);
    const joined=await request<{player:{id:string};sessionToken:string}>(port,'/api/join','POST',{code:room.code,name:'Ana'});
    let template=await request<SheetTemplate>(port,'/api/sheet-templates','POST',{campaignId:campaign.id,name:'Livre'},masterKey);
    template=addSection(template,'Recursos');template=addField(template,template.sections[0].id,'Energia','number');
    template=await request<SheetTemplate>(port,`/api/sheet-templates/${template.id}`,'PUT',{template,expectedVersion:0},masterKey);
    const sheet=await request<{id:string;version:number}>(port,'/api/character-sheets','POST',{templateId:template.id,name:'Ana',ownerId:joined.player.id},masterKey);
    const gm=await socket(port,{code:room.code,masterKey});const player=await socket(port,{code:room.code,sessionToken:joined.sessionToken});
    const fieldId=template.sections[0].fields[0].id;
    player.ws.send(JSON.stringify({type:'setSheetValue',sheetId:sheet.id,fieldId,value:7,expectedVersion:sheet.version}));
    const event=await gm.next(event=>event.type==='snapshot'&&event.data.sheets.some(view=>view.id===sheet.id&&view.values[fieldId]===7));
    expect(event.type).toBe('snapshot');
    player.ws.close();const reopened=await socket(port,{code:room.code,sessionToken:joined.sessionToken});
    reopened.ws.send(JSON.stringify({type:'snapshot'}));
    const current=await reopened.next(event=>event.type==='snapshot'&&event.data.sheets.some(view=>view.id===sheet.id&&view.values[fieldId]===7));
    expect(current.type).toBe('snapshot');
  },20000);
  it('sincroniza Texto livre e mantém o conteúdo após reconexão',async()=>{
    const port=await freePort();await start(port);
    const testStore=new Store(join(directory,'caroba.sqlite')),masterKey=testStore.masterKey();testStore.close();
    const campaign=await request<{id:string}>(port,'/api/campaigns','POST',{name:'Texto'},masterKey);
    const room=await request<{code:string}>(port,'/api/rooms','POST',{campaignId:campaign.id,name:'Mesa'},masterKey);
    const joined=await request<{player:{id:string};sessionToken:string}>(port,'/api/join','POST',{code:room.code,name:'Ana'});
    const template=await request<SheetTemplate>(port,'/api/sheet-templates','POST',{campaignId:campaign.id,name:'Diário',kind:'freeText'},masterKey);
    expect(template.kind).toBe('freeText');
    const sheet=await request<{id:string;version:number}>(port,'/api/character-sheets','POST',{templateId:template.id,name:'Notas',ownerId:joined.player.id},masterKey);
    const gm=await socket(port,{code:room.code,masterKey});const player=await socket(port,{code:room.code,sessionToken:joined.sessionToken});
    player.ws.send(JSON.stringify({type:'setSheetText',sheetId:sheet.id,text:'Mapa da caverna',expectedVersion:0}));
    const event=await gm.next(event=>event.type==='snapshot'&&event.data.sheets.some(view=>view.id===sheet.id&&view.text==='Mapa da caverna'));
    expect(event.type).toBe('snapshot');
    const edited=await request<{text:string;version:number}>(port,`/api/character-sheets/${sheet.id}/text`,'PUT',{text:'Mapa revisado',expectedVersion:1},masterKey);
    expect(edited.text).toBe('Mapa revisado');
    expect(edited.version).toBe(2);
    player.ws.close();const reopened=await socket(port,{code:room.code,sessionToken:joined.sessionToken});
    reopened.ws.send(JSON.stringify({type:'snapshot'}));
    const current=await reopened.next(event=>event.type==='snapshot'&&event.data.sheets.some(view=>view.id===sheet.id&&view.text==='Mapa revisado'));
    expect(current.type).toBe('snapshot');
  },20000);
});
