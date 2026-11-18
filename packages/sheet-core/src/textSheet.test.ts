import { describe, expect, it } from 'vitest';
import { createCharacterSheet, createTemplate, duplicateTemplate, projectSheet, setSheetText, setSheetValue, validateTemplate } from './index.js';

describe('modelo Texto livre',()=>{
  it('mantém tipo separado dos blocos e valida tamanho do texto',()=>{
    const template=createTemplate('campanha','Notas','freeText');
    expect(template.kind).toBe('freeText');
    expect(duplicateTemplate(template).kind).toBe('freeText');
    expect(()=>validateTemplate({...template,sections:[{id:crypto.randomUUID(),name:'Bloco',collapsed:false,fields:[]}]})).toThrow('não possui blocos');
    const sheet=createCharacterSheet(template,'Diário','dono');
    expect(sheet.kind).toBe('freeText');
    expect(setSheetText(sheet,template,'**Herói**\n- Pista').text).toBe('**Herói**\n- Pista');
    expect(()=>setSheetText(sheet,template,'x'.repeat(100001))).toThrow();
    expect(()=>setSheetValue(sheet,template,crypto.randomUUID(),'invasão')).toThrow('não possui campos');
  });
  it('mostra somente ao dono e ao GM',()=>{
    const template=createTemplate('campanha','Notas','freeText');
    const sheet=setSheetText(createCharacterSheet(template,'Diário','dono'),template,'Segredo');
    expect(projectSheet(sheet,template,'owner',null)?.text).toBe('Segredo');
    expect(projectSheet(sheet,template,'gm',null)?.text).toBe('Segredo');
    expect(projectSheet(sheet,template,'other',null)).toBeNull();
  });
  it('lê modelo estruturado antigo sem campo kind',()=>{
    const template=createTemplate('local','Antigo');
    const legacy={...template} as Record<string,unknown>;delete legacy.kind;
    expect(validateTemplate(legacy).kind).toBe('structured');
  });
});
