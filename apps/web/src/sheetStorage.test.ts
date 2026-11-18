import { describe, expect, it, vi } from 'vitest';
import { indexedDB as fakeIndexedDB } from 'fake-indexeddb';
import { DiceEngine, type RandomSource } from '@caroba/dice-core';
import { addField, addSection, createCharacterSheet, createTemplate, fieldNumber, resolveRollExpression, setSheetText, setSheetValue } from '@caroba/sheet-core';
import { IndexedDbSheetRepository } from './sheetStorage';

describe('armazenamento local de fichas',()=>{
  it('preserva modelos, valores e ordem entre execuções',async()=>{
    const name=`caroba-sheet-test-${crypto.randomUUID()}`;
    let template=createTemplate('local','Meu Sistema');template=addSection(template,'Recursos');template=addField(template,template.sections[0].id,'Energia','resource');
    const field=template.sections[0].fields[0],sheet=setSheetValue(createCharacterSheet(template,'Samuel'),template,field.id,{current:8,max:10});
    await new IndexedDbSheetRepository(fakeIndexedDB,name).save({templates:[template],sheets:[sheet]});
    const saved=await new IndexedDbSheetRepository(fakeIndexedDB,name).load();
    expect(saved.templates[0].sections[0].fields[0].id).toBe(field.id);
    expect(saved.sheets[0].values[field.id]).toEqual({current:8,max:10});
  });
  it('preserva Texto livre local e normaliza fichas antigas',async()=>{
    const name=`caroba-sheet-text-${crypto.randomUUID()}`;
    const textTemplate=createTemplate('local','Caderno','freeText');
    const textSheet=setSheetText(createCharacterSheet(textTemplate,'Minhas notas'),textTemplate,'Linha 1\nLinha 2');
    const oldTemplate=createTemplate('local','Antiga');const oldSheet=createCharacterSheet(oldTemplate,'Personagem');
    await new IndexedDbSheetRepository(fakeIndexedDB,name).save({templates:[textTemplate,oldTemplate],sheets:[textSheet,oldSheet]});
    const reopened=await new IndexedDbSheetRepository(fakeIndexedDB,name).load();
    expect(reopened.sheets[0].text).toBe('Linha 1\nLinha 2');
    expect(reopened.templates[0].kind).toBe('freeText');
    expect(reopened.sheets[1].kind).toBe('structured');
  });
  it('cria, edita, recarrega, calcula e rola ficha completa sem servidor',async()=>{
    const forbidden=vi.fn(()=>{throw Error('Servidor não deve ser usado.');});
    vi.stubGlobal('fetch',forbidden);vi.stubGlobal('WebSocket',class{constructor(){throw Error('WebSocket não deve ser usado.');}});
    try{
      const name=`caroba-full-offline-${crypto.randomUUID()}`;
      let template=createTemplate('local','Aventura');template=addSection(template,'Atributos');
      template=addField(template,template.sections[0].id,'Agilidade','number');
      template=addField(template,template.sections[0].id,'Defesa','calculated');
      template=addField(template,template.sections[0].id,'Ataque','roll');
      const [agility,defense,attack]=template.sections[0].fields;
      defense.config.expression=`@{${agility.id}}+10`;
      attack.config.expression=`1d20+@{${agility.id}}`;
      let sheet=createCharacterSheet(template,'Personagem');sheet=setSheetValue(sheet,template,agility.id,7);
      await new IndexedDbSheetRepository(fakeIndexedDB,name).save({templates:[template],sheets:[sheet]});
      const reopened=await new IndexedDbSheetRepository(fakeIndexedDB,name).load();
      const storedTemplate=reopened.templates[0],storedSheet=reopened.sheets[0];
      expect(fieldNumber(storedTemplate,storedSheet,defense.id)).toBe(17);
      const expression=resolveRollExpression(storedTemplate,storedSheet,attack.config.expression!);
      const rng:RandomSource={uint32:()=>11};
      expect(new DiceEngine(rng).roll(expression).total).toBe(19);
      expect(forbidden).not.toHaveBeenCalled();
    }finally{vi.unstubAllGlobals();}
  });
});
