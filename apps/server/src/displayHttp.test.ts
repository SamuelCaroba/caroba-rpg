import { Store } from './db.js';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import WebSocket from 'ws';
import sharp from 'sharp';

const root=resolve(import.meta.dirname,'../../..'),directory=mkdtempSync(join(tmpdir(),'caroba-display-http-'));
let child:ChildProcess|undefined;
let activeStep='';
afterAll(async()=>{child?.kill();await new Promise(done=>setTimeout(done,120));rmSync(directory,{recursive:true,force:true});});
async function freePort(){return await new Promise<number>((resolvePort,reject)=>{const server=createServer();server.once('error',reject);server.listen(0,'127.0.0.1',()=>{const address=server.address();server.close(()=>resolvePort(typeof address==='object'&&address?address.port:0));});});}
async function start(port:number){child=spawn(process.execPath,['node_modules/tsx/dist/cli.mjs','apps/server/src/index.ts'],{cwd:root,env:{...process.env,PORT:String(port),CAROBA_DATA_DIR:directory},stdio:'ignore'});for(let i=0;i<100;i++){try{const response=await fetch(`http://127.0.0.1:${port}/api/info`);if(response.ok)return;}catch{}await new Promise(resolveWait=>setTimeout(resolveWait,100));}throw Error('Servidor não iniciou.');}
function nextMessage(socket:WebSocket):Promise<Record<string,any>>{return new Promise((resolveMessage,reject)=>{const timer=setTimeout(()=>reject(Error(`Tempo esgotado esperando evento da sala: ${activeStep}.`)),5000);socket.once('message',raw=>{clearTimeout(timer);resolveMessage(JSON.parse(raw.toString()));});socket.once('error',error=>{clearTimeout(timer);reject(error);});});}
async function authenticatedSocket(url:string,credentials:Record<string,unknown>){const socket=new WebSocket(url);await new Promise<void>((resolveOpen,reject)=>{socket.once('open',resolveOpen);socket.once('error',reject);});const received=nextMessage(socket);socket.send(JSON.stringify(credentials));return {socket,initial:await received};}
const pdf=Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\nstartxref\n0\n%%EOF');

describe('acesso da Tela da Mesa em rede local',()=>{
  it('filtra conteúdo, abre PDF/imagem, mostra rolagem pública, bloqueia ações e retoma por snapshot',async()=>{
    const port=await freePort(),base=`http://127.0.0.1:${port}`,wsUrl=`ws://127.0.0.1:${port}/ws`;await start(port);
    const call=(path:string,options:RequestInit={})=>fetch(base+path,options);
    const json=async<T>(response:Response)=>{expect(response.ok).toBe(true);return await response.json() as T;};
    const testStore=new Store(join(directory,'caroba.sqlite')),masterKey=testStore.masterKey();testStore.close();const master={Authorization:`Bearer ${masterKey}`},jsonMaster={...master,'Content-Type':'application/json'};
    const campaign=await json<{id:string}>(await call('/api/campaigns',{method:'POST',headers:jsonMaster,body:JSON.stringify({name:'Campanha aberta'})}));
    const otherCampaign=await json<{id:string}>(await call('/api/campaigns',{method:'POST',headers:jsonMaster,body:JSON.stringify({name:'Outra campanha'})}));
    const room=await json<{code:string}>(await call('/api/rooms',{method:'POST',headers:jsonMaster,body:JSON.stringify({campaignId:campaign.id,name:'Mesa pública'})}));
    const otherFile=await json<{id:string}>(await call(`/api/references?${new URLSearchParams({campaignId:otherCampaign.id,name:'Outro mapa',category:'Mapas',visibility:'all',filename:'mapa.pdf'})}`,{method:'POST',headers:{...master,'Content-Type':'application/pdf'},body:pdf}));
    const joined=await json<{sessionToken:string}>(await call('/api/join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:room.code,name:'Samuel'})}));
    const image=await sharp({create:{width:12,height:12,channels:3,background:'#667788'}}).png().toBuffer();
    const uploaded=await json<{url:string}>(await call('/api/upload',{method:'POST',headers:{...master,'Content-Type':'image/png'},body:image}));
    activeStep='autenticação do mestre';const gm=await authenticatedSocket(wsUrl,{type:'auth',code:room.code,masterKey});
    const gmSnapshot=gm.initial as {data:{tokens:Array<{id:string;x:number;y:number}>}};const playerToken=gmSnapshot.data.tokens[0];
    activeStep='token escondido';gm.socket.send(JSON.stringify({type:'updateToken',tokenId:playerToken.id,patch:{hidden:true}}));await nextMessage(gm.socket);
    activeStep='imagem de mapa';gm.socket.send(JSON.stringify({type:'setMap',image:uploaded.url,imageX:0,imageY:0,imageScale:1}));await nextMessage(gm.socket);
    const uploadReference=async(name:string,visibility:'all'|'gm',filename:string,mime:string,bytes:Buffer)=>json<{id:string;mimeType:string}>(await call(`/api/references?${new URLSearchParams({campaignId:campaign.id,name,category:'Material',visibility,filename})}`,{method:'POST',headers:{...master,'Content-Type':mime},body:bytes}));
    const publicPdf=await uploadReference('Condições','all','condicoes.pdf','application/pdf',pdf),privatePdf=await uploadReference('Notas do GM','gm','notas.pdf','application/pdf',pdf),publicImage=await uploadReference('Mapa do Continente','all','continente.png','image/png',image);
    expect((await call(`/api/rooms/${room.code}/display-access`,{method:'POST'})).status).toBe(401);
    const access=await json<{url:string;qr:string}>(await call(`/api/rooms/${room.code}/display-access?ip=localhost`,{method:'POST',headers:master}));
    expect(access.url).toContain(`/display/${room.code}#key=`);expect(access.qr.startsWith('data:image/png;base64,')).toBe(true);
    const token=new URL(access.url).hash.slice('#key='.length);
    const displayHeaders={'X-Caroba-Room':room.code,'X-Caroba-Display':token};
    expect((await call(`/api/display/${room.code}/map`)).status).toBe(403);
    expect((await call(`/api/references/${publicPdf.id}/content`,{headers:displayHeaders})).status).toBe(200);
    expect((await call(`/api/references/${privatePdf.id}/content`,{headers:displayHeaders})).status).toBe(403);
    expect((await call(`/api/references/${otherFile.id}/content`,{headers:displayHeaders})).status).toBe(403);
    expect((await call(`/api/rooms/${room.code}/display`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'grid',showLastRoll:true})})).status).toBe(401);
    const privateSelection=await call(`/api/rooms/${room.code}/display`,{method:'PUT',headers:jsonMaster,body:JSON.stringify({mode:'reference',referenceFileId:privatePdf.id,page:7,showLastRoll:true})});expect(privateSelection.status).toBe(400);
    const crossSelection=await call(`/api/rooms/${room.code}/display`,{method:'PUT',headers:jsonMaster,body:JSON.stringify({mode:'reference',referenceFileId:otherFile.id,page:null,showLastRoll:true})});expect(crossSelection.status).toBe(400);
    await json(await call(`/api/rooms/${room.code}/display`,{method:'PUT',headers:jsonMaster,body:JSON.stringify({mode:'grid',showLastRoll:true})}));
    activeStep='autenticação da Tela da Mesa';const display=await authenticatedSocket(wsUrl,{type:'displayAuth',code:room.code,displayToken:token});
    expect(display.initial.type).toBe('displaySnapshot');expect(display.initial.data.content.type).toBe('grid');expect(display.initial.data.content.grid.tokens).toEqual([]);
    const maskedMap=await call(`/api/display/${room.code}/map`,{headers:{'X-Caroba-Display':token}});expect(maskedMap.status).toBe(200);expect(maskedMap.headers.get('cache-control')).toContain('no-store');
    activeStep='ação proibida da Tela da Mesa';display.socket.send(JSON.stringify({type:'setGridMode',mode:'combat'}));expect((await nextMessage(display.socket)).message).toContain('somente visualizar');
    activeStep='movimento proibido da Tela da Mesa';display.socket.send(JSON.stringify({type:'moveToken',tokenId:playerToken.id,x:100,y:100,expectedVersion:0}));expect((await nextMessage(display.socket)).message).toContain('somente visualizar');
    const confirmToken=nextMessage(gm.socket);gm.socket.send(JSON.stringify({type:'snapshot'}));expect((await confirmToken).data.tokens.find((token:{id:string})=>token.id===playerToken.id)).toMatchObject({x:playerToken.x,y:playerToken.y,hidden:true});
    const campaigns=await json<{rooms:Array<{code:string;mode:string}>}>(await call('/api/campaigns',{headers:master}));expect(campaigns.rooms.find(candidate=>candidate.code===room.code)?.mode).toBe('free');
    activeStep='autenticação do jogador';const player=await authenticatedSocket(wsUrl,{type:'auth',code:room.code,sessionToken:joined.sessionToken});
    const playerMap=(player.initial as {data:{map:{image:string}}}).data.map.image;
    expect(playerMap).toMatch(/^\/api\/map\//);
    expect((await call(playerMap)).status).toBe(401);
    expect((await call(playerMap,{headers:{'X-Caroba-Room':room.code,'X-Caroba-Session':'errada'}})).status).toBe(401);
    expect((await call(playerMap,{headers:{'X-Caroba-Room':room.code,'X-Caroba-Session':joined.sessionToken}})).status).toBe(200);
    expect((await call(uploaded.url)).status).toBe(403);
    expect((await call(uploaded.url,{headers:master})).status).toBe(200);
    const secondJoin=await json<{sessionToken:string}>(await call('/api/join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:room.code,name:'Outro jogador'})}));
    const second=await authenticatedSocket(wsUrl,{type:'auth',code:room.code,sessionToken:secondJoin.sessionToken});
    const seen=new Map([player.socket,gm.socket,second.socket].map(socket=>[socket,[] as Record<string,any>[]]));
    for(const [socket,events] of seen)socket.on('message',raw=>events.push(JSON.parse(raw.toString())));
    const sendRoll=async(scope:'gm'|'table',label:string)=>{
      activeStep=`atualização após rolagem ${scope}`;
      const requestId=crypto.randomUUID(),update=nextMessage(display.socket);
      const terms=scope==='gm'?[{sides:20,quantity:1,modifier:2},{sides:6,quantity:2,modifier:-1}]:[{sides:20,quantity:1,modifier:0}];
      player.socket.send(JSON.stringify({type:'shareRoll',requestId,scope,label,terms}));
      const displayEvent=await update;
      await vi.waitFor(()=>{
        for(const events of seen.values())expect(events.some(event=>event.type==='snapshot')).toBe(true);
        const matching=(socket:WebSocket)=>seen.get(socket)!.filter(event=>event.type==='rollShared'&&event.requestId===requestId);
        expect(matching(player.socket)).toHaveLength(1);
        expect(matching(gm.socket)).toEqual(matching(player.socket));
        expect(matching(second.socket)).toEqual(scope==='gm'?[]:matching(player.socket));
        const {result}=matching(player.socket)[0].roll;
        expect(result.expression).toBe(scope==='gm'?'1d20+2 + 2d6-1':'1d20');
        expect(result.total).toBe(result.rolls.reduce((sum:number,face:number)=>sum+face,scope==='gm'?1:0));
      });
      for(const events of seen.values())events.length=0;
      return displayEvent;
    };
    let publicState=(await sendRoll('gm','Segredo')).data;expect(publicState.lastPublicRoll).toBeNull();expect(JSON.stringify(publicState)).not.toContain('Segredo');
    publicState=(await sendRoll('table','Ataque')).data;expect(publicState.lastPublicRoll).toMatchObject({by:'Samuel',label:'Ataque',result:{expression:'1d20',quantity:1}});
    const rejected=nextMessage(player.socket),requestId=crypto.randomUUID();
    player.socket.send(JSON.stringify({type:'shareRoll',requestId,scope:'table',terms:[{sides:20,quantity:1001,modifier:0}]}));
    expect(await rejected).toMatchObject({type:'rollRejected',requestId});
    second.socket.close();
    const selectDisplay=async(body:unknown,label:string)=>{activeStep=label;const update=nextMessage(display.socket);const response=await call(`/api/rooms/${room.code}/display`,{method:'PUT',headers:jsonMaster,body:JSON.stringify(body)});expect(response.ok).toBe(true);return (await update).data;};
    const pdfView=await selectDisplay({mode:'reference',referenceFileId:publicPdf.id,page:7,showLastRoll:true},'seleção do PDF');expect(pdfView.content).toMatchObject({type:'reference',file:{id:publicPdf.id,mimeType:'application/pdf'},page:7});
    const imageView=await selectDisplay({mode:'reference',referenceFileId:publicImage.id,page:null,showLastRoll:false},'seleção da imagem');expect(imageView.content).toMatchObject({type:'reference',file:{id:publicImage.id,mimeType:'image/png'},page:null});
    const imageContent=await call(`/api/references/${publicImage.id}/content`,{headers:displayHeaders});expect(imageContent.status).toBe(200);expect(imageContent.headers.get('content-type')).toBe('image/png');
    const neutralView=await selectDisplay({mode:'neutral',showLastRoll:false},'seleção neutra');expect(neutralView.content).toEqual({type:'neutral'});expect((await call(`/api/display/${room.code}/map`,{headers:{'X-Caroba-Display':token}})).status).toBe(404);
    display.socket.close();await new Promise<void>(resolveClose=>display.socket.once('close',()=>resolveClose()));
    activeStep='reconexão da Tela da Mesa';const resumed=await authenticatedSocket(wsUrl,{type:'displayAuth',code:room.code,displayToken:token});expect(resumed.initial).toMatchObject({type:'displaySnapshot',data:{content:{type:'neutral'},showLastRoll:false}});
    gm.socket.close();player.socket.close();resumed.socket.close();
  },30000);
});
