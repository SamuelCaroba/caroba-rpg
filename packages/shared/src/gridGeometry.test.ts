import { describe,expect,it } from 'vitest';
import { cellsInShape,groupPositions,shapeFromDrag,tokensInArea,visibleAreaFragments,type Token } from './index';

const token=(id:string,x:number,y:number):Token=>({id,roomId:'room',name:id,image:null,color:'#555555',size:1,hp:10,maxHp:10,mana:0,status:'',ownerId:null,x,y,hidden:false,version:0});

describe('geometria de ferramentas do Grid',()=>{
  it('calcula círculo pelo centro e distância arrastada',()=>{
    const circle=shapeFromDrag('circle',{x:2,y:3},{x:5,y:7});
    expect(circle).toEqual({shape:'circle',x:2,y:3,radius:5});
    expect(cellsInShape(circle)).toContainEqual({x:2,y:3});
    expect(cellsInShape(circle)).not.toContainEqual({x:10,y:10});
  });
  it('normaliza retângulo arrastado em qualquer direção e seleciona pelo centro',()=>{
    const rect=shapeFromDrag('rect',{x:5,y:4},{x:1,y:1});
    expect(rect).toEqual({shape:'rect',x:1,y:1,width:4,height:3});
    expect(tokensInArea([token('a',1,1),token('b',4,3),token('c',5,5)],rect)).toEqual(['a','b']);
  });
  it('move grupo em Livre e aplica um único snap ao deslocamento em Combate',()=>{
    const tokens=[token('a',1,2),token('b',4,6)];
    expect(groupPositions(tokens,2.4,-1.6,'free')).toEqual([{tokenId:'a',x:3.4,y:.3999999999999999},{tokenId:'b',x:6.4,y:4.4}]);
    expect(groupPositions(tokens,2.4,-1.6,'combat')).toEqual([{tokenId:'a',x:3,y:0},{tokenId:'b',x:6,y:4}]);
  });
  it('não expõe partes de efeito visual cobertas por fog oculto',()=>{
    const fragments=visibleAreaFragments([{id:'area',roomId:'room',effect:'fire',shape:'rect',x:0,y:0,width:2,height:1}],[{x:0,y:0,level:'hidden'}]);
    expect(fragments.some(part=>part.x===0&&part.y===0)).toBe(false);
    expect(fragments.some(part=>part.x===1&&part.y===0)).toBe(true);
  });
});
