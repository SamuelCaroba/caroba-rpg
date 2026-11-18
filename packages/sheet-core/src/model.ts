import { newId, parseExpression } from '@caroba/dice-core';
import { z } from 'zod';
import { fieldById, formulaReferences, validateFormulaReferences } from './formula.js';
import type { CharacterSheet, FieldType, FieldValue, SheetField, SheetSection, SheetTemplate, SheetView, TextCharacterSheet } from './types.js';

const id=z.string().uuid();
const fieldTypes=['shortText','longText','number','checkbox','counter','resource','bar','select','list','title','separator','roll','calculated'] as const;
const numeric=z.number().finite().min(-1_000_000_000).max(1_000_000_000);
export const FieldSchema=z.strictObject({id,name:z.string().trim().min(1).max(80),type:z.enum(fieldTypes),visibility:z.enum(['owner','gm','all']),editable:z.boolean(),config:z.strictObject({min:numeric.optional(),max:numeric.optional(),count:z.number().int().min(1).max(100).optional(),options:z.array(z.string().trim().min(1).max(80)).max(100).optional(),expression:z.string().max(512).optional()})});
export const TemplateSchema=z.strictObject({id,campaignId:z.string().min(1).max(100),name:z.string().trim().min(1).max(80),version:z.number().int().nonnegative(),kind:z.enum(['structured','freeText']).optional(),sections:z.array(z.strictObject({id,name:z.string().trim().min(1).max(80),collapsed:z.boolean(),fields:z.array(FieldSchema).max(200)})).max(60)});
export const MAX_TEXT_LENGTH=100_000;
export function validateSheetText(value:unknown):string{return z.string().max(MAX_TEXT_LENGTH).parse(value);}
const resourceSchema=z.strictObject({current:numeric,max:numeric});
export function validateFieldValue(field:SheetField,input:unknown):FieldValue {
  switch(field.type){
    case 'shortText':return z.string().max(200).parse(input);
    case 'longText':return z.string().max(10000).parse(input);
    case 'number':return numeric.parse(input);
    case 'counter':{const value=numeric.int().parse(input);if(field.config.min!==undefined&&value<field.config.min||field.config.max!==undefined&&value>field.config.max)throw Error('Contador fora dos limites.');return value;}
    case 'checkbox':return z.array(z.boolean()).length(field.config.count??5).parse(input);
    case 'resource':case 'bar':return resourceSchema.parse(input);
    case 'select':{const value=z.string().max(80).parse(input);if(value&&!(field.config.options??[]).includes(value))throw Error('Opção inválida.');return value;}
    case 'list':return z.array(z.string().max(200)).max(100).parse(input);
    default:throw Error('Este bloco não possui valor editável.');
  }
}
export function defaultValue(field:SheetField):FieldValue|undefined {
  switch(field.type){
    case 'shortText':case 'longText':case 'select':return '';
    case 'number':return 0;
    case 'counter':return Math.max(0,field.config.min??0);
    case 'checkbox':return Array(field.config.count??5).fill(false) as boolean[];
    case 'resource':case 'bar':return {current:0,max:0};
    case 'list':return [];
    default:return undefined;
  }
}
export function validateTemplate(input:unknown):SheetTemplate {
  const parsed=TemplateSchema.parse(input);
  const template={...parsed,kind:parsed.kind??'structured'} as SheetTemplate;
  if(template.kind==='freeText'){
    if(template.sections.length)throw Error('Ficha de texto não possui blocos.');
    return template;
  }
  const ids=new Set<string>([template.id]);
  for(const section of template.sections){if(ids.has(section.id))throw Error('ID de seção duplicado.');ids.add(section.id);for(const field of section.fields){if(ids.has(field.id))throw Error('ID de campo duplicado.');ids.add(field.id);if(field.config.min!==undefined&&field.config.max!==undefined&&field.config.min>field.config.max)throw Error('Mínimo maior que máximo.');if(field.type==='select'&&(!field.config.options?.length))throw Error('Seleção sem opções.');}}
  for(const field of template.sections.flatMap(section=>section.fields)){
    if(field.type==='calculated')validateFormulaReferences(field.config.expression||'',template);
    if(field.type==='roll'){
      const expression=field.config.expression||'';
      const match=/^\s*([1-9]\d*)d([1-9]\d*)(?:\s*[+-]\s*(.+))?\s*$/i.exec(expression);
      if(!match)throw Error('Botão de rolagem inválido.');
      parseExpression(`${match[1]}d${match[2]}`);
      if(match[3])validateFormulaReferences(match[3],template);
    }
  }
  return template;
}
export function createTemplate(campaignId:string,name:string,kind:'structured'|'freeText'='structured'):SheetTemplate{return validateTemplate({id:newId(),campaignId,name:name.trim(),version:0,kind,sections:[]});}
export function addSection(template:SheetTemplate,name:string):SheetTemplate{if(template.kind!=='structured')throw Error('Ficha de texto não possui seções.');return validateTemplate({...template,sections:[...template.sections,{id:newId(),name:name.trim(),collapsed:false,fields:[]}]});}
export function addField(template:SheetTemplate,sectionId:string,name:string,type:FieldType):SheetTemplate{
  if(template.kind!=='structured')throw Error('Ficha de texto não possui campos.');
  const field:SheetField={id:newId(),name:name.trim(),type,visibility:'owner',editable:true,config:type==='checkbox'?{count:5}:type==='select'?{options:['Opção 1']}:type==='calculated'?{expression:'0'}:type==='roll'?{expression:'1d20'}:{}};
  return validateTemplate({...template,sections:template.sections.map(section=>section.id===sectionId?{...section,fields:[...section.fields,field]}:section)});
}
function move<T>(items:T[],from:number,to:number):T[]{const copy=[...items];if(from<0||to<0||to>=copy.length)return copy;const [item]=copy.splice(from,1);copy.splice(to,0,item);return copy;}
export function moveSection(template:SheetTemplate,id:string,to:number):SheetTemplate{if(template.kind!=='structured')throw Error('Ficha de texto não possui seções.');return {...template,sections:move(template.sections,template.sections.findIndex(section=>section.id===id),to)};}
export function moveField(template:SheetTemplate,fieldId:string,toSectionId:string,toIndex:number):SheetTemplate{
  if(template.kind!=='structured')throw Error('Ficha de texto não possui campos.');
  const source=template.sections.find(section=>section.fields.some(field=>field.id===fieldId));const target=template.sections.find(section=>section.id===toSectionId);if(!source||!target)throw Error('Campo ou seção inexistente.');
  const field=source.fields.find(item=>item.id===fieldId)!;
  const sections=template.sections.map(section=>({...section,fields:section.fields.filter(item=>item.id!==fieldId)}));
  const destination=sections.find(section=>section.id===toSectionId)!;destination.fields.splice(Math.max(0,Math.min(toIndex,destination.fields.length)),0,field);
  return validateTemplate({...template,sections});
}
export function duplicateTemplate(template:SheetTemplate,campaignId=template.campaignId):SheetTemplate {
  if(template.kind==='freeText')return validateTemplate({...template,id:newId(),campaignId,name:`${template.name} cópia`,version:0});
  const replacements=new Map<string,string>();for(const section of template.sections){replacements.set(section.id,newId());for(const field of section.fields)replacements.set(field.id,newId());}
  const expression=(value:string|undefined)=>value?.replace(/@\{([0-9a-fA-F-]{36})\}/g,(_,id:string)=>`@{${replacements.get(id)??id}}`);
  return validateTemplate({id:newId(),campaignId,name:`${template.name} cópia`,version:0,sections:template.sections.map(section=>({...section,id:replacements.get(section.id)!,fields:section.fields.map(field=>({...field,id:replacements.get(field.id)!,config:{...field.config,expression:expression(field.config.expression)}}))}))});
}
export function createCharacterSheet(template:SheetTemplate,name:string,ownerId:string|null=null):CharacterSheet {
  if(template.kind==='freeText')return {kind:'freeText',id:newId(),campaignId:template.campaignId,templateId:template.id,templateVersion:template.version,name:name.trim(),ownerId,values:{},text:'',version:0};
  const values:Record<string,FieldValue>={};for(const field of template.sections.flatMap(section=>section.fields)){const value=defaultValue(field);if(value!==undefined)values[field.id]=value;}
  return {kind:'structured',id:newId(),campaignId:template.campaignId,templateId:template.id,templateVersion:template.version,name:name.trim(),ownerId,values,version:0};
}
export function migrateSheet(sheet:CharacterSheet,template:SheetTemplate):CharacterSheet {
  if(sheet.templateId!==template.id)throw Error('Modelo incompatível.');
  if(sheet.kind!==template.kind)throw Error('Tipo de ficha incompatível.');
  if(template.kind==='freeText')return {...sheet,templateVersion:template.version};
  const values:Record<string,FieldValue>={};for(const field of template.sections.flatMap(section=>section.fields)){
    try{values[field.id]=validateFieldValue(field,sheet.values[field.id]);}
    catch{const fallback=defaultValue(field);if(fallback!==undefined)values[field.id]=fallback;}
  }
  return {...sheet,templateVersion:template.version,values};
}
export function setSheetValue(sheet:CharacterSheet,template:SheetTemplate,fieldId:string,value:unknown):CharacterSheet {
  if(sheet.kind!=='structured'||template.kind!=='structured')throw Error('Ficha de texto não possui campos.');
  const field=fieldById(template,fieldId);if(!field)throw Error('Campo inexistente.');
  return {...sheet,values:{...sheet.values,[fieldId]:validateFieldValue(field,value)},version:sheet.version+1};
}
export function setSheetText(sheet:CharacterSheet,template:SheetTemplate,value:unknown):TextCharacterSheet {
  if(sheet.kind!=='freeText'||template.kind!=='freeText')throw Error('Ficha estruturada não possui texto livre.');
  return {...sheet,kind:'freeText',text:validateSheetText(value),version:sheet.version+1};
}
export function projectSheet(sheet:CharacterSheet,template:SheetTemplate,viewer:'gm'|'owner'|'other',tokenId:string|null):SheetView|null {
  if(template.kind==='freeText')return viewer==='other'?null:{...sheet,tokenId,template};
  const sections=template.sections.map(section=>({...section,fields:section.fields.filter(field=>viewer==='gm'||field.visibility==='all'||viewer==='owner'&&field.visibility==='owner')})).filter(section=>section.fields.length>0||viewer==='gm');
  if(viewer==='other'&&!sections.length)return null;
  const values=Object.fromEntries(sections.flatMap(section=>section.fields).filter(field=>field.id in sheet.values).map(field=>[field.id,sheet.values[field.id]]));
  return {...sheet,values,tokenId,template:{...template,sections}};
}
export function parseTemplateImport(json:string,campaignId:string):SheetTemplate {
  if(json.length>1_000_000)throw Error('Arquivo muito grande.');
  let raw:unknown;try{raw=JSON.parse(json);}catch{throw Error('JSON inválido.');}
  const parsed=validateTemplate(raw);
  const cloned=duplicateTemplate(parsed,campaignId);return {...cloned,name:parsed.name};
}
export function exportTemplate(template:SheetTemplate):string{return JSON.stringify(validateTemplate(template),null,2);}
