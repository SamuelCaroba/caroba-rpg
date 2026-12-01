import { describe, expect, it } from 'vitest';
import { DiceEngine, DiceLibrary, MAX_QUANTITY, type DiceRepository, type DiceState } from '@caroba/dice-core';
import { compactProgrammedRolls, formatProgrammedRolls, parseProgrammedRolls } from './programRolls';

class MemoryRepository implements DiceRepository {
  data:DiceState|null=null;
  async load(){return this.data?structuredClone(this.data):null;}
  async update(apply:(current:DiceState|null)=>DiceState){
    this.data=structuredClone(apply(this.data));
    return structuredClone(this.data);
  }
}

async function classicDie(sides:number){
  const library=await DiceLibrary.create(new MemoryRepository());
  const item={id:library.addDie({sides})};
  return {library,item};
}

describe('resultados programados na fila',()=>{
  it('lê resultados separados por vírgula, espaço ou linha',()=>{
    expect(parseProgrammedRolls('1, 1, 2',2)).toEqual([1,1,2]);
    expect(parseProgrammedRolls('1 1 2',2)).toEqual([1,1,2]);
    expect(parseProgrammedRolls('1\n1,2;',2)).toEqual([1,1,2]);
  });
  it('repete resultados com NxV',()=>{
    expect(parseProgrammedRolls('3x1 2',6)).toEqual([1,1,1,2]);
    expect(parseProgrammedRolls('2x20',20)).toEqual([20,20]);
  });
  it('recusa valores fora do dado, texto e fila vazia',()=>{
    expect(()=>parseProgrammedRolls('',6)).toThrow();
    expect(()=>parseProgrammedRolls('0',6)).toThrow();
    expect(()=>parseProgrammedRolls('7',6)).toThrow();
    expect(()=>parseProgrammedRolls('1, dois',6)).toThrow();
    expect(()=>parseProgrammedRolls(`1 ${MAX_QUANTITY+1}x1`,6)).toThrow();
  });
  it('formata a fila para reabrir a edição e para o selo do cartão',()=>{
    expect(formatProgrammedRolls([1,1,2])).toBe('1, 1, 2');
    expect(compactProgrammedRolls([1,1,2])).toBe('1, 1, 2');
    expect(compactProgrammedRolls([1,2,3,4])).toBe('1, 2, 3…');
  });
});

describe('DiceLibrary programada',()=>{
  it('entrega a sequência exata e volta ao sorteio quando a fila acaba',async()=>{
    const {library,item}=await classicDie(2);
    library.programRolls(item.id,[1,1,2]);
    expect(library.rollItem(item.id,1,0).rolls).toEqual([1]);
    expect(library.rollItem(item.id,1,0).rolls).toEqual([1]);
    expect(library.rollItem(item.id,1,0).rolls).toEqual([2]);
    expect(library.programmedRolls(item.id)).toEqual([]);
    const random=library.rollItem(item.id,1,0).rolls[0];
    expect(random).toBeGreaterThanOrEqual(1);
    expect(random).toBeLessThanOrEqual(2);
  });
  it('consome vários resultados numa rolagem com quantidade maior que um',async()=>{
    const {library,item}=await classicDie(6);
    library.programRolls(item.id,[1,1,2]);
    expect(library.rollItem(item.id,2,0).rolls).toEqual([1,1]);
    expect(library.programmedRolls(item.id)).toEqual([2]);
    expect(library.rollItem(item.id,1,3).total).toBe(5);
    expect(library.programmedRolls(item.id)).toEqual([]);
  });
  it('aplica o modificador ao total programado',async()=>{
    const {library,item}=await classicDie(20);
    library.programRolls(item.id,[20]);
    expect(library.rollItem(item.id,1,-5).total).toBe(15);
  });
  it('recusa face fora do dado e mantém a fila anterior',async()=>{
    const {library,item}=await classicDie(4);
    library.programRolls(item.id,[1,2]);
    expect(()=>library.programRolls(item.id,[5])).toThrow('1 a 4');
    expect(library.programmedRolls(item.id)).toEqual([1,2]);
  });
  it('não consome a fila quando a rolagem vai para a mesa',async()=>{
    const {library,item}=await classicDie(6);
    library.programRolls(item.id,[1,1,2]);
    library.rollItem(item.id,1,0,false);
    expect(library.programmedRolls(item.id)).toEqual([1,1,2]);
  });
  it('limpa a fila ao remover o dado do preset',async()=>{
    const {library,item}=await classicDie(8);
    library.programRolls(item.id,[8]);
    library.removeItem(item.id);
    expect(library.programmedRolls(item.id)).toEqual([]);
  });
  it('registra no histórico o resultado programado',async()=>{
    const {library,item}=await classicDie(100);
    library.programRolls(item.id,[99]);
    const entry=library.rollItem(item.id,1,0);
    expect(library.getState().history[0]?.id).toBe(entry.id);
    expect(library.getState().history[0]?.rolls).toEqual([99]);
  });
});

describe('DiceEngine com resultados programados',()=>{
  it('usa as faces planejadas antes de sortear o restante',()=>{
    const result=new DiceEngine().rollDice({sides:6,quantity:3,modifier:0},[6,5]);
    expect(result.rolls.slice(0,2)).toEqual([6,5]);
    expect(result.rolls[2]).toBeGreaterThanOrEqual(1);
    expect(result.rolls[2]).toBeLessThanOrEqual(6);
    expect(result.total).toBe(11+result.rolls[2]);
  });
  it('recusa faces fora da faixa ou acima da quantidade',()=>{
    const engine=new DiceEngine();
    expect(()=>engine.rollDice({sides:6,quantity:2,modifier:0},[1,2,3])).toThrow();
    expect(()=>engine.rollDice({sides:6,quantity:2,modifier:0},[0])).toThrow();
    expect(()=>engine.rollDice({sides:6,quantity:2,modifier:0},[7])).toThrow();
  });
});
