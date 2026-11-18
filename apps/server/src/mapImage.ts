import { createHmac, timingSafeEqual } from 'node:crypto';
import { join, basename } from 'node:path';
import { MAP_PRESETS, presetUrl } from '@caroba/shared';
import sharp from 'sharp';
import { Store } from './db.js';

export class MapImages {
  constructor(private store:Store,private secret:string,private dataDir:string,private presetDir:string=''){}
  private marker(roomId:string,sceneId:string){const map=this.store.map(roomId,sceneId);const fog=this.store.fog(roomId,sceneId);return createHmac('sha256',this.secret).update(JSON.stringify({roomId,sceneId,image:map.image,imageX:map.imageX,imageY:map.imageY,imageScale:map.imageScale,fog})).digest('hex').slice(0,20);}
  url(roomId:string,playerId:string){const scene=this.store.playerScene(playerId);if(scene.roomId!==roomId)throw Error('Jogador fora da sala');return `/api/map/${roomId}/${playerId}/${this.marker(roomId,scene.id)}.png`;}
  valid(roomId:string,playerId:string,marker:string){try{const scene=this.store.playerScene(playerId);if(scene.roomId!==roomId)return false;const a=Buffer.from(marker),b=Buffer.from(this.marker(roomId,scene.id));return a.length===b.length&&timingSafeEqual(a,b);}catch{return false;}}
  async render(roomId:string,sceneId=this.store.gmScene(roomId).id){
    const map=this.store.map(roomId,sceneId);if(!map.image)throw Error('Mapa sem imagem');
    const filename=basename(map.image);
    const preset=MAP_PRESETS.some(([name])=>map.image===presetUrl(name));
    if(!preset&&!/^\/uploads\/[a-f0-9-]{36}\.(png|jpg|webp)$/.test(map.image))throw Error('Imagem inválida');
    const input=preset?join(this.presetDir,filename):join(this.dataDir,'uploads',filename);
    const meta=await sharp(input).metadata();const width=meta.width!,height=meta.height!;
    const pixelPerCell=64/map.imageScale;
    const rectangles=this.store.fog(roomId,sceneId).filter(f=>f.level==='hidden').map(f=>{
      const x=(f.x-map.imageX)*pixelPerCell,y=(f.y-map.imageY)*pixelPerCell;
      return `<rect x="${x}" y="${y}" width="${pixelPerCell+1}" height="${pixelPerCell+1}" fill="#040910"/>`;
    }).join('');
    const overlay=Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${rectangles}</svg>`);
    return sharp(input).composite([{input:overlay}]).png().toBuffer();
  }
}
