import { formatExpression, parseExpression } from '@caroba/dice-core';
import type { CharacterSheet, SheetField, SheetTemplate } from './types.js';

type Token={kind:'number'|'ref'|'op';value:string};
const refPattern=/^@\{([0-9a-fA-F-]{36})\}$/;
export function formulaReferences(expression:string):string[]{return [...expression.matchAll(/@\{([0-9a-fA-F-]{36})\}/g)].map(match=>match[1]);}
function tokenize(input:string):Token[]{
  if(input.length>512)throw Error('Fórmula muito longa.');
  const tokens:Token[]=[];let position=0;
  while(position<input.length){
    if(/\s/.test(input[position])){position++;continue;}
    const match=/^(?:\d+(?:\.\d+)?|@\{[0-9a-fA-F-]{36}\}|[()+*/-])/.exec(input.slice(position));
    if(!match)throw Error('Fórmula inválida. Use números, referências e + - * / ( ).');
    const value=match[0];tokens.push({kind:refPattern.test(value)?'ref':/^\d/.test(value)?'number':'op',value});position+=value.length;
  }
  if(!tokens.length)throw Error('Fórmula vazia.');return tokens;
}
export function evaluateFormula(expression:string,resolve:(fieldId:string)=>number,validateOnly=false):number{
  const tokens=tokenize(expression);let index=0;
  const take=(value:string)=>tokens[index]?.value===value?(index++,true):false;
  const factor=():number=>{
    if(take('+'))return factor();if(take('-'))return -factor();
    if(take('(')){const value=sum();if(!take(')'))throw Error('Parêntese não fechado.');return value;}
    const token=tokens[index++];if(!token)throw Error('Fórmula incompleta.');
    if(token.kind==='number')return Number(token.value);
    if(token.kind==='ref')return resolve(refPattern.exec(token.value)![1]);
    throw Error('Operador em posição inválida.');
  };
  const product=():number=>{let value=factor();while(tokens[index]?.value==='*'||tokens[index]?.value==='/'){const op=tokens[index++].value,next=factor();if(op==='/'&&next===0&&!validateOnly)throw Error('Divisão por zero.');value=op==='*'?value*next:validateOnly&&next===0?0:value/next;}return value;};
  const sum=():number=>{let value=product();while(tokens[index]?.value==='+'||tokens[index]?.value==='-'){const op=tokens[index++].value,next=product();value=op==='+'?value+next:value-next;}return value;};
  const result=sum();if(index!==tokens.length)throw Error('Fórmula inválida.');if(!validateOnly&&!Number.isFinite(result))throw Error('Resultado numérico inválido.');return result;
}
export function fieldById(template:SheetTemplate,id:string):SheetField|undefined{return template.sections.flatMap(section=>section.fields).find(field=>field.id===id);}
export function fieldNumber(template:SheetTemplate,sheet:CharacterSheet,id:string,visiting=new Set<string>()):number{
  const field=fieldById(template,id);if(!field)throw Error('Referência a campo inexistente.');
  if(visiting.has(id))throw Error('Referência circular entre campos.');
  if(field.type==='calculated'){
    visiting.add(id);try{return evaluateFormula(field.config.expression||'',reference=>fieldNumber(template,sheet,reference,visiting));}finally{visiting.delete(id);}
  }
  if(!['number','counter','resource','bar'].includes(field.type))throw Error('Referência deve apontar para campo numérico.');
  const value=sheet.values[id];return typeof value==='number'?value:typeof value==='object'&&value!==null&&!Array.isArray(value)&&'current' in value?Number(value.current):0;
}
export function resolveRollExpression(template:SheetTemplate,sheet:CharacterSheet,source:string):string{
  const match=/^\s*([1-9]\d*)d([1-9]\d*)(?:\s*([+-])\s*(.+))?\s*$/i.exec(source);
  if(!match)throw Error('Rolagem: use NdX com um modificador numérico ou fórmula.');
  const quantity=Number(match[1]),sides=Number(match[2]);
  const modifier=match[3]?evaluateFormula(match[4],id=>fieldNumber(template,sheet,id))*(match[3]==='-'?-1:1):0;
  if(!Number.isSafeInteger(modifier))throw Error('O modificador da rolagem deve ser inteiro.');
  const expression=formatExpression({quantity,sides,modifier});parseExpression(expression);return expression;
}
export function slug(name:string):string{return name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'');}
export function compileFriendlyExpression(input:string,template:SheetTemplate):string{
  const fields=template.sections.flatMap(section=>section.fields);
  return input.replace(/@([\p{L}\p{N}_-]+)/gu,(_,alias:string)=>{
    const found=fields.filter(field=>slug(field.name)===slug(alias));
    if(found.length!==1)throw Error(found.length?'Referência ambígua. Use nomes diferentes.':`Campo @${alias} inexistente.`);
    return `@{${found[0].id}}`;
  });
}
export function displayExpression(input:string,template:SheetTemplate):string{return input.replace(/@\{([0-9a-fA-F-]{36})\}/g,(_,id:string)=>{const field=fieldById(template,id);return field?`@${slug(field.name)}`:`@{${id}}`;});}
export function validateFormulaReferences(expression:string,template:SheetTemplate):void{
  evaluateFormula(expression,id=>{const field=fieldById(template,id);if(!field)throw Error('Referência a campo inexistente.');if(!['number','counter','resource','bar','calculated'].includes(field.type))throw Error('Referência deve apontar para campo numérico.');return 1;},true);
}
