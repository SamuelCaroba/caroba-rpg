import { describe, expect, it } from 'vitest';
import type { SessionRoll } from '@caroba/shared';
import { canReceiveRoll } from './rollAudience';

const roll:SessionRoll={id:'r',roomId:'a',playerId:'p1',by:'Ana',scope:'gm',createdAt:1,result:{expression:'1d20',sides:20,quantity:1,modifier:0,rolls:[12],total:12}};
const actor=(roomId:string,role:'player'|'master',playerId:string|null)=>({roomId,role,name:'Teste',player:playerId?{id:playerId,roomId,name:'Teste'}:null});

describe('distribuição de rolagens da sala',()=>{
  it('rolagem privada chega somente ao GM e ao próprio jogador',()=>{
    expect(canReceiveRoll(roll,actor('a','master',null))).toBe(true);
    expect(canReceiveRoll(roll,actor('a','player','p1'))).toBe(true);
    expect(canReceiveRoll(roll,actor('a','player','p2'))).toBe(false);
    expect(canReceiveRoll(roll,actor('b','master',null))).toBe(false);
  });
  it('rolagem pública chega a todos na mesma sala',()=>{
    expect(canReceiveRoll({...roll,scope:'table'},actor('a','player','p2'))).toBe(true);
    expect(canReceiveRoll({...roll,scope:'table'},actor('b','player','p2'))).toBe(false);
  });
});
