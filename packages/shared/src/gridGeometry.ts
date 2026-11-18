import type { FogCell, GridArea, GridMode, GridShape, Token } from './index';

export function shapeFromDrag(kind:GridShape['shape'],start:{x:number;y:number},end:{x:number;y:number}):GridShape {
  if(kind==='circle')return {shape:'circle',x:start.x,y:start.y,radius:Math.max(0.05,Math.hypot(end.x-start.x,end.y-start.y))};
  return {shape:'rect',x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),width:Math.max(0.05,Math.abs(end.x-start.x)),height:Math.max(0.05,Math.abs(end.y-start.y))};
}
export function shapeBounds(shape:GridShape){return shape.shape==='circle'?{left:shape.x-shape.radius,top:shape.y-shape.radius,right:shape.x+shape.radius,bottom:shape.y+shape.radius}:{left:shape.x,top:shape.y,right:shape.x+shape.width,bottom:shape.y+shape.height};}
export function containsPoint(shape:GridShape,x:number,y:number):boolean {return shape.shape==='circle'?Math.hypot(x-shape.x,y-shape.y)<=shape.radius:x>=shape.x&&x<=shape.x+shape.width&&y>=shape.y&&y<=shape.y+shape.height;}
export function cellsInShape(shape:GridShape):Array<{x:number;y:number}>{
  const bounds=shapeBounds(shape),cells:Array<{x:number;y:number}>=[];
  for(let y=Math.floor(bounds.top);y<=Math.ceil(bounds.bottom);y++)for(let x=Math.floor(bounds.left);x<=Math.ceil(bounds.right);x++)if(containsPoint(shape,x+.5,y+.5))cells.push({x,y});
  return cells;
}
export function areasOverlap(a:GridShape,b:GridShape):boolean {
  const x=shapeBounds(a),y=shapeBounds(b);
  if(x.right<y.left||x.left>y.right||x.bottom<y.top||x.top>y.bottom)return false;
  if(a.shape==='rect'&&b.shape==='rect')return true;
  if(a.shape==='circle'&&b.shape==='circle')return Math.hypot(a.x-b.x,a.y-b.y)<=a.radius+b.radius;
  const circle=a.shape==='circle'?a:b as Extract<GridShape,{shape:'circle'}>,rect=a.shape==='rect'?a:b as Extract<GridShape,{shape:'rect'}>;
  const nearestX=Math.max(rect.x,Math.min(circle.x,rect.x+rect.width)),nearestY=Math.max(rect.y,Math.min(circle.y,rect.y+rect.height));
  return Math.hypot(circle.x-nearestX,circle.y-nearestY)<=circle.radius;
}
export function tokensInArea(tokens:Token[],area:GridShape):string[]{return tokens.filter(token=>containsPoint(area,token.x+token.size/2,token.y+token.size/2)).map(token=>token.id);}
export function groupPositions(tokens:Token[],dx:number,dy:number,mode:GridMode){const shiftX=mode==='combat'?Math.round(dx):dx,shiftY=mode==='combat'?Math.round(dy):dy;return tokens.map(token=>({tokenId:token.id,x:token.x+shiftX,y:token.y+shiftY}));}
export function visibleAreaFragments(areas:GridArea[],fog:FogCell[]):GridArea[]{
  const hidden=new Set(fog.filter(cell=>cell.level==='hidden').map(cell=>`${cell.x},${cell.y}`));
  return areas.flatMap(area=>{const erased=new Set((area.erasedCells??[]).map(cell=>`${cell.x},${cell.y}`));return cellsInShape(area).filter(cell=>!hidden.has(`${cell.x},${cell.y}`)&&!erased.has(`${cell.x},${cell.y}`)).map(cell=>({id:`${area.id}:${cell.x},${cell.y}`,roomId:area.roomId,effect:area.effect,shape:'rect' as const,x:cell.x,y:cell.y,width:1,height:1}));});
}
export function tokenVisual(token:Token):{image:string|null;color:string}{const form=token.forms?.find(item=>item.id===token.activeFormId);return form?{image:form.image,color:form.color}:{image:token.image,color:token.color};}
