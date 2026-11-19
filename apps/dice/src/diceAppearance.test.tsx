import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { indexedDB as fakeIndexedDB } from 'fake-indexeddb';
import { DiceLibrary, initialDiceState, parsePresetBundle, parseStoredState } from '@caroba/dice-core';
import { DiceArt } from './DiceArt';
import { DieCard } from './DieCard';
import { appearanceForDie, modelsForDie } from './diceVisualModels';
import { dieColor } from './diceColor';
import { IndexedDbDiceRepository } from './storage';

describe('aparência dos dados',()=>{
  it('mantém números únicos e legíveis acima do acabamento, sem substituir cores salvas',()=>{
    for(const [sides,count] of [[4,3],[6,3],[8,3],[10,3],[12,4],[20,5],[100,6],[600,1]]){
      const markup=renderToStaticMarkup(<DiceArt sides={sides} color="#667788" icon="none" visual={sides===600?'card':'facet'} appearance={sides===600?'generic':'classic'}/>);
      expect(markup.match(/<text\b/g)).toHaveLength(count);
      expect(markup.indexOf('art-material')).toBeLessThan(markup.indexOf('<text'));
      expect(markup).not.toMatch(/<animate|<image\b/);
    }
    const definition={id:'saved',sides:20,name:'d20',color:'#74a9e8',visual:'facet' as const,icon:'none' as const};
    expect(dieColor({id:'die',definitionId:'saved',color:'#aabbcc'},definition)).toBe('#aabbcc');
    expect(dieColor({id:'die',definitionId:'saved'},{...definition,color:'#123456'})).toBe('#123456');
  });
  it('oferece 3D como padrão e mantém opções 2D explícitas',()=>{
    for(const sides of [4,6,8,10,12,20,100]){
      expect(modelsForDie(sides).map(model=>model.id)).toEqual(['3d','classic']);
      expect(renderToStaticMarkup(<DiceArt sides={sides} color="#667788" icon="none" visual="facet"/>)).toContain('die-3d');
      for(const model of modelsForDie(sides)){
        const markup=renderToStaticMarkup(<DiceArt sides={sides} color="#667788" icon="none" visual="facet" appearance={model.id}/>);
        expect(markup).toContain(model.id==='3d'?'die-3d':'die-classic');
        expect(markup).not.toMatch(/art-arcane|art-metallic/);
        expect(markup).not.toContain(`>d${sides}</text>`);
      }
    }
    expect(modelsForDie(600).map(model=>model.id)).toEqual(['3d','generic']);
    const special=renderToStaticMarkup(<DiceArt sides={1500} color="#667788" icon="none" visual="card"/>);
    expect(special).toContain('die-3d');
    expect(special).toContain('>d1500</text>');
    expect(renderToStaticMarkup(<DiceArt sides={600} color="#667788" icon="none" visual="card" appearance="generic"/>)).toContain('d600');
    const genericDefinition={id:'generic',sides:600,name:'d600',color:'#667788',visual:'card' as const,icon:'none' as const};
    const genericItem={id:'saved',definitionId:'generic',appearance:'arcane' as const};
    expect(appearanceForDie(genericItem,genericDefinition)).toBe('generic');
    expect(renderToStaticMarkup(<DieCard item={genericItem} definition={genericDefinition} index={0} reorder={false} dropIndex={null} onRoll={()=>{}} onOptions={()=>{}} onMove={()=>{}} onDropHint={()=>{}}/>)).toContain('die-generic');
  });
  it('salva a escolha 3D, reabre e volta ao 2D sem mudar dado, ordem ou histórico',async()=>{
    const repo=new IndexedDbDiceRepository(fakeIndexedDB,`dice-3d-${crypto.randomUUID()}`);
    const library=await DiceLibrary.create(repo),item=library.getState().presets[0].dice[0];
    library.rollItem(item.id,2,1);
    const before=structuredClone(library.getState());
    library.editItem(item.id,{appearance:'3d'});await library.flush();
    const reopened=await DiceLibrary.create(repo),saved=reopened.getState();
    const definition=saved.definitions.find(d=>d.id===item.definitionId)!;
    expect(appearanceForDie(saved.presets[0].dice[0],definition)).toBe('3d');
    expect(parseStoredState(saved).presets[0].dice[0].appearance).toBe('3d');
    expect(parsePresetBundle(reopened.exportPresets()).presets[0].dice[0].appearance).toBe('3d');
    expect(saved.definitions).toEqual(before.definitions);
    expect(saved.history).toEqual(before.history);
    expect(saved.presets[0].dice.map(d=>d.id)).toEqual(before.presets[0].dice.map(d=>d.id));
    reopened.editItem(item.id,{appearance:'classic'});
    const generic=reopened.addDie({sides:600});
    reopened.editItem(generic,{appearance:'3d'});await reopened.flush();
    const again=(await DiceLibrary.create(repo)).getState();
    expect(appearanceForDie(again.presets[0].dice[0],definition)).toBe('classic');
    const exported=(await DiceLibrary.create(repo)).exportPresets();
    const bundle=parsePresetBundle(exported);
    expect(bundle.presets[0].dice[0].appearance).toBe('classic');
    expect(appearanceForDie(bundle.presets[0].dice[1],bundle.definitions[1])).toBe('3d');
    const imported=await DiceLibrary.create(new IndexedDbDiceRepository(fakeIndexedDB,`dice-import-${crypto.randomUUID()}`));
    imported.importPresets(exported);
    expect(appearanceForDie(imported.getState().presets[0].dice[0],definition)).toBe('classic');
    await imported.flush();
    const genericItem=again.presets[0].dice.find(d=>d.id===generic)!;
    expect(appearanceForDie(genericItem,again.definitions.find(d=>d.id===genericItem.definitionId)!)).toBe('3d');
  });
  it('preserva dados antigos sem modelo e persiste modelo por preset sem mudar a rolagem',async()=>{
    const repo=new IndexedDbDiceRepository(fakeIndexedDB,`dice-appearance-${crypto.randomUUID()}`);
    const library=await DiceLibrary.create(repo),original=library.getState().presets[0].dice[0];
    expect(appearanceForDie(original,library.getState().definitions[0])).toBe('3d');
    library.editItem(original.id,{appearance:'metallic',color:'#aabbcc'});
    const before=library.rollItem(original.id,2,1);await library.flush();
    const reopened=await DiceLibrary.create(repo),state=reopened.getState(),item=state.presets[0].dice[0];
    expect(item).toMatchObject({appearance:'metallic',color:'#aabbcc'});
    const definition=state.definitions.find(def=>def.id===item.definitionId)!;
    expect(appearanceForDie(item,definition)).toBe('classic');
    for(const appearance of ['arcane','metallic','generic'] as const){
      const markup=renderToStaticMarkup(<DieCard item={{...item,appearance}} definition={definition} index={0} reorder={false} dropIndex={null} onRoll={()=>{}} onOptions={()=>{}} onMove={()=>{}} onDropHint={()=>{}}/>);
      expect(markup).toContain('die-classic');
      expect(markup).not.toMatch(/die-arcane|die-metallic|die-generic/);
    }
    expect(state.definitions.find(def=>def.id===item.definitionId)?.sides).toBe(4);
    expect(before.rolls).toHaveLength(2);
    expect(reopened.rollItem(item.id,2,1).expression).toBe('2d4+1');
    expect(parseStoredState(initialDiceState()).presets[0].dice[0].appearance).toBeUndefined();
  });
  it('guarda imagem somente no IndexedDB local e permite voltar ao SVG',async()=>{
    const databaseName=`dice-image-${crypto.randomUUID()}`;
    const repo=new IndexedDbDiceRepository(fakeIndexedDB,databaseName);
    const library=await DiceLibrary.create(repo),item=library.getState().presets[0].dice[0],id=crypto.randomUUID();
    const image=new Blob([new Uint8Array([137,80,78,71])],{type:'image/png'});
    await repo.saveImage(id,image);
    library.editItem(item.id,{imageId:id,appearance:'arcane',color:'#123456'});await library.flush();
    const another=new IndexedDbDiceRepository(fakeIndexedDB,databaseName);
    const reopened=await DiceLibrary.create(another);
    expect(reopened.getState().presets[0].dice[0].imageId).toBe(id);
    expect((await another.loadImage(id))?.size).toBe(4);
    const state=reopened.getState(),definition=state.definitions.find(d=>d.id===item.definitionId)!;
    const defaultColor=dieColor({id:item.id,definitionId:item.definitionId},definition);
    const presetId=state.activePresetId;
    reopened.editItem(item.id,{appearance:'classic',imageId:null,color:defaultColor,visual:'facet'});await reopened.flush();
    const restored=(await DiceLibrary.create(another)).getState();
    expect(restored.presets[0].dice[0]).toMatchObject({appearance:'classic',color:defaultColor,visual:'facet'});
    expect(restored.presets[0].dice[0].imageId).toBeUndefined();
    expect(restored.activePresetId).toBe(presetId);
    expect(restored.definitions.find(d=>d.id===item.definitionId)?.sides).toBe(4);
    await another.deleteImage(id);
    expect(await another.loadImage(id)).toBeNull();
  });
});
