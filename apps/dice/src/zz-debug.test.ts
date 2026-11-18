import { describe, expect, it } from 'vitest';
import { DiceLibrary, parseStoredState, type DiceRepository, type DiceState } from '@caroba/dice-core';

class MemoryRepository implements DiceRepository {
  data:DiceState|null=null;
  async load(){return this.data?structuredClone(this.data):null;}
  async update(apply:(current:DiceState|null)=>DiceState){
    return structuredClone(this.data=structuredClone(apply(this.data)));
  }
}

describe('debug parse',()=>{
  it('localiza rejeição',async()=>{
    const library=await DiceLibrary.create(new MemoryRepository());
    library.saveArsenalItem({name:'Ataque',icon:'sword',terms:[{sides:6,quantity:1,modifier:0}]});
    const raw=library.getState() as unknown as Record<string,unknown>;
    expect(()=>parseStoredState(raw)).not.toThrow();
    expect(()=>parseStoredState({...raw,futureField:1})).not.toThrow();
    const favs=raw.favorites as Record<string,unknown>[];
    console.log('FAVKEYS='+JSON.stringify(Object.keys(favs[0])));
    expect(()=>parseStoredState({...raw,favorites:[{...favs[0]}]})).not.toThrow();
    expect(()=>parseStoredState({...raw,favorites:[{...favs[0],extra:true}]})).not.toThrow();
  });
});
