import { CLASSIC_SIDES, type DiceAppearance, type DieDefinition, type PresetDie } from '@caroba/dice-core';

export interface DiceVisualModel { id: DiceAppearance; name: string; sides: readonly number[]; isDefault: boolean }
export const diceVisualModels: Record<DiceAppearance,DiceVisualModel> = {
  classic: {id:'classic',name:'2D · Padrão',sides:CLASSIC_SIDES,isDefault:true},
  arcane: {id:'arcane',name:'Arcano',sides:CLASSIC_SIDES,isDefault:false},
  metallic: {id:'metallic',name:'Metálico',sides:CLASSIC_SIDES,isDefault:false},
  generic: {id:'generic',name:'2D · Genérico',sides:[],isDefault:true},
  '3d': {id:'3d',name:'3D',sides:[],isDefault:false},
};
export const isStandardDie=(sides:number)=>CLASSIC_SIDES.some(value=>value===sides);
export const modelsForDie=(sides:number)=>[isStandardDie(sides)?diceVisualModels.classic:diceVisualModels.generic,diceVisualModels['3d']];
export function appearanceForDie(item:PresetDie,definition:DieDefinition):DiceAppearance {
  if(item.appearance==='3d')return '3d';
  // Keep saved model IDs compatible, but show their approved 1.0 fallback.
  return isStandardDie(definition.sides)?'classic':'generic';
}
