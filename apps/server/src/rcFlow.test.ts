import { afterAll, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import WebSocket from 'ws';
import sharp from 'sharp';
import { MAP_PRESETS, presetUrl, type ClientAction, type ServerEvent, type Snapshot } from '@caroba/shared';
import { Store } from './db.js';

const root=resolve(import.meta.dirname,'../../..'),directory=mkdtempSync(join(tmpdir(),'caroba-rc-flow-'));
let child:ChildProcess|undefined;const sockets:WebSocket[]=[];
afterAll(async()=>{for(const socket of sockets)socket.terminate();child?.kill();await new Promise(done=>setTimeout(done,150));rmSync(directory,{recursive:true,force:true});});
async function freePort(){return new Promise<number>(done=>{const server=createServer();server.listen(0,'127.0.0.1',()=>{const address=server.address();server.close(()=>done(typeof address==='object'&&address?address.port:0));});});}
async function client(port:number,credentials:{code:string;masterKey?:string;sessionToken?:string}){
  const ws=new WebSocket(`ws://127.0.0.1:${port}/ws`);sockets.push(ws);
  const queue:ServerEvent[]=[],listeners=new Set<()=>void>();
  ws.on('message',raw=>{queue.push(JSON.parse(raw.toString()) as ServerEvent);for(const listener of listeners)listener();});
  const next=(predicate:(event:ServerEvent)=>boolean)=>new Promise<ServerEvent>((done,reject)=>{
    const check=()=>{const index=queue.findIndex(predicate);if(index<0)return;const [event]=queue.splice(index,1);clearTimeout(timer);listeners.delete(check);done(event);};
    const timer=setTimeout(()=>{listeners.delete(check);reject(Error('Evento RC não recebido'));},6000);listeners.add(check);check();
  });
  await new Promise<void>((done,reject)=>{ws.once('open',done);ws.once('error',reject);});
  ws.send(JSON.stringify({type:'auth',...credentials}));const initial=await next(event=>event.type==='snapshot');
  if(initial.type!=='snapshot')throw Error('Snapshot esperado');
  const snapshot=async(predicate:(data:Snapshot)=>boolean)=>{const event=await next(event=>event.type==='snapshot'&&predicate(event.data));if(event.type!=='snapshot')throw Error('Snapshot esperado');return event.data;};
  return {ws,next,snapshot,initial:initial.data,send:(action:ClientAction)=>ws.send(JSON.stringify(action))};
}

it('fluxo real: GM, jogador, presets, cenas privadas, imagens, reconexão e encerramento',async()=>{
  const port=await freePort(),base=`http://127.0.0.1:${port}`;
  child=spawn(process.execPath,['node_modules/tsx/dist/cli.mjs','apps/server/src/index.ts'],{cwd:root,env:{...process.env,PORT:String(port),CAROBA_DATA_DIR:directory},stdio:'ignore'});
  let ready=false;for(let i=0;i<100;i++){try{if((await fetch(base+'/api/info')).ok){ready=true;break;}}catch{}await new Promise(done=>setTimeout(done,100));}expect(ready).toBe(true);
  const store=new Store(join(directory,'caroba.sqlite')),key=store.masterKey();store.close();
  const master={Authorization:`Bearer ${key}`},jsonMaster={...master,'Content-Type':'application/json'};
  const call=(path:string,options:RequestInit={})=>fetch(base+path,options);
  const json=async<T>(response:Response)=>{expect(response.ok).toBe(true);return await response.json() as T;};
  const campaign=await json<{id:string}>(await call('/api/campaigns',{method:'POST',headers:jsonMaster,body:JSON.stringify({name:'RC'})}));
  const room=await json<{code:string}>(await call('/api/rooms',{method:'POST',headers:jsonMaster,body:JSON.stringify({campaignId:campaign.id,name:'RC'})}));
  const joined=await json<{sessionToken:string;player:{id:string}}>(await call('/api/join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:room.code,name:'Ana'})}));
  const playerHeaders={'X-Caroba-Room':room.code,'X-Caroba-Session':joined.sessionToken};
  const gm=await client(port,{code:room.code,masterKey:key}),player=await client(port,{code:room.code,sessionToken:joined.sessionToken});
  const originalScene=gm.initial.scene.id,own=player.initial.tokens.find(token=>token.ownerId===joined.player.id)!;
  expect(own).toBeTruthy();await gm.next(event=>event.type==='presence'&&event.players.some(person=>person.id===joined.player.id));
  player.send({type:'createScene',name:'Proibida'});expect((await player.next(event=>event.type==='error')).type).toBe('error');
  player.send({type:'moveToken',tokenId:own.id,x:3,y:3,expectedVersion:own.version});
  const moved=await gm.snapshot(data=>data.tokens.some(token=>token.id===own.id&&token.x===3));
  expect(moved.tokens.find(token=>token.id===own.id)?.y).toBe(3);
  const presets=await json<{presets:Array<{name:string;available:boolean}>}>(await call('/api/map-presets'));
  expect(presets.presets).toHaveLength(15);expect(presets.presets.filter(preset=>preset.available)).toHaveLength(14);expect(presets.presets.filter(preset=>!preset.available).map(preset=>preset.name)).toEqual(['07_vulcanico.png']);
  for(const [preset] of MAP_PRESETS.slice(0,3)){
    const map=await call(presetUrl(preset),{headers:{Origin:'http://localhost'}});
    expect(map.status).toBe(200);
    expect(map.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost');
    expect(map.headers.get('Content-Type')).toBe('image/png');
    const imageBytes=Buffer.from(await map.arrayBuffer());
    expect(imageBytes.subarray(1,4).toString('ascii')).toBe('PNG');
    gm.send({type:'setMap',image:presetUrl(preset),imageX:0,imageY:0,imageScale:1,fitToScene:true});
    const replaced=await gm.snapshot(data=>data.map.image===presetUrl(preset)&&data.scene.id===originalScene);
    expect(replaced.scenes).toHaveLength(1);
  }
  gm.send({type:'createScene',name:'Privada',size:'image',preset:MAP_PRESETS[3][0]});
  const privateScene=await gm.snapshot(data=>data.scene.name==='Privada');
  expect(privateScene.scene.id).not.toBe(originalScene);
  const stillOriginal=await player.snapshot(data=>data.room.revision>=privateScene.room.revision);
  expect(stillOriginal.scene.id).toBe(originalScene);expect(stillOriginal.scenes).toBeUndefined();
  const bytes=await sharp({create:{width:8,height:8,channels:4,background:'#aabbcc'}}).png().toBuffer();
  const image=await json<{url:string}>(await call('/api/upload',{method:'POST',headers:{...master,'Content-Type':'image/png'},body:bytes}));
  gm.send({type:'createToken',name:'NPC privado',x:2,y:2,color:'#335544',size:1,ownerId:null,image:image.url});
  await gm.snapshot(data=>data.tokens.some(token=>token.name==='NPC privado'));
  expect((await call(image.url,{headers:playerHeaders})).status).toBe(403);expect((await call(image.url)).status).toBe(403);
  player.send({type:'openScene',sceneId:privateScene.scene.id});expect((await player.next(event=>event.type==='error')).type).toBe('error');
  gm.send({type:'sendPlayersToScene',sceneId:privateScene.scene.id,playerIds:[joined.player.id]});
  const arrived=await player.snapshot(data=>data.scene.id===privateScene.scene.id);
  expect(arrived.tokens.some(token=>token.name==='NPC privado')).toBe(true);
  const visibleImage=await call(image.url,{headers:playerHeaders});expect(visibleImage.status).toBe(200);expect(visibleImage.headers.get('Cache-Control')).toBe('private, no-store');
  const preflight=await call(image.url,{method:'OPTIONS',headers:{Origin:'http://localhost','Access-Control-Request-Headers':'x-caroba-session'}});expect(preflight.status).toBe(204);
  const privateNpc=arrived.tokens.find(token=>token.name==='NPC privado')!;
  gm.send({type:'updateToken',tokenId:privateNpc.id,patch:{hidden:true}});await player.snapshot(data=>!data.tokens.some(token=>token.id===privateNpc.id));
  expect((await call(image.url,{headers:playerHeaders})).status).toBe(403);
  const ownImage=await json<{url:string}>(await call(`/api/token-visual-upload?tokenId=${own.id}`,{method:'POST',headers:{...playerHeaders,'Content-Type':'image/png'},body:bytes}));
  player.send({type:'addTokenForm',tokenId:own.id,name:'Alternativa',image:ownImage.url,color:'#778899'});
  const forms=await player.snapshot(data=>!!data.tokens.find(token=>token.id===own.id)?.forms?.length),form=forms.tokens.find(token=>token.id===own.id)!.forms![0];
  expect((await call(ownImage.url,{headers:playerHeaders})).status).toBe(200);expect((await call(ownImage.url)).status).toBe(403);
  player.send({type:'switchTokenForm',tokenId:own.id,formId:form.id});await gm.snapshot(data=>data.tokens.some(token=>token.id===own.id&&token.activeFormId===form.id));
  player.ws.close();const reopened=await client(port,{code:room.code,sessionToken:joined.sessionToken});
  expect(reopened.initial.scene.id).toBe(privateScene.scene.id);expect(reopened.initial.tokens.find(token=>token.id===own.id)?.activeFormId).toBe(form.id);
  expect((await call(`/api/rooms/${room.code}/end`,{method:'POST',headers:playerHeaders})).status).toBe(401);
  expect((await call(`/api/rooms/${room.code}/end`,{method:'POST',headers:master})).status).toBe(200);
  expect((await reopened.next(event=>event.type==='roomClosed')).type).toBe('roomClosed');
},30_000);
