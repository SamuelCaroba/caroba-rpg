import type { MapData, Scene, SceneSize } from './index';

export const SCENE_DIMENSIONS:Record<'small'|'medium'|'large',{width:number;height:number}>={
  small:{width:12,height:12},
  medium:{width:24,height:18},
  large:{width:40,height:30}
};

export interface SceneBounds {left:number;top:number;right:number;bottom:number;width:number;height:number}
export function sceneBounds(scene:Pick<Scene,'size'> & Partial<Pick<Scene,'customWidth'|'customHeight'>>,map:MapData):SceneBounds|null {
  if(scene.size==='infinite')return null;
  const dimensions=scene.size==='image'&&map.image&&map.pixelWidth&&map.pixelHeight
    ?{width:map.pixelWidth/64*map.imageScale,height:map.pixelHeight/64*map.imageScale}
    :scene.size==='custom'?{width:scene.customWidth??24,height:scene.customHeight??18}:SCENE_DIMENSIONS[scene.size==='image'?'medium':scene.size];
  const left=scene.size==='image'&&map.image?map.imageX:0;
  const top=scene.size==='image'&&map.image?map.imageY:0;
  return {left,top,right:left+dimensions.width,bottom:top+dimensions.height,...dimensions};
}
export function containsCell(bounds:SceneBounds|null,x:number,y:number):boolean {
  return !bounds||(x>=bounds.left&&y>=bounds.top&&x+1<=bounds.right&&y+1<=bounds.bottom);
}
export function containsRect(bounds:SceneBounds|null,x:number,y:number,width:number,height:number):boolean {
  return !bounds||(x>=bounds.left&&y>=bounds.top&&x+width<=bounds.right&&y+height<=bounds.bottom);
}
export function clampRect(bounds:SceneBounds|null,x:number,y:number,width:number,height:number):{x:number;y:number}{
  if(!bounds)return{x,y};
  return{x:Math.min(Math.max(x,bounds.left),bounds.right-width),y:Math.min(Math.max(y,bounds.top),bounds.bottom-height)};
}
export const SCENE_SIZE_LABELS:Record<SceneSize,string>={small:'Pequena',medium:'Média',large:'Grande',custom:'Personalizada',image:'Ajustada à imagem',infinite:'Infinita'};
export const MAP_PRESETS=[
  ['01_floresta_acampamento.png','Floresta · Acampamento'],
  ['02_ruinas_selva.png','Ruínas na selva'],
  ['03_neve_montanha.png','Neve · Montanha'],
  ['04_pantano.png','Pântano'],
  ['05_caverna_cristalina.png','Caverna cristalina'],
  ['06_deserto_canion.png','Deserto · Cânion'],
  ['07_vulcanico.png','Vulcânico'],
  ['08_porto_costeiro.png','Porto costeiro'],
  ['09_castelo_patio.png','Castelo · Pátio'],
  ['10_cemiterio_capela.png','Cemitério · Capela'],
  ['11_biblioteca_arcana.png','Biblioteca arcana'],
  ['12_laboratorio_alquimia.png','Laboratório de alquimia'],
  ['13_fortaleza_subterranea.png','Fortaleza subterrânea'],
  ['14_masmorra.png','Masmorra'],
  ['15_forja.png','Forja']
] as const;
export const presetUrl=(name:string)=>`/presets/maps/${name}`;
