import { expect,it } from 'vitest';
import { strokeCells } from './gridStroke';

it('inclui casas cruzadas na diagonal e em coordenadas negativas',()=>{
  expect([...strokeCells({x:.5,y:.5},{x:2.5,y:1.5})]).toEqual([{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:2,y:1}]);
  expect([...strokeCells({x:0,y:0},{x:-2,y:-2})]).toEqual([{x:0,y:0},{x:-1,y:-1},{x:-2,y:-2}]);
});
