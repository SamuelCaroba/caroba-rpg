import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from './db.js';
import { Game, type Actor } from './game.js';
import { ReferenceService } from './references.js';
import { publicDisplaySnapshot } from './display.js';

const pdf=Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\nstartxref\n0\n%%EOF');
const result={expression:'1d20',sides:20,quantity:1,modifier:0,rolls:[17],total:17};

describe('projeção pública da Tela da Mesa',()=>{
  let directory:string,store:Store,references:ReferenceService,game:Game,roomId:string,master:Actor;
  beforeEach(()=>{
    directory=mkdtempSync(join(tmpdir(),'caroba-display-'));store=new Store(join(directory,'state.sqlite'));references=new ReferenceService(store,directory);game=new Game(store);
    const campaign=store.createCampaign('Campanha teste');roomId=store.createRoom(campaign.id,'Mesa teste').id;master={role:'master',player:null,roomId,name:'Mestre'};
  });
  afterEach(()=>{store.close();rmSync(directory,{recursive:true,force:true});});

  it('inclui somente tokens visíveis e reduz cada token aos campos públicos',()=>{
    store.setSceneSize(roomId,store.gmScene(roomId).id,'infinite');
    const room=store.roomById(roomId)!;const player=store.join(room.code,'Sam').player;
    const publicToken=game.act(master,{type:'createToken',name:'Goblin visível',x:4,y:5,color:'#aa3344',size:1,ownerId:null});
    const fogToken=game.act(master,{type:'createToken',name:'Inimigo oculto',x:20,y:20,color:'#aa3344',size:1,ownerId:null});
    const hiddenToken=game.act(master,{type:'createToken',name:'Inimigo escondido',x:30,y:30,color:'#aa3344',size:1,ownerId:null});
    const tokens=store.tokens(roomId);const hidden=tokens.find(token=>token.name==='Inimigo escondido')!;
    store.db.prepare('UPDATE tokens SET hidden=1 WHERE id=?').run(hidden.id);
    store.db.prepare("INSERT INTO fog(room_id,scene_id,x,y,level) VALUES(?,?,?,?,'hidden')").run(roomId,store.gmScene(roomId).id,20,20);
    store.db.prepare('INSERT INTO terrain(room_id,scene_id,x,y,color) VALUES(?,?,?,?,?)').run(roomId,store.gmScene(roomId).id,20,20,'#ff0000');
    const snapshot=publicDisplaySnapshot(store,references,room.code);
    expect(snapshot.content.type).toBe('grid');if(snapshot.content.type!=='grid')return;
    const names=snapshot.content.grid.tokens.map(token=>token.name);
    expect(names).toContain(player.name);expect(names).toContain('Goblin visível');
    expect(names).not.toContain('Inimigo oculto');expect(names).not.toContain('Inimigo escondido');
    const visible=snapshot.content.grid.tokens.find(token=>token.name==='Goblin visível')!;
    expect(Object.keys(visible).sort()).toEqual(['color','id','image','name','size','x','y']);
    expect(snapshot.content.grid.terrain).toEqual([]);
    expect(JSON.stringify(snapshot)).not.toContain('ownerId');expect(JSON.stringify(snapshot)).not.toContain('hp');expect(JSON.stringify(snapshot)).not.toContain('sheets');
    void fogToken;
  });

  it('expõe uma referência somente se for pública e pertencer à campanha da sala',async()=>{
    const campaign=store.campaign(store.roomById(roomId)!.campaignId)!;
    const publicFile=await references.create(campaign.id,{name:'Condições',category:'Regras',visibility:'all',filename:'condicoes.pdf',mime:'application/pdf'},pdf);
    const secret=await references.create(campaign.id,{name:'Notas privadas',category:'Privado',visibility:'gm',filename:'privado.pdf',mime:'application/pdf'},pdf);
    store.updateRoomDisplay(roomId,{mode:'reference',referenceFileId:publicFile.id,page:7,showLastRoll:false});
    let snapshot=publicDisplaySnapshot(store,references,store.roomById(roomId)!.code);
    expect(snapshot.content).toMatchObject({type:'reference',file:{id:publicFile.id,name:'Condições',mimeType:'application/pdf'},page:7});
    expect(Object.keys(snapshot.content.type==='reference'?snapshot.content.file:{}).sort()).toEqual(['hash','id','mimeType','name','version']);
    store.updateRoomDisplay(roomId,{mode:'reference',referenceFileId:secret.id,page:2,showLastRoll:false});
    snapshot=publicDisplaySnapshot(store,references,store.roomById(roomId)!.code);
    expect(snapshot.content).toEqual({type:'neutral'});expect(JSON.stringify(snapshot)).not.toContain('Notas privadas');expect(snapshot.showLastRoll).toBe(false);
    const otherCampaign=store.createCampaign('Outra campanha');const other=await references.create(otherCampaign.id,{name:'Outro material',category:'Mapas',visibility:'all',filename:'outro.pdf',mime:'application/pdf'},pdf);
    store.updateRoomDisplay(roomId,{mode:'reference',referenceFileId:other.id,page:null,showLastRoll:true});
    expect(publicDisplaySnapshot(store,references,store.roomById(roomId)!.code).content).toEqual({type:'neutral'});
  });

  it('mostra apenas a última rolagem da mesa, nunca uma rolagem privada do GM',()=>{
    const room=store.roomById(roomId)!;store.addSessionRoll(roomId,null,'Mestre','table',result,'Ataque');
    store.addSessionRoll(roomId,null,'Mestre','gm',{...result,total:99},'Segredo');
    const snapshot=publicDisplaySnapshot(store,references,room.code);
    expect(snapshot.lastPublicRoll).toMatchObject({by:'Mestre',label:'Ataque',result});
    expect(JSON.stringify(snapshot)).not.toContain('Segredo');
    store.updateRoomDisplay(roomId,{mode:'neutral',referenceFileId:null,page:null,showLastRoll:false});
    expect(publicDisplaySnapshot(store,references,room.code).lastPublicRoll).toBeNull();
  });

  it('troca o conteúdo imediatamente sem copiar estado completo do mestre',()=>{
    const room=store.roomById(roomId)!;
    expect(publicDisplaySnapshot(store,references,room.code).content.type).toBe('grid');
    store.updateRoomDisplay(roomId,{mode:'neutral',referenceFileId:null,page:null,showLastRoll:false});
    expect(publicDisplaySnapshot(store,references,room.code)).toMatchObject({content:{type:'neutral'},showLastRoll:false});
  });
});
