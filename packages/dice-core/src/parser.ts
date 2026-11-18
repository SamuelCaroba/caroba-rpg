import { MAX_MODIFIER, MAX_QUANTITY, MAX_SIDES, type DiceInput } from './types.js';

export interface ParsedExpression extends DiceInput { kind: 'single-die-term'; expression: string }
export const MAX_FAVORITE_TERMS = 16;
export function formatFavoriteExpression(terms:DiceInput[]):string {
  if(terms.length<1||terms.length>MAX_FAVORITE_TERMS)throw Error(`Arsenal: use 1 a ${MAX_FAVORITE_TERMS} dados.`);
  let quantity=0;
  const expression=terms.map(term=>{validateDiceInput(term);quantity+=term.quantity;return formatExpression(term);}).join(' + ');
  if(quantity>MAX_QUANTITY)throw Error(`Arsenal: use até ${MAX_QUANTITY} dados por rolagem.`);
  if(expression.length>512)throw Error('Expressão do arsenal muito longa.');
  return expression;
}
export function validateDiceInput(input: DiceInput): DiceInput {
  if(!Number.isSafeInteger(input.sides)||input.sides<1||input.sides>MAX_SIDES)throw Error(`Lados: use 1 a ${MAX_SIDES}.`);
  if(!Number.isSafeInteger(input.quantity)||input.quantity<1||input.quantity>MAX_QUANTITY)throw Error(`Quantidade: use 1 a ${MAX_QUANTITY}.`);
  if(!Number.isSafeInteger(input.modifier)||Math.abs(input.modifier)>MAX_MODIFIER)throw Error(`Modificador: use -${MAX_MODIFIER} a +${MAX_MODIFIER}.`);
  return input;
}
export function formatExpression({quantity,sides,modifier}:DiceInput):string {
  return `${quantity}d${sides}${modifier>0?`+${modifier}`:modifier<0?`${modifier}`:''}`;
}
export function parseExpression(source:string):ParsedExpression {
  if(typeof source!=='string'||source.length>80)throw Error('Expressão inválida. Use NdX, NdX+Y ou NdX-Y.');
  const compact=source.replace(/\s+/g,'').toLowerCase();
  const match=/^([1-9]\d*)d([1-9]\d*)([+-]\d+)?$/.exec(compact);
  if(!match)throw Error('Expressão inválida. Use NdX, NdX+Y ou NdX-Y.');
  const value=validateDiceInput({quantity:Number(match[1]),sides:Number(match[2]),modifier:Number(match[3]||0)});
  return {kind:'single-die-term',...value,expression:formatExpression(value)};
}
