import { describe,expect,it } from 'vitest';
import { clampCamera,fitCamera } from './sceneCamera';

const bounds={left:0,top:0,right:24,bottom:18,width:24,height:18};
describe('câmera finita',()=>{
  it('preenche a viewport em portrait, landscape e desktop sem mudar proporção',()=>{
    for(const [width,height] of [[320,640],[640,320],[1280,800]]){
      const view=fitCamera(bounds,width,height);
      expect(view.z).toBeGreaterThan(0);
      expect(bounds.width*64*view.z>=width||bounds.height*64*view.z>=height).toBe(true);
    }
  });
  it('limita o pan e centraliza eixos menores que a viewport',()=>{
    const zoomed={x:-100000,y:100000,z:1};
    expect(clampCamera(zoomed,bounds,320,640)).toMatchObject({x:320-24*64,y:0});
    const fit=fitCamera(bounds,320,640);
    expect(fit.x).toBeGreaterThan(320-24*64*fit.z);
    expect(fit.x).toBeLessThan(0);
    expect(clampCamera({...fit,x:-100000,y:100000},bounds,320,640).x).toBeCloseTo(320-24*64*fit.z);
    expect(clampCamera(zoomed,null,320,640)).toEqual(zoomed);
  });
});

it('Ajustada à imagem impede zoom que abra espaço fora do mapa, nas duas orientações',()=>{
  for(const [width,height] of [[320,640],[360,720],[720,360]]){
    const view=clampCamera({x:100000,y:-100000,z:.001},bounds,width,height,true);
    expect(bounds.width*64*view.z).toBeGreaterThanOrEqual(width);
    expect(bounds.height*64*view.z).toBeGreaterThanOrEqual(height);
    expect(view.x+bounds.left*64*view.z).toBeLessThanOrEqual(0);
    expect(view.y+bounds.top*64*view.z).toBeLessThanOrEqual(0);
    expect(view.x+bounds.right*64*view.z).toBeGreaterThanOrEqual(width);
    expect(view.y+bounds.bottom*64*view.z).toBeGreaterThanOrEqual(height);
  }
});
