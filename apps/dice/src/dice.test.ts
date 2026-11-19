import { describe, expect, it } from 'vitest';
import { indexedDB as fakeIndexedDB } from 'fake-indexeddb';
import { DiceEngine, DiceLibrary, exportPresetBundle, parseExpression, parsePresetBundle, parseStoredState, type DiceRepository, type DiceState, type RandomSource } from '@caroba/dice-core';
import { IndexedDbDiceRepository } from './storage';

class FixedRandom implements RandomSource {
  private index=0;
  constructor(private values:number[]){}
  uint32(){return this.values[this.index++%this.values.length];}
}
class MemoryRepository implements DiceRepository {
  data:DiceState|null=null;
  saves=0;
  async load(){return this.data?structuredClone(this.data):null;}
  async update(apply:(current:DiceState|null)=>DiceState){
    this.saves++;
    this.data=structuredClone(apply(this.data));
    return structuredClone(this.data);
  }
}
const name=()=>`caroba-test-${crypto.randomUUID()}`;

describe.each(['memória','IndexedDB'])('concorrência no Dice (%s)',kind=>{
  function openLibraries(){
    const db=name(),memory=new MemoryRepository();
    return ()=>DiceLibrary.create(kind==='memória'?memory:new IndexedDbDiceRepository(fakeIndexedDB,db));
  }

  it('preserva uma única entrada por rolagem, inclusive na primeira abertura concorrente',async()=>{
    const open=openLibraries();
    const [first,second]=await Promise.all([open(),open()]);
    expect(first.getState().activePresetId).toBe(second.getState().activePresetId);
    const d4=first.rollExpression('1d4'),d6=second.rollExpression('1d6');
    await Promise.all([first.flush(),second.flush()]);
    await Promise.all([first.flush(),second.flush()]);
    const {history}=(await open()).getState();
    expect(history.map(entry=>entry.id).sort()).toEqual([d4.id,d6.id].sort());
  });

  it('mantém exclusões e aplica o limite salvo às rolagens de uma aba antiga',async()=>{
    const open=openLibraries(),first=await open();
    for(let i=0;i<25;i++)first.rollExpression('1d4');
    await first.flush();
    const second=await open();
    first.clearHistory();
    first.setSettings({historyLimit:20});
    await first.flush();
    const afterClear=Array.from({length:23},()=>second.rollExpression('1d6').id);
    await second.flush();
    expect((await open()).getState().history.map(entry=>entry.id)).toEqual(afterClear.slice(-20).reverse());
    const third=await open();
    second.removeHistory(afterClear.at(-1)!);
    await second.flush();
    const newRoll=third.rollExpression('1d8');
    await third.flush();
    expect((await open()).getState().history.map(entry=>entry.id)).toEqual([newRoll.id,...afterClear.slice(-20,-1).reverse()]);
  });

  it('rejeita edição de preset e Arsenal em conflito e salva a rolagem do mesmo lote',async()=>{
    const open=openLibraries(),first=await open();
    const preset=first.getState().activePresetId;
    const oldFavorite=first.addFavorite('Espada','1d6');
    await first.flush();
    const second=await open();
    first.renamePreset(preset,'Preset salvo');
    first.editFavorite(oldFavorite,'Espada salva','1d8');
    await first.flush();
    second.renamePreset(preset,'Preset antigo');
    second.saveArsenalItem({id:oldFavorite,name:'Espada antiga',icon:'sword',terms:[{sides:20,quantity:1,modifier:0}]});
    const roll=second.rollExpression('1d6');
    await expect(second.flush()).rejects.toThrow('A versão salva foi mantida');
    const saved=(await open()).getState();
    expect(saved.presets.find(p=>p.id===preset)?.name).toBe('Preset salvo');
    expect(saved.favorites[0]).toMatchObject({id:oldFavorite,name:'Espada salva',expression:'1d8'});
    expect(saved.history.map(entry=>entry.id)).toEqual([roll.id]);
    expect(second.getState()).toEqual(saved);
  });

  it('mantém edições em itens diferentes e não recria um favorito removido',async()=>{
    const open=openLibraries(),first=await open();
    const removed=first.addFavorite('Espada','1d6');
    await first.flush();
    const second=await open();
    first.removeFavorite(removed);
    const firstPreset=first.createPreset('Mesa A');
    await first.flush();
    const secondPreset=second.createPreset('Mesa B');
    second.editFavorite(removed,'Espada antiga','1d20');
    await expect(second.flush()).rejects.toThrow('favorito');
    const saved=(await open()).getState();
    expect(saved.presets.map(p=>p.id)).toEqual(expect.arrayContaining([firstPreset,secondPreset]));
    expect(saved.favorites).toEqual([]);
  });
});

describe('DiceEngine e parser',()=>{
  it('d20 fica sempre entre 1 e 20',()=>{const engine=new DiceEngine();for(let i=0;i<500;i++){const face=engine.roll('1d20').rolls[0];expect(face).toBeGreaterThanOrEqual(1);expect(face).toBeLessThanOrEqual(20);}});
  it('d14000 funciona',()=>{const result=new DiceEngine().roll('1d14000');expect(result.sides).toBe(14000);expect(result.rolls[0]).toBeGreaterThanOrEqual(1);expect(result.rolls[0]).toBeLessThanOrEqual(14000);});
  it('soma múltiplos dados',()=>{const result=new DiceEngine(new FixedRandom([0,1,2])).roll('3d6');expect(result.rolls).toEqual([1,2,3]);expect(result.total).toBe(6);});
  it('aceita 100d6 sem limite artificial pequeno',()=>{const result=new DiceEngine(new FixedRandom([0])).roll('100d6');expect(result.rolls).toHaveLength(100);expect(result.total).toBe(100);});
  it('aplica modificador positivo',()=>{expect(new DiceEngine(new FixedRandom([0])).roll('1d20+5').total).toBe(6);});
  it('aplica modificador negativo',()=>{expect(new DiceEngine(new FixedRandom([0])).roll('1d20-1').total).toBe(0);});
  it('aceita total negativo',()=>{expect(new DiceEngine(new FixedRandom([16])).roll('1d100-20').total).toBe(-3);});
  it('rejeita valor fora da faixa para evitar modulo bias',()=>{const result=new DiceEngine(new FixedRandom([4_294_967_295,9])).roll('1d10');expect(result.rolls).toEqual([10]);});
  it('rejeita expressões inválidas sem eval',()=>{for(const value of ['2d6+1d8','2d20kh1','0d6','1d0','1d6++3','1d6;alert(1)','10001d6'])expect(()=>parseExpression(value)).toThrow();});
});
describe('biblioteca e IndexedDB',()=>{
  it('abre o banco versão 1 com estado sem metadados e preserva seus dados ao gravar',async()=>{
    const db=name();
    const seed=await DiceLibrary.create(new MemoryRepository());
    const oldRoll=seed.rollExpression('1d4');
    const oldFavorite=seed.addFavorite('Espada','1d6');
    const legacy=fakeIndexedDB.open(db,1);
    await new Promise<void>((resolve,reject)=>{
      legacy.onupgradeneeded=()=>legacy.result.createObjectStore('state').put(seed.getState(),'main');
      legacy.onsuccess=()=>{legacy.result.close();resolve();};
      legacy.onerror=()=>reject(legacy.error);
    });
    const library=await DiceLibrary.create(new IndexedDbDiceRepository(fakeIndexedDB,db));
    const newRoll=library.rollExpression('1d6');
    await library.flush();
    const saved=await new IndexedDbDiceRepository(fakeIndexedDB,db).load();
    expect(saved?.history.map(entry=>entry.id)).toEqual([newRoll.id,oldRoll.id]);
    expect(saved?.favorites[0]?.id).toBe(oldFavorite);
  });
  it('retoma uma gravação abortada sem perder a ação nem duplicar a rolagem',async()=>{
    const repo=new IndexedDbDiceRepository(fakeIndexedDB,name());
    const library=await DiceLibrary.create(repo);
    const update=repo.update.bind(repo);
    repo.update=apply=>update(current=>{
      apply(current);
      throw Error('Falha de teste');
    });
    const roll=library.rollExpression('1d4');
    await expect(library.flush()).rejects.toThrow('Falha de teste');
    expect((await repo.load())?.history).toEqual([]);
    repo.update=update;
    await library.flush();
    await library.flush();
    expect((await repo.load())?.history.map(entry=>entry.id)).toEqual([roll.id]);
  });
  it('persiste dado customizado e preset após reiniciar',async()=>{
    const db=name(),repo=new IndexedDbDiceRepository(fakeIndexedDB,db),first=await DiceLibrary.create(repo);
    const presetId=first.createPreset('Meu Sistema');first.addDie({sides:14000,name:'Cientista',color:'#abcdef',icon:'star'});await first.flush();
    const reopened=await DiceLibrary.create(new IndexedDbDiceRepository(fakeIndexedDB,db));const state=reopened.getState();
    expect(state.activePresetId).toBe(presetId);expect(state.presets.find(p=>p.id===presetId)?.name).toBe('Meu Sistema');
    const item=state.presets.find(p=>p.id===presetId)!.dice[0];expect(state.definitions.find(d=>d.id===item.definitionId)).toMatchObject({sides:14000,name:'Cientista'});
  });
  it('troca e preserva o preset ativo',async()=>{
    const repo=new MemoryRepository(),library=await DiceLibrary.create(repo),classic=library.getState().activePresetId;
    const next=library.createPreset('Investigação');library.setActivePreset(classic);library.setActivePreset(next);await library.flush();
    expect((await DiceLibrary.create(repo)).getState().activePresetId).toBe(next);
  });
  it('reordena e persiste a ordem',async()=>{
    const repo=new MemoryRepository(),library=await DiceLibrary.create(repo),initial=library.getState().presets[0].dice.map(d=>d.id);
    library.moveItem(initial[0],6);await library.flush();const reopened=await DiceLibrary.create(repo);
    expect(reopened.getState().presets[0].dice.map(d=>d.id)).toEqual([...initial.slice(1),initial[0]]);
  });
  it('remove dado só do preset atual, mantendo definição em outro',async()=>{
    const library=await DiceLibrary.create(new MemoryRepository()),classic=library.getState().activePresetId;
    const original=library.getState().presets[0].dice[0],other=library.createPreset('Cópia',true);
    const copy=library.getState().presets.find(p=>p.id===other)!.dice[0];library.removeItem(copy.id);
    expect(library.getState().presets.find(p=>p.id===other)!.dice).toHaveLength(6);
    library.setActivePreset(classic);expect(library.getState().presets[0].dice.some(d=>d.id===original.id)).toBe(true);
    expect(library.getState().definitions.some(d=>d.id===original.definitionId)).toBe(true);
  });
  it('editar aparência em um preset não altera o tipo nem o outro preset',async()=>{
    const library=await DiceLibrary.create(new MemoryRepository()),first=library.getState().presets[0].dice[0];
    const copyId=library.createPreset('Cópia',true),copy=library.getState().presets.find(p=>p.id===copyId)!.dice[0];
    library.editItem(copy.id,{appearance:'arcane',name:'Evento'});
    library.setActivePreset(library.getState().presets[0].id);
    expect(library.getState().definitions.find(d=>d.id===first.definitionId)?.sides).toBe(4);
    expect(library.getState().definitions.find(d=>d.id===library.getState().presets.find(p=>p.id===copyId)!.dice[0].definitionId)?.sides).toBe(4);
    expect(library.getState().presets.find(p=>p.id===copyId)!.dice[0].appearance).toBe('arcane');
  });
  it('adiciona uma definição existente a outro preset sem copiá-la',async()=>{
    const library=await DiceLibrary.create(new MemoryRepository()),definitionId=library.getState().definitions[0].id;
    const presetId=library.createPreset('Novo');library.addExistingDie(definitionId);
    expect(library.getState().presets.find(p=>p.id===presetId)!.dice[0].definitionId).toBe(definitionId);
    expect(library.getState().definitions).toHaveLength(7);
  });
  it('registra histórico automaticamente e persiste',async()=>{
    const db=name(),library=await DiceLibrary.create(new IndexedDbDiceRepository(fakeIndexedDB,db));
    const item=library.getState().presets[0].dice[0];const rolled=library.rollItem(item.id,4,-20);await library.flush();
    const reopened=await DiceLibrary.create(new IndexedDbDiceRepository(fakeIndexedDB,db));
    expect(reopened.getState().history[0]).toMatchObject({id:rolled.id,expression:'4d4-20',quantity:4});
  });
  it('registra no histórico existente o resultado recebido da mesa',async()=>{
    const repo=new MemoryRepository(),library=await DiceLibrary.create(repo);
    const rolled=new DiceEngine(new FixedRandom([16])).rollTerms([{sides:100,quantity:1,modifier:-20}]);
    const entry=library.recordResult(rolled,'Evento');await library.flush();
    expect(entry.total).toBe(-3);
    expect((await DiceLibrary.create(repo)).getState().history[0]).toMatchObject({id:entry.id,expression:'1d100-20',label:'Evento'});
  });
  it('persiste destinatários novos e continua lendo entradas antigas',async()=>{
    const repo=new IndexedDbDiceRepository(fakeIndexedDB,name());
    const library=await DiceLibrary.create(repo);
    const result=new DiceEngine(new FixedRandom([0])).rollTerms([{sides:20,quantity:1,modifier:2},{sides:6,quantity:2,modifier:-1}]);
    const privateRoll=library.recordResult(result,'Ataque','gm');
    const localRoll=library.rollExpression('1d4');
    await library.flush();
    const saved=(await repo.load())!;
    expect(saved.history).toMatchObject([{id:localRoll.id,scope:'local'},{id:privateRoll.id,scope:'gm',label:'Ataque',expression:'1d20+2 + 2d6-1',total:4}]);
    const {scope,...oldEntry}=saved.history[0];
    expect(parseStoredState({...saved,history:[oldEntry]}).history[0].scope).toBeUndefined();
  });
  it('aplica limite configurável ao histórico',async()=>{
    const library=await DiceLibrary.create(new MemoryRepository());library.setSettings({historyLimit:20});for(let i=0;i<25;i++)library.rollExpression('1d6');
    expect(library.getState().history).toHaveLength(20);
  });
  it('agrupa gravações de rolagens rápidas no IndexedDB',async()=>{
    const repo=new MemoryRepository(),library=await DiceLibrary.create(repo);for(let i=0;i<100;i++)library.rollExpression('1d6');await library.flush();
    expect(repo.saves).toBe(2);expect(repo.data?.history).toHaveLength(100);
  });
  it('repete histórico como uma nova rolagem',async()=>{
    const library=await DiceLibrary.create(new MemoryRepository()),first=library.rollExpression('3d6+12'),second=library.repeatHistory(first.id);
    expect(second.id).not.toBe(first.id);expect(second.expression).toBe('3d6+12');expect(library.getState().history).toHaveLength(2);
  });
  it('favoritos sobrevivem ao reload e podem ser rolados',async()=>{
    const repo=new MemoryRepository(),library=await DiceLibrary.create(repo),id=library.addFavorite('Espada','2d6+4');await library.flush();
    const reopened=await DiceLibrary.create(repo);expect(reopened.rollFavorite(id).expression).toBe('2d6+4');
  });
  it('salva item do Arsenal com ícone e dois dados, rola ambos e repete',async()=>{
    const repo=new MemoryRepository(),library=await DiceLibrary.create(repo);
    const id=library.saveArsenalItem({name:'Ataque',icon:'sword',terms:[{sides:20,quantity:1,modifier:7},{sides:6,quantity:2,modifier:4}]});
    await library.flush();
    const reopened=await DiceLibrary.create(repo),favorite=reopened.getState().favorites.find(item=>item.id===id);
    expect(favorite).toMatchObject({name:'Ataque',icon:'sword',expression:'1d20+7 + 2d6+4'});
    const rolled=reopened.rollFavorite(id);
    expect(rolled.parts?.map(part=>part.rolls.length)).toEqual([1,2]);
    expect(rolled.total).toBe(rolled.rolls.reduce((sum,value)=>sum+value,11));
    const repeated=reopened.repeatHistory(rolled.id);
    expect(repeated.parts?.map(part=>part.sides)).toEqual([20,6]);
    expect(repeated.id).not.toBe(rolled.id);
  });
  it('recupera histórico composto no IndexedDB após reabrir',async()=>{
    const db=name(),first=await DiceLibrary.create(new IndexedDbDiceRepository(fakeIndexedDB,db));
    const id=first.saveArsenalItem({name:'Ataque',icon:'sword',terms:[{sides:20,quantity:1,modifier:7},{sides:6,quantity:2,modifier:4}]});
    first.rollFavorite(id);await first.flush();
    const reopened=await DiceLibrary.create(new IndexedDbDiceRepository(fakeIndexedDB,db));
    expect(reopened.getState().history[0].parts?.map(part=>part.sides)).toEqual([20,6]);
    expect(reopened.repeatHistory(reopened.getState().history[0].id).parts).toHaveLength(2);
  });
  it('edita um item do Arsenal sem alterar favoritos antigos',async()=>{
    const library=await DiceLibrary.create(new MemoryRepository());
    const legacyId=library.addFavorite('Evento','1d100');
    const customId=library.saveArsenalItem({name:'Espada',icon:'shield',terms:[{sides:6,quantity:2,modifier:4}]});
    library.saveArsenalItem({id:customId,name:'Espada longa',icon:'sword',terms:[{sides:20,quantity:1,modifier:5}]});
    expect(library.rollFavorite(legacyId).expression).toBe('1d100');
    expect(library.rollFavorite(customId).expression).toBe('1d20+5');
    expect(library.getState().favorites.find(item=>item.id===customId)?.icon).toBe('sword');
  });
  it('valida termos e ícone do Arsenal na importação',async()=>{
    const source=await DiceLibrary.create(new MemoryRepository());
    source.saveArsenalItem({name:'Ataque',icon:'sword',terms:[{sides:20,quantity:1,modifier:7},{sides:6,quantity:2,modifier:4}]});
    expect(parsePresetBundle(source.exportPresets()).favorites[0].terms).toHaveLength(2);
    const wrong=JSON.parse(source.exportPresets());wrong.favorites[0].terms[0].sides=0;
    expect(()=>parsePresetBundle(JSON.stringify(wrong))).toThrow();
    const mismatched=JSON.parse(source.exportPresets());mismatched.favorites[0].expression='1d6';
    expect(()=>parsePresetBundle(JSON.stringify(mismatched))).toThrow('não corresponde');
  });
  it('importação rejeita JSON inválido, ID duplicado e referência ausente',async()=>{
    const library=await DiceLibrary.create(new MemoryRepository()),valid=JSON.parse(library.exportPresets());
    expect(()=>parsePresetBundle('{')).toThrow('JSON inválido');
    valid.presets[0].dice[0].definitionId=crypto.randomUUID();expect(()=>parsePresetBundle(JSON.stringify(valid))).toThrow('inexistente');
    const duplicate=JSON.parse(library.exportPresets());duplicate.definitions[1].id=duplicate.definitions[0].id;expect(()=>parsePresetBundle(JSON.stringify(duplicate))).toThrow('duplicados');
  });
  it('exporta e importa presets e favoritos sem apagar histórico',async()=>{
    const source=await DiceLibrary.create(new MemoryRepository());source.createPreset('Campanha X');source.addDie({sides:500});source.addFavorite('Evento','1d100');
    const bundle=source.exportPresets(),target=await DiceLibrary.create(new MemoryRepository());target.rollExpression('1d20');target.importPresets(bundle);
    expect(target.getState().presets.some(p=>p.name==='Campanha X')).toBe(true);expect(target.getState().favorites[0].name).toBe('Evento');expect(target.getState().history).toHaveLength(1);
  });
  it('aceita estado com chaves desconhecidas em vez de invalidar o Arsenal',async()=>{
    const library=await DiceLibrary.create(new MemoryRepository());
    library.saveArsenalItem({name:'Ataque',icon:'sword',terms:[{sides:6,quantity:1,modifier:0}]});
    const raw=library.getState() as unknown as Record<string,unknown>;
    const parsed=parseStoredState({...raw,futureField:1,favorites:[{...((raw.favorites as Record<string,unknown>[])[0]),extra:true}]});
    expect(parsed.favorites).toHaveLength(1);
    expect(parsed).not.toHaveProperty('futureField');
  });
  it('rejeita estado local realmente incompatível',()=>{
    expect(()=>parseStoredState({})).toThrow();
    expect(()=>parseStoredState(null)).toThrow();
  });
  it('rejeita abertura travada do IndexedDB em vez de travar a tela',async()=>{
    const hanging={open(){return {};}} as unknown as IDBFactory;
    await expect(new IndexedDbDiceRepository(hanging,'travado',20).load()).rejects.toThrow();
  });
});
