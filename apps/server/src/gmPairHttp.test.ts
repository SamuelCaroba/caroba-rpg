import { afterAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { networkInterfaces, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root=resolve(import.meta.dirname,'../../..'),directory=mkdtempSync(join(tmpdir(),'caroba-gm-pair-'));
let child:ChildProcess|undefined;
afterAll(async()=>{child?.kill();await new Promise(done=>setTimeout(done,120));rmSync(directory,{recursive:true,force:true});});
async function freePort(){return await new Promise<number>((done,reject)=>{const server=createServer();server.once('error',reject);server.listen(0,'127.0.0.1',()=>{const address=server.address();server.close(()=>done(typeof address==='object'&&address?address.port:0));});});}

describe('autorização GM por credencial em qualquer dispositivo',()=>{
  it('exige código temporário e permite gerenciar campanha e sala após parear',async()=>{
    const port=await freePort(),base=`http://127.0.0.1:${port}`;
    child=spawn(process.execPath,['node_modules/tsx/dist/cli.mjs','apps/server/src/index.ts'],{cwd:root,env:{...process.env,PORT:String(port),CAROBA_DATA_DIR:directory},stdio:['ignore','pipe','pipe']});
    let startup='';child.stdout?.on('data',chunk=>{startup+=chunk.toString();});
    let ready=false;for(let i=0;i<100;i++){try{if((await fetch(base+'/api/info')).ok){ready=true;break;}}catch{}await new Promise(done=>setTimeout(done,100));}
    expect(ready).toBe(true);
    const call=(path:string,options:RequestInit={})=>fetch(base+path,options);
    const info=await (await call('/api/info')).json() as {name:string};
    expect(info).toMatchObject({app:'caroba-rpg',port});
    const publicServers=await (await call('/api/servers')).json() as {servers:Array<{name:string;origin:string}>};
    expect(publicServers.servers[0]).toMatchObject({name:info.name});
    expect(JSON.stringify(publicServers)).not.toMatch(/masterKey|campaign|sessionToken|gmPairing/);
    expect((await call('/api/gm-pair')).status).toBe(403);
    expect((await call('/api/campaigns')).status).toBe(401);
    expect((await call('/api/campaigns',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Sem autorização'})})).status).toBe(401);
    expect((await call('/api/rooms',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({campaignId:'none',name:'Sem autorização'})})).status).toBe(401);
    expect((await call('/api/gm-session')).status).toBe(403);
    const initialCode=startup.match(/dispositivo GM \(10 minutos\): ([A-Z0-9_-]{8})/)?.[1];expect(initialCode).toBeTruthy();
    const initial=await call('/api/gm-pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:initialCode})});expect(initial.status).toBe(200);
    const {masterKey}=await initial.json() as {masterKey:string};
    expect((await call('/api/gm-session',{headers:{Authorization:`Bearer ${masterKey}`}})).status).toBe(200);
    expect((await call('/api/gm-pair',{headers:{Authorization:'Bearer jogador'}})).status).toBe(403);
    const pairedCode=await (await call('/api/gm-pair',{headers:{Authorization:`Bearer ${masterKey}`}})).json() as {code:string};
    expect(pairedCode.code).toMatch(/^[A-Z0-9_-]{8}$/);
    const post=(code:string)=>call('/api/gm-pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});
    expect((await post('INVALIDO')).status).toBe(401);
    const response=await post(pairedCode.code);expect(response.status).toBe(200);
    const mobileKey=(await response.json() as {masterKey:string}).masterKey;
    expect(mobileKey).toBe(masterKey);
    expect((await post(pairedCode.code)).status).toBe(401);
    const headers={Authorization:`Bearer ${mobileKey}`,'Content-Type':'application/json'};
    const campaignResponse=await call('/api/campaigns',{method:'POST',headers,body:JSON.stringify({name:'Ilha'})});expect(campaignResponse.status).toBe(201);
    const campaign=await campaignResponse.json() as {id:string};
    const roomResponse=await call('/api/rooms',{method:'POST',headers,body:JSON.stringify({campaignId:campaign.id,name:'Mesa local'})});expect(roomResponse.status).toBe(201);
    const room=await roomResponse.json() as {code:string};expect(room.code).toMatch(/^\d{4}$/);
    expect((await call(`/api/rooms/${room.code}/end`,{method:'POST'})).status).toBe(401);
    const listing=await (await call('/api/campaigns',{headers})).json() as {rooms:Array<{code:string;active:boolean}>};
    expect(listing.rooms).toContainEqual(expect.objectContaining({code:room.code,active:true}));
    expect((await call(`/api/rooms/${room.code}/end`,{method:'POST',headers})).status).toBe(200);
    const lanAddress=Object.values(networkInterfaces()).flat().find(address=>address?.family==='IPv4'&&!address.internal)?.address;
    if(lanAddress){
      const remoteBase=`http://${lanAddress}:${port}`;
      expect((await fetch(remoteBase+'/api/gm-session')).status).toBe(403);
      expect((await fetch(remoteBase+'/api/gm-pair',{headers})).status).toBe(200);
      expect((await fetch(remoteBase+'/api/campaigns',{headers})).status).toBe(200);
    }
  },30_000);
});
