import { describe,expect,it } from 'vitest';
import { containsCell,containsRect,sceneBounds,SCENE_DIMENSIONS } from './index';

const map={image:null,imageX:0,imageY:0,imageScale:1};
describe('limites de cena compartilhados',()=>{
  it('define três tamanhos finitos e preserva Infinita',()=>{
    expect(SCENE_DIMENSIONS).toEqual({small:{width:12,height:12},medium:{width:24,height:18},large:{width:40,height:30}});
    expect(sceneBounds({size:'infinite'},map)).toBeNull();
    expect(containsRect(sceneBounds({size:'small'},map),11,11,1,1)).toBe(true);
    expect(containsRect(sceneBounds({size:'small'},map),12,11,1,1)).toBe(false);
  });
  it('ajusta à imagem sem distorcer e acompanha posição e escala',()=>{
    const bounds=sceneBounds({size:'image'},{image:'/uploads/mapa.png',imageX:3,imageY:-2,imageScale:1.5,pixelWidth:640,pixelHeight:320});
    expect(bounds).toEqual({left:3,top:-2,right:18,bottom:5.5,width:15,height:7.5});
    expect(containsCell(bounds,17,4)).toBe(true);
    expect(containsCell(bounds,18,4)).toBe(false);
  });
  it('usa largura e altura personalizadas para limitar a cena',()=>{
    const bounds=sceneBounds({size:'custom',customWidth:33,customHeight:17},map);
    expect(bounds).toMatchObject({width:33,height:17,right:33,bottom:17});
    expect(containsCell(bounds,32,16)).toBe(true);
    expect(containsCell(bounds,33,16)).toBe(false);
  });
});
