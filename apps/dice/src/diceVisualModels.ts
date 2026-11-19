import { CLASSIC_SIDES, type DiceAppearance, type DieDefinition, type PresetDie } from '@caroba/dice-core';

export interface DiceVisualModel { id: DiceAppearance; name: string; sides: readonly number[]; isDefault: boolean }
export const defaultDiceAppearance='3d';
export const diceVisualModels: Record<DiceAppearance,DiceVisualModel> = {
  classic: {id:'classic',name:'2D',sides:CLASSIC_SIDES,isDefault:false},
  arcane: {id:'arcane',name:'Arcano',sides:CLASSIC_SIDES,isDefault:false},
  metallic: {id:'metallic',name:'Metálico',sides:CLASSIC_SIDES,isDefault:false},
  generic: {id:'generic',name:'2D',sides:[],isDefault:false},
  '3d': {id:'3d',name:'3D · Padrão',sides:[],isDefault:true},
};
export const isStandardDie=(sides:number)=>CLASSIC_SIDES.some(value=>value===sides);
export const modelsForDie=(sides:number)=>[diceVisualModels[defaultDiceAppearance],isStandardDie(sides)?diceVisualModels.classic:diceVisualModels.generic];
export function appearanceForDie(item:PresetDie,definition:DieDefinition):DiceAppearance {
  if(item.appearance===undefined||item.appearance===defaultDiceAppearance)return defaultDiceAppearance;
  // Keep saved model IDs compatible, but show their approved 1.0 fallback.
  return isStandardDie(definition.sides)?'classic':'generic';
}
