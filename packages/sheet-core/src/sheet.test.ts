import { describe, expect, it } from 'vitest';
import { DiceEngine, type RandomSource } from '@caroba/dice-core';
import { addField, addSection, compileFriendlyExpression, createCharacterSheet, createTemplate, displayExpression, duplicateTemplate, evaluateFormula, exportTemplate, fieldNumber, migrateSheet, moveField, moveSection, parseTemplateImport, resolveRollExpression, setSheetValue, validateTemplate } from './index';

const base=()=>{let template=createTemplate('campanha','Meu Sistema');template=addSection(template,'Atributos');template=addField(template,template.sections[0].id,'Agilidade','number');return template;};
class FixedRandom implements RandomSource{uint32(){return 11;}}

describe('sheet-core multissistema',()=>{
  it('cria template, seção, campo e reordena sem trocar IDs',()=>{
    let template=base();const first=template.sections[0].fields[0].id;
    template=addField(template,template.sections[0].id,'Força','number');template=moveField(template,first,template.sections[0].id,1);
    expect(template.sections[0].fields.map(field=>field.name)).toEqual(['Força','Agilidade']);
    template=addSection(template,'Identidade');template=moveSection(template,template.sections[1].id,0);
    expect(template.sections.map(section=>section.name)).toEqual(['Identidade','Atributos']);
    expect(template.sections[1].fields[1].id).toBe(first);
  });
  it('renomeia campo sem quebrar fórmula por ID',()=>{
    let template=base();const source=template.sections[0].fields[0];template=addField(template,template.sections[0].id,'Defesa','calculated');
    template.sections[0].fields[1].config.expression=`@{${source.id}}+10`;
    template=validateTemplate(template);const sheet=createCharacterSheet(template,'Samuel');sheet.values[source.id]=7;
    expect(fieldNumber(template,sheet,template.sections[0].fields[1].id)).toBe(17);
    template.sections[0].fields[0].name='Destreza';expect(displayExpression(template.sections[0].fields[1].config.expression!,template)).toBe('@destreza+10');
    expect(fieldNumber(template,sheet,template.sections[0].fields[1].id)).toBe(17);
  });
  it('avalia aritmética, parênteses e rejeita zero, referência ausente e código',()=>{
    expect(evaluateFormula('(2+3)*4-6/2',()=>0)).toBe(17);
    expect(()=>evaluateFormula('1/0',()=>0)).toThrow('Divisão por zero');
    expect(()=>evaluateFormula('1+globalThis.alert(1)',()=>0)).toThrow();
    expect(()=>evaluateFormula('@{00000000-0000-4000-8000-000000000000}',()=>{throw Error('Referência inexistente');})).toThrow('Referência inexistente');
  });
  it('valida número, recurso, contador e trilha de checkbox',()=>{
    let template=base(),section=template.sections[0].id;
    template=addField(template,section,'Vida','resource');template=addField(template,section,'Flechas','counter');template=addField(template,section,'Stress','checkbox');
    let sheet=createCharacterSheet(template,'Samuel');const [number,resource,counter,track]=template.sections[0].fields;
    sheet=setSheetValue(sheet,template,number.id,7);sheet=setSheetValue(sheet,template,resource.id,{current:32,max:40});sheet=setSheetValue(sheet,template,counter.id,12);sheet=setSheetValue(sheet,template,track.id,[true,true,false,false,false]);
    expect(sheet.values[number.id]).toBe(7);expect(sheet.values[resource.id]).toEqual({current:32,max:40});expect(sheet.values[counter.id]).toBe(12);expect(sheet.values[track.id]).toEqual([true,true,false,false,false]);
    expect(()=>setSheetValue(sheet,template,track.id,[true])).toThrow();
  });
  it('resolve rolagem variável e reutiliza DiceEngine',()=>{
    const template=base(),field=template.sections[0].fields[0],sheet=createCharacterSheet(template,'Samuel');sheet.values[field.id]=7;
    const stored=compileFriendlyExpression('1d20 + @agilidade',template);
    const expression=resolveRollExpression(template,sheet,stored);
    expect(expression).toBe('1d20+7');expect(new DiceEngine(new FixedRandom()).roll(expression).total).toBe(19);
  });
  it('duas instâncias independentes migram quando o modelo muda',()=>{
    let template=base(),a=createCharacterSheet(template,'Ana'),b=createCharacterSheet(template,'Beto');a=setSheetValue(a,template,template.sections[0].fields[0].id,5);
    template={...addField(template,template.sections[0].id,'Novo','shortText'),version:1};a=migrateSheet(a,template);b=migrateSheet(b,template);
    expect(a.values[template.sections[0].fields[0].id]).toBe(5);expect(b.values[template.sections[0].fields[0].id]).toBe(0);expect(a.values[template.sections[0].fields[1].id]).toBe('');
  });
  it('duplica e importa JSON validado com referências remapeadas',()=>{
    let template=base();template=addField(template,template.sections[0].id,'Defesa','calculated');template.sections[0].fields[1].config.expression=`@{${template.sections[0].fields[0].id}}+10`;
    const clone=duplicateTemplate(template);expect(clone.sections[0].fields[0].id).not.toBe(template.sections[0].fields[0].id);expect(clone.sections[0].fields[1].config.expression).toContain(clone.sections[0].fields[0].id);
    const imported=parseTemplateImport(exportTemplate(template),'outra');expect(imported.campaignId).toBe('outra');
    expect(()=>parseTemplateImport('{','outra')).toThrow('JSON inválido');
    const broken=JSON.parse(exportTemplate(template));broken.sections[0].fields[1].config.expression='eval(1)';expect(()=>parseTemplateImport(JSON.stringify(broken),'outra')).toThrow();
  });
});
