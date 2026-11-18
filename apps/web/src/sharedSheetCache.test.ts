import { describe, expect, it } from 'vitest';
import { indexedDB as fakeIndexedDB } from 'fake-indexeddb';
import { addField, addSection, createCharacterSheet, createTemplate, projectSheet } from '@caroba/sheet-core';
import { IndexedDbSharedSheetStorage, addSharedEdit, emptySharedCache, markSharedSent, overlayShared, reconcileShared, resolveSharedConflict, type SharedSheetCache } from './sharedSheetCache';

const fixture=()=>{
  const template=createTemplate('campanha','Diário','freeText');
  const sheet=createCharacterSheet(template,'Notas','dono');
  const view=projectSheet(sheet,template,'owner',null)!;
  return {template,view};
};
describe('cópia local de ficha compartilhada',()=>{
  it('abre e edita sem servidor, mantém pendência ao recarregar e sincroniza depois',async()=>{
    const {template,view}=fixture(),name=`shared-sheet-${crypto.randomUUID()}`,key='sala:token';
    const storage=new IndexedDbSharedSheetStorage(fakeIndexedDB,name);
    let cache:SharedSheetCache={...emptySharedCache(),templates:[template],views:[view],playerId:'dono'};
    cache=addSharedEdit(cache,view,'text',null,'Anotação offline');
    await storage.save(key,cache);
    const restored=await new IndexedDbSharedSheetStorage(fakeIndexedDB,name).load(key);
    expect(overlayShared(restored.views,restored.edits)[0].text).toBe('Anotação offline');
    expect(restored.edits[0].status).toBe('pending');
    const confirmed={...view,text:'Anotação offline',version:1};
    expect(reconcileShared(restored,[confirmed]).edits).toHaveLength(0);
  });
  it('não sobrescreve divergência e exige escolha explícita',()=>{
    const {view}=fixture();let cache:SharedSheetCache={...emptySharedCache(),views:[view],playerId:'dono'};
    cache=addSharedEdit(cache,view,'text',null,'Minha versão');
    const server={...view,text:'Versão da mesa',version:1};
    const conflict=reconcileShared(cache,[server]);
    expect(conflict.edits[0].status).toBe('conflict');
    expect(conflict.edits[0].next).toBe('Minha versão');
    expect(resolveSharedConflict(conflict,`${view.id}:text`,'server').edits).toHaveLength(0);
    const mine=resolveSharedConflict(conflict,`${view.id}:text`,'local');
    expect(mine.edits[0].status).toBe('pending');
    expect(mine.edits[0].base).toBe('Versão da mesa');
  });
  it('separa cópias por identidade local',async()=>{
    const {view}=fixture(),storage=new IndexedDbSharedSheetStorage(fakeIndexedDB,`shared-sheet-${crypto.randomUUID()}`);
    await storage.save('sala:ana',{...emptySharedCache(),views:[view]});
    expect((await storage.load('sala:beto')).views).toHaveLength(0);
  });
  it('mantém edição estruturada pendente quando outro campo mudou no servidor',()=>{
    let template=createTemplate('campanha','Herói');template=addSection(template,'Atributos');
    template=addField(template,template.sections[0].id,'Força','number');template=addField(template,template.sections[0].id,'Vida','number');
    const view=projectSheet(createCharacterSheet(template,'Herói','dono'),template,'owner',null)!;
    const [strength,health]=template.sections[0].fields;
    let cache={...emptySharedCache(),views:[view]};cache=addSharedEdit(cache,view,'value',health.id,12);
    const remote={...view,version:1,values:{...view.values,[strength.id]:5}};
    const reconciled=reconcileShared(cache,[remote]);
    expect(reconciled.edits[0].status).toBe('pending');
    expect(overlayShared(reconciled.views,reconciled.edits)[0].values[health.id]).toBe(12);
  });
  it('não trata confirmação de edição anterior como conflito durante digitação',()=>{
    const {view}=fixture();let cache:SharedSheetCache={...emptySharedCache(),views:[view]};
    cache=addSharedEdit(cache,view,'text',null,'Primeira frase');
    cache=markSharedSent(cache,`${view.id}:text`);
    cache=addSharedEdit(cache,view,'text',null,'Primeira frase e continuação');
    const confirmed={...view,text:'Primeira frase',version:1};
    const reconciled=reconcileShared(cache,[confirmed]);
    expect(reconciled.edits[0].status).toBe('pending');
    expect(reconciled.edits[0].base).toBe('Primeira frase');
  });
});
