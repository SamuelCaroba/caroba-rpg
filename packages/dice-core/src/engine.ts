import { formatExpression, formatFavoriteExpression, parseExpression, validateDiceInput } from './parser.js';
import type { DiceInput, RandomSource, RollResult } from './types.js';

const UINT32_RANGE = 4_294_967_296;
export function secureRandomValues<T extends Uint8Array | Uint32Array>(array:T):T {
  const provider=(globalThis as unknown as {crypto?:{getRandomValues<V extends Uint8Array | Uint32Array>(value:V):V}}).crypto;
  if(!provider)throw Error('Gerador criptográfico indisponível neste ambiente.');
  return provider.getRandomValues(array);
}
export class CryptoRandomSource implements RandomSource {
  private buffer = new Uint32Array(256);
  private offset = 256;
  uint32():number {
    if(this.offset>=this.buffer.length){secureRandomValues(this.buffer);this.offset=0;}
    return this.buffer[this.offset++];
  }
}
export class DiceEngine {
  constructor(private random:RandomSource=new CryptoRandomSource()){}
  rollDice(input:DiceInput,planned:number[]=[]):RollResult {
    const {sides,quantity,modifier}=validateDiceInput(input);
    if(planned.length>quantity)throw Error('Resultados programados excedem a quantidade desta rolagem.');
    for(const face of planned)if(!Number.isSafeInteger(face)||face<1||face>sides)throw Error(`Resultado programado inválido: use 1 a ${sides}.`);
    const rolls:number[]=[];
    const threshold=Math.floor(UINT32_RANGE/sides)*sides;
    let total=modifier;
    for(let i=0;i<quantity;i++) {
      if(i<planned.length){const face=planned[i];rolls.push(face);total+=face;continue;}
      let value:number;
      do { value=this.random.uint32(); } while(value>=threshold);
      const face=(value%sides)+1;
      rolls.push(face);total+=face;
    }
    return {expression:formatExpression(input),sides,quantity,modifier,rolls,total};
  }
  roll(expression:string):RollResult {const parsed=parseExpression(expression);return this.rollDice(parsed);}
  rollTerms(terms:DiceInput[]):RollResult {
    const expression=formatFavoriteExpression(terms);
    const parts=terms.map(term=>this.rollDice(term));
    const rolls=parts.flatMap(part=>part.rolls);
    return {expression,sides:parts[0].sides,quantity:rolls.length,modifier:parts.reduce((sum,part)=>sum+part.modifier,0),rolls,total:parts.reduce((sum,part)=>sum+part.total,0),parts};
  }
}
const defaultEngine=new DiceEngine();
export const roll=(expression:string)=>defaultEngine.roll(expression);
export const rollDice=(input:DiceInput)=>defaultEngine.rollDice(input);
