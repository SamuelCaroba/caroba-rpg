import { createHash } from 'node:crypto';
import { cellKey, tokenVisual, visibleAreaFragments, type PublicDisplayContent, type PublicDisplaySnapshot, type RoomDisplaySettings } from '@caroba/shared';
import { Store } from './db.js';
import { ReferenceService } from './references.js';
import { visibleTokens } from './visibility.js';

export function publicDisplaySnapshot(store:Store,references:ReferenceService,roomCode:string):PublicDisplaySnapshot {
  const room=store.room(roomCode);if(!room)throw Error('Sala inexistente.');
  const campaign=store.campaign(room.campaignId);if(!campaign)throw Error('Campanha inexistente.');
  const saved=store.roomDisplay(room.id);
  let settings:RoomDisplaySettings=saved;
  let content:PublicDisplayContent={type:'neutral'};

  if(saved.mode==='grid'){
    const scene=store.displayScene(room.id),allTokens=store.tokens(room.id,scene.id),fog=store.fog(room.id,scene.id),walls=store.walls(room.id,scene.id),fogMap=new Map(fog.map(cell=>[cellKey(cell.x,cell.y),cell.level]));
    const visible=new Map<string,typeof allTokens[number]>();
    for(const player of store.players(room.id).filter(player=>player.sceneId===scene.id))for(const token of visibleTokens(allTokens,fog,walls,player.id))visible.set(token.id,token);
    const tokens=[...visible.values()].filter(token=>!token.hidden&&fogMap.get(cellKey(Math.floor(token.x),Math.floor(token.y)))!=='hidden').map(token=>({id:token.id,name:token.name,...tokenVisual(token),size:token.size,x:token.x,y:token.y}));
    const map=store.map(room.id,scene.id);
    const imageKey=createHash('sha256').update(JSON.stringify({image:map.image,imageX:map.imageX,imageY:map.imageY,imageScale:map.imageScale,fog})).digest('hex').slice(0,24);
    content={type:'grid',grid:{
      sceneSize:scene.size,sceneCustomWidth:scene.customWidth,sceneCustomHeight:scene.customHeight,sceneBackgroundColor:scene.backgroundColor,map:{hasImage:!!map.image,imageX:map.imageX,imageY:map.imageY,imageScale:map.imageScale,imageKey,pixelWidth:map.pixelWidth,pixelHeight:map.pixelHeight},
      tokens,
      walls:walls.filter(wall=>fogMap.get(cellKey(wall.x,wall.y))!=='hidden').map(({x,y,side})=>({x,y,side})),
      terrain:store.terrain(room.id,scene.id).filter(cell=>fogMap.get(cellKey(cell.x,cell.y))!=='hidden'),effects:visibleAreaFragments(store.areas(room.id,scene.id),fog),
      fog,
      texts:store.texts(room.id,scene.id).filter(text=>fogMap.get(cellKey(text.x,text.y))!=='hidden').map(({x,y,text})=>({x,y,text}))
    }};
  }else if(saved.mode==='reference'&&saved.referenceFileId){
    const file=references.file(saved.referenceFileId);
    if(file&&file.campaignId===room.campaignId&&file.visibility==='all')content={type:'reference',file:{id:file.id,name:file.name,mimeType:file.mimeType,version:file.version,hash:file.hash},page:saved.page};
    else settings={...saved,mode:'neutral',referenceFileId:null,page:null};
  }else if(saved.mode==='reference')settings={...saved,mode:'neutral',referenceFileId:null,page:null};

  return {
    room:{code:room.code,name:room.name,mode:room.mode},
    campaignName:campaign.name,
    content,
    showLastRoll:settings.showLastRoll,
    lastPublicRoll:settings.showLastRoll?store.latestPublicRoll(room.id):null
  };
}
