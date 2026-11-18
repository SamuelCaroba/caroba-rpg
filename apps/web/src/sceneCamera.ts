import type { SceneBounds } from '@caroba/shared';

export interface Camera {x:number;y:number;z:number}
const CELL=64;
export function clampCamera(view:Camera,bounds:SceneBounds|null,width:number,height:number,cover=false):Camera{
  if(!bounds||width<=0||height<=0)return view;
  if(cover)view={...view,z:Math.max(view.z,width/(bounds.width*CELL),height/(bounds.height*CELL))};
  const unit=CELL*view.z;
  const axis=(start:number,end:number,viewport:number,offset:number)=>{
    const span=(end-start)*unit;
    return (span<=viewport?(viewport-span)/2-start*unit:Math.min(-start*unit,Math.max(viewport-end*unit,offset)))+0;
  };
  return{...view,x:axis(bounds.left,bounds.right,width,view.x),y:axis(bounds.top,bounds.bottom,height,view.y)};
}
export function fitCamera(bounds:SceneBounds|null,width:number,height:number,focus?:{x:number;y:number}):Camera{
  if(!bounds||width<=0||height<=0)return{x:0,y:0,z:1};
  const z=Math.max(.001,Math.min(3.5,Math.max(width/(bounds.width*CELL),height/(bounds.height*CELL))));
  const center=focus??{x:(bounds.left+bounds.right)/2,y:(bounds.top+bounds.bottom)/2};
  return clampCamera({x:width/2-center.x*CELL*z,y:height/2-center.y*CELL*z,z},bounds,width,height);
}
