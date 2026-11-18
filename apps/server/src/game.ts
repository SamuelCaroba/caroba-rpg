import { randomUUID } from 'node:crypto';
import { DiceEngine } from '@caroba/dice-core';
import { areasOverlap, cellKey, cellsInShape, containsCell, containsRect, groupPositions, MAP_PRESETS, presetUrl, sceneBounds, snapToGrid, tokenVisual, visibleAreaFragments, type ClientAction, type GridShape, type Player, type Role, type ServerEvent, type Snapshot } from '@caroba/shared';
import { Store } from './db.js';
import { visibleTokens } from './visibility.js';
import { SheetService } from './sheets.js';

export interface Actor { role: Role; player: Player | null; roomId: string; name: string }
export class Game {
  private dice=new DiceEngine();
  readonly sheets:SheetService;
  constructor(public store: Store, private mapUrl?: (roomId:string,playerId:string)=>string) {this.sheets=new SheetService(store);}
  private validImage(image:string|null|undefined) { return image == null || /^\/uploads\/[a-f0-9-]{36}\.(png|jpg|webp)$/.test(image) || MAP_PRESETS.some(([name])=>image===presetUrl(name)&&!!this.store.db.prepare('SELECT 1 FROM map_assets WHERE image=? AND pixel_width IS NOT NULL').get(image)); }
  private imageReady(image:string|null|undefined){if(!image)return false;const asset=this.store.db.prepare('SELECT pixel_width AS width,pixel_height AS height FROM map_assets WHERE image=?').get(image) as {width:number|null;height:number|null}|undefined;return !!asset?.width&&!!asset?.height;}
  private bounds(roomId:string,sceneId:string){return sceneBounds(this.store.scene(roomId,sceneId)!,this.store.map(roomId,sceneId));}
  private shapeInside(roomId:string,sceneId:string,shape:GridShape){const b=this.bounds(roomId,sceneId);return !b||(shape.shape==='rect'?containsRect(b,shape.x,shape.y,shape.width,shape.height):containsRect(b,shape.x-shape.radius,shape.y-shape.radius,shape.radius*2,shape.radius*2));}
  snapshot(actor: Actor): Snapshot {
    const room = this.store.roomById(actor.roomId); if (!room) throw Error('Sala inexistente');
    const master = actor.role === 'master';
    const scene=master?this.store.gmScene(room.id):this.store.playerScene(actor.player!.id);
    const allTokens = this.store.tokens(room.id,scene.id), allWalls = this.store.walls(room.id,scene.id), allTerrain = this.store.terrain(room.id,scene.id), allFog = this.store.fog(room.id,scene.id),allAreas=this.store.areas(room.id,scene.id);
    const tokens = master ? allTokens : visibleTokens(allTokens,allFog,allWalls,actor.player!.id).map(token=>token.ownerId===actor.player!.id?token:{...token,...tokenVisual(token),forms:[],activeFormId:null});
    const fogMap = new Map(allFog.map(f => [cellKey(f.x,f.y),f.level]));
    const allowed = (x:number,y:number) => fogMap.get(cellKey(x,y)) !== 'hidden';
    return {
      room, scene,...(master?{scenes:this.store.scenes(room.id)}:{}),me:{role:actor.role,playerId:actor.player?.id ?? null,name:actor.name},
      players:this.store.players(room.id).map(player=>master?player:{id:player.id,roomId:player.roomId,name:player.name}), tokens,characters:this.store.characters(room.id).filter(c=>tokens.some(t=>t.id===c.tokenId)),
      walls:master ? allWalls : allWalls.filter(w=>allowed(w.x,w.y)),
      terrain:master ? allTerrain : allTerrain.filter(t=>allowed(t.x,t.y)),effects:master?allAreas:visibleAreaFragments(allAreas,allFog),
      fog:allFog, texts:master ? this.store.texts(room.id,scene.id) : this.store.texts(room.id,scene.id).filter(t=>allowed(t.x,t.y)),
      map:{...this.store.map(room.id,scene.id),image:master ? this.store.map(room.id,scene.id).image : this.store.map(room.id,scene.id).image && this.mapUrl ? this.mapUrl(room.id,actor.player!.id) : null},
      sessionRolls:this.store.sessionRolls(room.id,actor.role,actor.player?.id??null),sheets:this.sheets.views(actor)
    };
  }
  act(actor: Actor, action: ClientAction): ServerEvent | null {
    const room = this.store.roomById(actor.roomId); if (!room) throw Error('Sala inexistente');
    const sceneId=actor.role==='master'?this.store.gmScene(room.id).id:this.store.playerScene(actor.player!.id).id;
    if (action.type === 'snapshot') return null;
    if (action.type === 'ping') {if(!containsCell(this.bounds(room.id,sceneId),action.x,action.y))throw Error('Fora dos limites da cena');return {type:'ping',x:action.x,y:action.y,by:actor.name};}
    if (action.type === 'shareRoll') {
      const result=this.dice.rollTerms(action.terms);
      const roll=this.store.addSessionRoll(room.id,actor.player?.id??null,actor.name,action.scope,result,action.label);
      this.store.revision(room.id);
      return {type:'rollShared',requestId:action.requestId,roll};
    }
    if(action.type==='setSheetValue'){this.sheets.updateValue(actor,action.sheetId,action.fieldId,action.value,action.expectedVersion);return null;}
    if(action.type==='setSheetText'){this.sheets.updateText(actor,action.sheetId,action.text,action.expectedVersion);return null;}
    if (action.type === 'moveToken') {
      const token = this.store.token(action.tokenId);
      if (!token || token.roomId !== room.id) throw Error('Token inexistente nesta sala');
      if(token.sceneId!==sceneId)throw Error('Token fora da cena');
      if (actor.role !== 'master' && token.ownerId !== actor.player?.id) throw Error('Você não controla este token');
      if (actor.role !== 'master' && token.hidden) throw Error('Token oculto');
      if (token.version !== action.expectedVersion) throw Object.assign(Error('Token alterado por outro participante'),{code:'CONFLICT'});
      const position=room.mode==='combat'?snapToGrid(action):{x:action.x,y:action.y};
      if(!containsRect(this.bounds(room.id,sceneId),position.x,position.y,token.size,token.size))throw Error('Token fora dos limites da cena');
      const result = this.store.db.prepare('UPDATE tokens SET x=?,y=?,version=version+1 WHERE id=? AND version=?').run(position.x,position.y,token.id,action.expectedVersion);
      if (!result.changes) throw Object.assign(Error('Token alterado por outro participante'),{code:'CONFLICT'});
      const revision = this.store.revision(room.id);
      return {type:'tokenMoved',tokenId:token.id,x:position.x,y:position.y,version:token.version+1,revision};
    }
    if(action.type==='switchTokenForm'){
      const token=this.store.token(action.tokenId);if(!token||token.roomId!==room.id||token.sceneId!==sceneId)throw Error('Token fora da cena');
      if(actor.role!=='master'&&token.ownerId!==actor.player?.id)throw Error('Você não controla este token');
      if(actor.role!=='master'&&token.hidden)throw Error('Token oculto');
      if(action.formId!==null&&!token.forms?.some(form=>form.id===action.formId))throw Error('Forma inexistente');
      this.store.db.prepare('UPDATE tokens SET active_form_id=?,version=version+1 WHERE id=?').run(action.formId,token.id);
      this.store.revision(room.id);return null;
    }
    if(action.type==='addTokenForm'||action.type==='setOwnTokenSize'){
      const token=this.store.token(action.tokenId);if(!token||token.roomId!==room.id||token.sceneId!==sceneId)throw Error('Token fora da cena');
      if(actor.role!=='master'&&token.ownerId!==actor.player?.id)throw Error('Você não controla este token');
      if(actor.role!=='master'&&token.hidden)throw Error('Token oculto');
      if(action.type==='addTokenForm'){
        if((token.forms??[]).length>=12)throw Error('Máximo de 12 visuais por token');
        if(!this.validImage(action.image))throw Error('Imagem inválida');
        const forms=[...(token.forms??[]),{id:randomUUID(),name:action.name,image:action.image,color:action.color}];
        this.store.db.prepare('UPDATE tokens SET forms=?,version=version+1 WHERE id=?').run(JSON.stringify(forms),token.id);
      }else {if(!containsRect(this.bounds(room.id,sceneId),token.x,token.y,action.size,action.size))throw Error('Token fora dos limites da cena');this.store.db.prepare('UPDATE tokens SET size=?,version=version+1 WHERE id=?').run(action.size,token.id);}
      this.store.revision(room.id);return null;
    }
    if(action.type==='addTokenCondition'||action.type==='removeTokenCondition'||action.type==='setTokenConditionActive'){
      const token=this.store.token(action.tokenId);if(!token||token.roomId!==room.id||token.sceneId!==sceneId)throw Error('Token fora da cena');
      if(actor.role!=='master'&&token.ownerId!==actor.player?.id)throw Error('Você não controla este token');
      if(actor.role!=='master'&&token.hidden)throw Error('Token oculto');
      const conditions=[...(token.conditions??[])];
      if(action.type==='addTokenCondition'){
        if(conditions.length>=30)throw Error('Máximo de 30 condições por token');
        conditions.push({id:randomUUID(),name:action.name,note:action.note,active:true});
      }else{
        const index=conditions.findIndex(item=>item.id===action.conditionId);
        if(index<0)throw Error('Condição inexistente');
        if(action.type==='removeTokenCondition')conditions.splice(index,1);
        else conditions[index]={...conditions[index],active:action.active};
      }
      this.store.db.prepare('UPDATE tokens SET conditions=?,version=version+1 WHERE id=?').run(JSON.stringify(conditions),token.id);
      this.store.revision(room.id);return null;
    }
    if (actor.role !== 'master') throw Error('Ação exclusiva do mestre');
    const d = this.store.db;
    switch (action.type) {
      case 'createScene': {
        const image=action.preset?presetUrl(action.preset):null;
        if(action.preset&&!MAP_PRESETS.some(([name])=>name===action.preset))throw Error('Preset inexistente');
        if(image&&!this.validImage(image))throw Error('Preset indisponível');
        if(action.size==='image'&&!this.imageReady(image))throw Error('Escolha uma imagem para ajustar o tamanho da cena');
        const scene=this.store.createScene(room.id,action.name,action.size??'medium',image,action.customWidth,action.customHeight,action.backgroundColor);if(image)this.store.fitSceneMap(room.id,scene.id);this.store.openScene(room.id,scene.id);break;
      }
      case 'setSceneSize': {this.store.resizeScene(room.id,action.sceneId,action.size,action.reposition??false,action.customWidth,action.customHeight);break;}
      case 'setSceneBackground': this.store.setSceneBackground(room.id,action.sceneId,action.color);break;
      case 'renameScene': this.store.renameScene(room.id,action.sceneId,action.name);break;
      case 'deleteScene': this.store.deleteScene(room.id,action.sceneId);break;
      case 'openScene': this.store.openScene(room.id,action.sceneId);break;
      case 'sendPlayersToScene': {
        const ids=action.playerIds==='all'?this.store.players(room.id).map(player=>player.id):action.playerIds;
        this.store.sendPlayersToScene(room.id,action.sceneId,ids);break;
      }
      case 'setGridMode': {
        if(room.mode===action.mode)return null;
        d.transaction(()=>{
          if(action.mode==='combat'){
            const update=d.prepare('UPDATE tokens SET x=?,y=?,version=version+1 WHERE id=?');
            for(const token of this.store.scenes(room.id).flatMap(scene=>this.store.tokens(room.id,scene.id))){
              const position=snapToGrid(token);
              if(position.x!==token.x||position.y!==token.y)update.run(position.x,position.y,token.id);
            }
          }
          this.store.setMode(room.id,action.mode);
        })();
        return {type:'gridModeChanged',mode:action.mode};
      }
      case 'createToken': {
        if (action.ownerId && !this.store.players(room.id).some(p=>p.id===action.ownerId)) throw Error('Dono fora da sala');
        if(!this.validImage(action.image))throw Error('Imagem inválida');
        const tokenId=randomUUID();
        const position=room.mode==='combat'?snapToGrid(action):{x:action.x,y:action.y};
        if(!containsRect(this.bounds(room.id,sceneId),position.x,position.y,action.size,action.size))throw Error('Token fora dos limites da cena');
        d.prepare('INSERT INTO tokens(id,room_id,scene_id,name,image,color,size,hp,max_hp,mana,status,owner_id,x,y) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
          .run(tokenId,room.id,sceneId,action.name,action.image ?? null,action.color,action.size,10,10,0,'',action.ownerId,position.x,position.y);
        if(action.ownerId)d.prepare('INSERT INTO characters(id,room_id,token_id) VALUES(?,?,?)').run(randomUUID(),room.id,tokenId);
        break;
      }
      case 'createTokens': {
        if(action.ownerId&&!this.store.players(room.id).some(player=>player.id===action.ownerId))throw Error('Dono fora da sala');
        if(!this.validImage(action.image))throw Error('Imagem inválida');
        const occupied=this.store.tokens(room.id).map(token=>({x:token.x,y:token.y,size:token.size}));
        const columns=Math.min(4,Math.max(1,Math.ceil(Math.sqrt(action.quantity))));
        const limit=this.bounds(room.id,sceneId);
        const finiteCandidates=limit?Array.from({length:Math.max(0,Math.floor(limit.bottom-action.size)-Math.ceil(limit.top)+1)},(_,row)=>Math.ceil(limit.top)+row)
          .flatMap(y=>Array.from({length:Math.max(0,Math.floor(limit.right-action.size)-Math.ceil(limit.left)+1)},(_,column)=>({x:Math.ceil(limit.left)+column,y})))
          .sort((a,b)=>(Math.abs(a.x-action.x)+Math.abs(a.y-action.y))-(Math.abs(b.x-action.x)+Math.abs(b.y-action.y))):null;
        d.transaction(()=>{for(let index=0;index<action.quantity;index++){
          let position:{x:number;y:number}|null=null;
          for(let attempt=0;attempt<(finiteCandidates?.length??10000);attempt++){
            const column=attempt%columns,row=Math.floor(attempt/columns),candidate=finiteCandidates?.[attempt]??{x:action.x+column*action.size,y:action.y+row*action.size};
            const target=room.mode==='combat'?snapToGrid(candidate):candidate;
            if(!containsRect(this.bounds(room.id,sceneId),target.x,target.y,action.size,action.size))continue;
            if(!occupied.some(other=>target.x<other.x+other.size&&target.x+action.size>other.x&&target.y<other.y+other.size&&target.y+action.size>other.y)){position=target;break;}
          }
          if(!position)throw Error('Não há espaço para os tokens');
          const tokenId=randomUUID(),name=action.quantity===1?action.name:`${action.name} ${index+1}`;
          d.prepare('INSERT INTO tokens(id,room_id,scene_id,name,image,color,size,hp,max_hp,mana,status,owner_id,x,y,hidden) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
            .run(tokenId,room.id,sceneId,name,action.image,action.color,action.size,10,10,0,'',action.ownerId,position.x,position.y,action.hidden?1:0);
          if(action.ownerId)d.prepare('INSERT INTO characters(id,room_id,token_id) VALUES(?,?,?)').run(randomUUID(),room.id,tokenId);
          occupied.push({...position,size:action.size});
        }})();break;
      }
      case 'moveTokenGroup': {
        const ids=action.members.map(member=>member.tokenId);if(new Set(ids).size!==ids.length)throw Error('Seleção duplicada');
        const tokens=action.members.map(member=>{const token=this.store.token(member.tokenId);if(!token||token.roomId!==room.id||token.sceneId!==sceneId)throw Error('Token fora da cena');if(token.version!==member.expectedVersion)throw Object.assign(Error('Token alterado por outro participante'),{code:'CONFLICT'});return token;});
        const positions=groupPositions(tokens,action.dx,action.dy,room.mode);
        if(positions.some(position=>Math.abs(position.x)>100000||Math.abs(position.y)>100000))throw Error('Destino fora do mapa');
        if(positions.some(position=>!containsRect(this.bounds(room.id,sceneId),position.x,position.y,tokens.find(token=>token.id===position.tokenId)!.size,tokens.find(token=>token.id===position.tokenId)!.size)))throw Error('Grupo fora dos limites da cena');
        d.transaction(()=>{for(const position of positions){const member=action.members.find(item=>item.tokenId===position.tokenId)!;const updated=d.prepare('UPDATE tokens SET x=?,y=?,version=version+1 WHERE id=? AND version=?').run(position.x,position.y,position.tokenId,member.expectedVersion);if(!updated.changes)throw Object.assign(Error('Token alterado por outro participante'),{code:'CONFLICT'});}})();
        break;
      }
      case 'updateTokenForm':case 'removeTokenForm': {
        const token=this.store.token(action.tokenId);if(!token||token.roomId!==room.id||token.sceneId!==sceneId)throw Error('Token fora da cena');
        const forms=[...(token.forms??[])];let activeFormId=token.activeFormId??null;
        const index=forms.findIndex(form=>form.id===action.formId);if(index<0)throw Error('Forma inexistente');
        if(action.type==='removeTokenForm'){forms.splice(index,1);if(activeFormId===action.formId)activeFormId=null;}
        else{if(!this.validImage(action.image))throw Error('Imagem inválida');forms[index]={...forms[index],name:action.name,image:action.image,color:action.color};}
        d.prepare('UPDATE tokens SET forms=?,active_form_id=?,version=version+1 WHERE id=?').run(JSON.stringify(forms),activeFormId,token.id);break;
      }
      case 'updateToken': {
        const token = this.store.token(action.tokenId); if (!token || token.roomId !== room.id || token.sceneId!==sceneId) throw Error('Token fora da cena');
        if (action.patch.ownerId && !this.store.players(room.id).some(p=>p.id===action.patch.ownerId)) throw Error('Dono fora da sala');
        if(!this.validImage(action.patch.image))throw Error('Imagem inválida');
        const next = {...token,...action.patch};
        if(!containsRect(this.bounds(room.id,sceneId),token.x,token.y,next.size,next.size))throw Error('Token fora dos limites da cena');
        d.prepare('UPDATE tokens SET name=?,image=?,color=?,size=?,hp=?,max_hp=?,mana=?,status=?,owner_id=?,hidden=?,version=version+1 WHERE id=?')
          .run(next.name,next.image,next.color,next.size,next.hp,next.maxHp,next.mana,next.status,next.ownerId,next.hidden?1:0,token.id);
        if(next.ownerId)d.prepare('INSERT OR IGNORE INTO characters(id,room_id,token_id) VALUES(?,?,?)').run(randomUUID(),room.id,token.id);
        break;
      }
      case 'setAbilities': {
        const token=this.store.token(action.tokenId);if(!token||token.roomId!==room.id||token.sceneId!==sceneId)throw Error('Token fora da cena');
        d.prepare('INSERT OR IGNORE INTO characters(id,room_id,token_id) VALUES(?,?,?)').run(randomUUID(),room.id,token.id);
        d.prepare('UPDATE characters SET abilities=? WHERE token_id=?').run(JSON.stringify(action.abilities),token.id);
        break;
      }
      case 'deleteToken': case 'duplicateToken': {
        const token = this.store.token(action.tokenId); if (!token || token.roomId !== room.id || token.sceneId!==sceneId) throw Error('Token fora da cena');
        if (action.type === 'deleteToken') d.prepare('DELETE FROM tokens WHERE id=?').run(token.id);
        else {const copyId=randomUUID();if(!containsRect(this.bounds(room.id,sceneId),token.x+1,token.y+1,token.size,token.size))throw Error('Cópia fora dos limites da cena');d.prepare('INSERT INTO tokens(id,room_id,scene_id,name,image,color,size,hp,max_hp,mana,status,owner_id,x,y,hidden,forms,active_form_id,conditions) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
          .run(copyId,room.id,sceneId,`${token.name} cópia`,token.image,token.color,token.size,token.hp,token.maxHp,token.mana,token.status,token.ownerId,token.x+1,token.y+1,token.hidden?1:0,JSON.stringify(token.forms??[]),token.activeFormId??null,JSON.stringify(token.conditions??[]));
          const original=this.store.characters(room.id).find(c=>c.tokenId===token.id);
          if(original)d.prepare('INSERT INTO characters(id,room_id,token_id,abilities) VALUES(?,?,?,?)').run(randomUUID(),room.id,copyId,JSON.stringify(original.abilities));}
        break;
      }
      case 'deleteTokens': {
        if(new Set(action.tokenIds).size!==action.tokenIds.length)throw Error('Seleção duplicada');
        if(action.tokenIds.some(id=>this.store.token(id)?.roomId!==room.id))throw Error('Token fora da sala');
        if(action.tokenIds.some(id=>this.store.token(id)?.sceneId!==sceneId))throw Error('Token fora da cena');
        const remove=d.prepare('DELETE FROM tokens WHERE id=? AND room_id=? AND scene_id=?');
        d.transaction(()=>{for(const id of action.tokenIds)remove.run(id,room.id,sceneId);})();
        break;
      }
      case 'paintTerrain': {
        if(action.cells.some(cell=>!containsCell(this.bounds(room.id,sceneId),cell.x,cell.y)))throw Error('Terreno fora dos limites da cena');
        const stmt=d.prepare('INSERT INTO terrain(room_id,scene_id,x,y,color) VALUES(?,?,?,?,?) ON CONFLICT(scene_id,x,y) DO UPDATE SET color=excluded.color');
        d.transaction(()=>{ for (const c of action.cells) stmt.run(room.id,sceneId,c.x,c.y,action.color); })(); break;
      }
      case 'addGridArea': {
        if(cellsInShape(action.geometry).length>1600)throw Error('Área muito grande');
        if(!this.shapeInside(room.id,sceneId,action.geometry))throw Error('Área fora dos limites da cena');
        const shape=action.geometry;
        d.prepare('INSERT INTO grid_areas(id,room_id,scene_id,effect,shape,x,y,width,height,radius) VALUES(?,?,?,?,?,?,?,?,?,?)').run(randomUUID(),room.id,sceneId,action.effect,shape.shape,shape.x,shape.y,shape.shape==='rect'?shape.width:0,shape.shape==='rect'?shape.height:0,shape.shape==='circle'?shape.radius:0);
        break;
      }
      case 'applyArea': {
        const cells=cellsInShape(action.geometry).filter(cell=>containsCell(this.bounds(room.id,sceneId),cell.x,cell.y));if(cells.length>1600)throw Error('Área muito grande');
        if(!this.shapeInside(room.id,sceneId,action.geometry))throw Error('Área fora dos limites da cena');
        if(action.layer==='fog'){
          if(action.operation==='paint'&&!action.level)throw Error('Visibilidade necessária');
          const level=action.operation==='erase'?'visible':action.level;
          const put=d.prepare('INSERT INTO fog(room_id,scene_id,x,y,level) VALUES(?,?,?,?,?) ON CONFLICT(scene_id,x,y) DO UPDATE SET level=excluded.level'),del=d.prepare('DELETE FROM fog WHERE room_id=? AND scene_id=? AND x=? AND y=?');
          d.transaction(()=>{for(const cell of cells)level==='visible'?del.run(room.id,sceneId,cell.x,cell.y):put.run(room.id,sceneId,cell.x,cell.y,level);})();
        }else{
          if(action.operation!=='erase')throw Error('Use um efeito visual para pintar terreno');
          const covered=new Set(cells.map(cell=>cellKey(cell.x,cell.y)));
          const areas=this.store.areas(room.id,sceneId).filter(area=>areasOverlap(area,action.geometry));
          d.transaction(()=>{const delArea=d.prepare('DELETE FROM grid_areas WHERE id=? AND room_id=? AND scene_id=?'),updateArea=d.prepare('UPDATE grid_areas SET erased_cells=? WHERE id=? AND room_id=? AND scene_id=?'),delCell=d.prepare('DELETE FROM terrain WHERE room_id=? AND scene_id=? AND x=? AND y=?');for(const area of areas){const original=cellsInShape(area),erased=new Set((area.erasedCells??[]).map(cell=>cellKey(cell.x,cell.y)));for(const cell of original)if(covered.has(cellKey(cell.x,cell.y)))erased.add(cellKey(cell.x,cell.y));if(erased.size===0)continue;if(original.every(cell=>erased.has(cellKey(cell.x,cell.y))))delArea.run(area.id,room.id,sceneId);else updateArea.run(JSON.stringify([...erased].map(key=>{const [x,y]=key.split(',').map(Number);return{x,y};})),area.id,room.id,sceneId);}for(const cell of cells)delCell.run(room.id,sceneId,cell.x,cell.y);})();
        }
        break;
      }
      case 'paintFog': {
        if(action.cells.some(cell=>!containsCell(this.bounds(room.id,sceneId),cell.x,cell.y)))throw Error('Fog fora dos limites da cena');
        const put=d.prepare('INSERT INTO fog(room_id,scene_id,x,y,level) VALUES(?,?,?,?,?) ON CONFLICT(scene_id,x,y) DO UPDATE SET level=excluded.level');
        const del=d.prepare('DELETE FROM fog WHERE room_id=? AND scene_id=? AND x=? AND y=?');
        d.transaction(()=>{ for (const c of action.cells) action.level==='visible' ? del.run(room.id,sceneId,c.x,c.y) : put.run(room.id,sceneId,c.x,c.y,action.level); })(); break;
      }
      case 'setWall': {
        if(!containsCell(this.bounds(room.id,sceneId),action.x,action.y))throw Error('Parede fora dos limites da cena');
        if (action.present) d.prepare('INSERT OR IGNORE INTO walls(id,room_id,scene_id,x,y,side) VALUES(?,?,?,?,?,?)').run(randomUUID(),room.id,sceneId,action.x,action.y,action.side);
        else d.prepare('DELETE FROM walls WHERE room_id=? AND scene_id=? AND x=? AND y=? AND side=?').run(room.id,sceneId,action.x,action.y,action.side);
        break;
      }
      case 'addText': if(!containsCell(this.bounds(room.id,sceneId),action.x,action.y))throw Error('Texto fora dos limites da cena');d.prepare('INSERT INTO map_texts(id,room_id,scene_id,x,y,text) VALUES(?,?,?,?,?,?)').run(randomUUID(),room.id,sceneId,action.x,action.y,action.text); break;
      case 'deleteText': d.prepare('DELETE FROM map_texts WHERE id=? AND room_id=? AND scene_id=?').run(action.id,room.id,sceneId); break;
      case 'setMap': if(!this.validImage(action.image))throw Error('Imagem inválida');if(this.store.scene(room.id,sceneId)?.size==='image'&&!this.imageReady(action.image))throw Error('Cena ajustada precisa de imagem válida');if(action.fitToScene&&!this.imageReady(action.image))throw Error('Imagem sem dimensões para preencher a cena');d.transaction(()=>{if(action.image)d.prepare('INSERT OR IGNORE INTO map_assets(image) VALUES(?)').run(action.image);d.prepare('UPDATE scene_maps SET image=?,image_x=?,image_y=?,image_scale=? WHERE scene_id=?').run(action.image,action.imageX,action.imageY,action.imageScale,sceneId);if(action.fitToScene)this.store.fitSceneMap(room.id,sceneId);if(this.store.scene(room.id,sceneId)?.size==='image')this.store.resizeScene(room.id,sceneId,'image',action.reposition??false);})(); break;
      case 'clearMap': {
        if(this.store.scene(room.id,sceneId)?.size==='image')throw Error('Altere o tamanho da cena antes de remover a imagem');
        d.transaction(()=>{
          for (const table of ['tokens','walls','terrain','grid_areas','fog','map_texts']) d.prepare(`DELETE FROM ${table} WHERE room_id=? AND scene_id=?`).run(room.id,sceneId);
          d.prepare('UPDATE scene_maps SET image=NULL,image_x=0,image_y=0,image_scale=1 WHERE scene_id=?').run(sceneId);
        })(); break;
      }
    }
    this.store.revision(room.id);
    return null;
  }
}
