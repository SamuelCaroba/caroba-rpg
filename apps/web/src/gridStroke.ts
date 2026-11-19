// Walk every crossed cell, including diagonal strokes and negative coordinates.
export function* strokeCells(from:{x:number;y:number},to:{x:number;y:number}){
  let x=Math.floor(from.x),y=Math.floor(from.y);
  const endX=Math.floor(to.x),endY=Math.floor(to.y);
  const dx=to.x-from.x,dy=to.y-from.y;
  const stepX=Math.sign(dx),stepY=Math.sign(dy);
  const deltaX=dx===0?Infinity:Math.abs(1/dx),deltaY=dy===0?Infinity:Math.abs(1/dy);
  let nextX=dx===0?Infinity:(stepX>0?x+1-from.x:from.x-x)*deltaX;
  let nextY=dy===0?Infinity:(stepY>0?y+1-from.y:from.y-y)*deltaY;
  yield {x,y};
  while(x!==endX||y!==endY){
    if(nextX<nextY){x+=stepX;nextX+=deltaX;}
    else if(nextY<nextX){y+=stepY;nextY+=deltaY;}
    else{x+=stepX;y+=stepY;nextX+=deltaX;nextY+=deltaY;}
    yield {x,y};
  }
}
