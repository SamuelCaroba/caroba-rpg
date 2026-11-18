import type { DieDefinition, PresetDie } from '@caroba/dice-core';

const legacy:Record<number,string>={4:'#ef8076',6:'#ebb969',8:'#76bec3',10:'#83bca2',12:'#a891dc',20:'#74a9e8',100:'#d38dc2'};
// Rendering palette only. Explicitly saved colors always take precedence.
const palette:Record<number,string>={4:'#983955',6:'#b56338',8:'#b4994b',10:'#34846a',12:'#328895',20:'#386fa5',100:'#7b51a2'};

export function dieColor(item:PresetDie,definition:DieDefinition):string {
  if(item.color)return item.color;
  if(definition.color==='#969696')return '#55595b';
  if(definition.name===`d${definition.sides}`&&definition.color===legacy[definition.sides])return palette[definition.sides];
  return definition.color;
}
