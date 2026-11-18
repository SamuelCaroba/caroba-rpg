import { afterEach,beforeEach,describe,expect,it } from 'vitest';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { presetUrl } from '@caroba/shared';
import { Store } from './db.js';
import { Game,type Actor } from './game.js';

describe('tamanho e conteúdo das cenas',()=>{
  let dir:string,store:Store,game:Game,gm:Actor,player:Actor;
  beforeEach(()=>{dir=mkdtempSync(join(tmpdir(),'caroba-scene-size-'));store=new Store(join(dir,'state.sqlite'));game=new Game(store);const campaign=store.createCampaign('Teste'),room=store.createRoom(campaign.id,'Mesa'),joined=store.join(room.code,'Ana');gm={role:'master',player:null,roomId:room.id,name:'GM'};player={role:'player',player:joined.player,roomId:room.id,name:'Ana'};});
  afterEach(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
  const makeToken=(game:Game,gm:Actor,x:number,y:number)=>game.act(gm,{type:'createToken',name:'Objeto',x,y,color:'#444444',size:1,ownerId:null});
  it('cria Média por padrão, oferece Pequena/Grande/Infinita e persiste tamanho',()=>{
    expect(game.snapshot(gm).scene.size).toBe('medium');
    game.act(gm,{type:'createScene',name:'Pequena',size:'small'});expect(game.snapshot(gm).scene.size).toBe('small');
    game.act(gm,{type:'createScene',name:'Grande',size:'large'});expect(game.snapshot(gm).scene.size).toBe('large');
    game.act(gm,{type:'createScene',name:'Livre',size:'infinite'});expect(game.snapshot(gm).scene.size).toBe('infinite');
    const room=gm.roomId;store.close();store=new Store(join(dir,'state.sqlite'));game=new Game(store);expect(store.gmScene(room).size).toBe('infinite');
  });
  it('servidor rejeita player e escrita fora de cada camada finita',()=>{
    const id=game.snapshot(gm).scene.id;
    expect(()=>game.act(player,{type:'setSceneSize',sceneId:id,size:'small'})).toThrow('mestre');
    game.act(gm,{type:'setSceneSize',sceneId:id,size:'small'});
    expect(()=>makeToken(game,gm,12,2)).toThrow('limites');
    expect(()=>game.act(gm,{type:'paintTerrain',cells:[{x:12,y:0}],color:'#aaaaaa'})).toThrow('limites');
    expect(()=>game.act(gm,{type:'paintFog',cells:[{x:0,y:12}],level:'hidden'})).toThrow('limites');
    expect(()=>game.act(gm,{type:'setWall',x:12,y:0,side:'N',present:true})).toThrow('limites');
    expect(()=>game.act(gm,{type:'addGridArea',effect:'fire',geometry:{shape:'circle',x:11,y:11,radius:2}})).toThrow('limites');
    expect(()=>game.act(gm,{type:'addText',x:12,y:1,text:'Fora'})).toThrow('limites');
    const own=game.snapshot(player).tokens.find(token=>token.ownerId===player.player!.id)!;
    expect(()=>game.act(player,{type:'moveToken',tokenId:own.id,x:12,y:0,expectedVersion:own.version})).toThrow('limites');
  });
  it('salva tamanho personalizado e cor por cena, com permissão apenas para GM',()=>{
    game.act(gm,{type:'createScene',name:'Personalizada',size:'custom',customWidth:33,customHeight:17,backgroundColor:'#514636'});
    const scene=game.snapshot(gm).scene;
    expect(scene).toMatchObject({size:'custom',customWidth:33,customHeight:17,backgroundColor:'#514636'});
    expect(()=>makeToken(game,gm,33,2)).toThrow('limites');
    expect(()=>game.act(player,{type:'setSceneBackground',sceneId:scene.id,color:'#ffffff'})).toThrow('mestre');
    game.act(gm,{type:'setSceneBackground',sceneId:scene.id,color:'#d9d3c1'});
    expect(game.snapshot(gm).scene.backgroundColor).toBe('#d9d3c1');
    const room=gm.roomId;store.close();store=new Store(join(dir,'state.sqlite'));game=new Game(store);
    expect(store.gmScene(room)).toMatchObject({customWidth:33,customHeight:17,backgroundColor:'#d9d3c1'});
  });
  it('redução exige escolha e reposiciona elementos sem apagar',()=>{
    game.act(gm,{type:'setSceneSize',sceneId:game.snapshot(gm).scene.id,size:'large'});
    makeToken(game,gm,35,25);game.act(gm,{type:'paintTerrain',cells:[{x:35,y:25}],color:'#ffffff'});game.act(gm,{type:'addText',x:36,y:25,text:'Marco'});
    const scene=game.snapshot(gm).scene;
    expect(()=>game.act(gm,{type:'setSceneSize',sceneId:scene.id,size:'small'})).toThrow('reposicionar');
    expect(game.snapshot(gm).scene.size).toBe('large');
    game.act(gm,{type:'setSceneSize',sceneId:scene.id,size:'small',reposition:true});
    const snap=game.snapshot(gm);expect(snap.scene.size).toBe('small');expect(snap.tokens.some(token=>token.name==='Objeto'&&token.x<=11&&token.y<=11)).toBe(true);
    expect(snap.terrain).toHaveLength(1);expect(snap.texts).toHaveLength(1);
  });
  it('Ajustada à imagem usa dimensões verificadas e troca imagem na mesma cena',()=>{
    const first='/uploads/123e4567-e89b-12d3-a456-426614174000.png',second='/uploads/123e4567-e89b-12d3-a456-426614174001.png';
    store.db.prepare('INSERT INTO map_assets(image,pixel_width,pixel_height) VALUES(?,?,?)').run(first,640,320);
    store.db.prepare('INSERT INTO map_assets(image,pixel_width,pixel_height) VALUES(?,?,?)').run(second,1280,640);
    game.act(gm,{type:'setMap',image:first,imageX:0,imageY:0,imageScale:1});
    const id=game.snapshot(gm).scene.id;game.act(gm,{type:'setSceneSize',sceneId:id,size:'image',reposition:true});
    expect(game.snapshot(gm).map).toMatchObject({image:first,pixelWidth:640,pixelHeight:320});
    expect(()=>game.act(gm,{type:'setMap',image:second,imageX:0,imageY:0,imageScale:1})).not.toThrow();
    expect(game.snapshot(gm).scene.id).toBe(id);
    expect(game.snapshot(gm).map.pixelWidth).toBe(1280);
    expect(game.snapshot(player).scene.size).toBe('image');
  });
  it('aceita somente preset catalogado e instalado; trocar mapa mantém objetos',()=>{
    const image=presetUrl('01_floresta_acampamento.png');
    expect(()=>game.act(gm,{type:'createScene',name:'Floresta',size:'medium',preset:'01_floresta_acampamento.png'})).toThrow('indisponível');
    store.db.prepare('INSERT INTO map_assets(image,pixel_width,pixel_height) VALUES(?,?,?)').run(image,768,768);
    const before=game.snapshot(gm).scene.id;makeToken(game,gm,4,4);
    game.act(gm,{type:'setMap',image,imageX:0,imageY:0,imageScale:1});
    expect(game.snapshot(gm).scene.id).toBe(before);expect(game.snapshot(gm).tokens.some(token=>token.name==='Objeto')).toBe(true);
    game.act(gm,{type:'createScene',name:'Floresta',size:'image',preset:'01_floresta_acampamento.png'});
    expect(game.snapshot(gm).scene.size).toBe('image');expect(game.snapshot(gm).map.image).toBe(image);
  });
  it('encaixa imagem sem deformar e preenche a cena finita',()=>{
    const image='/uploads/123e4567-e89b-12d3-a456-426614174009.png';
    store.db.prepare('INSERT INTO map_assets(image,pixel_width,pixel_height) VALUES(?,?,?)').run(image,1024,512);
    game.act(gm,{type:'setMap',image,imageX:0,imageY:0,imageScale:1,fitToScene:true});
    expect(game.snapshot(gm).map).toMatchObject({image,imageX:-6,imageY:0,imageScale:2.25});
    game.act(gm,{type:'createScene',name:'Outra',size:'small'});
    expect(game.snapshot(gm).map.image).toBeNull();
  });
});
