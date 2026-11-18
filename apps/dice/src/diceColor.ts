import type { DieDefinition, PresetDie } from '@caroba/dice-core';

const legacy:Record<number,string>={4:'#ef8076',6:'#ebb969',8:'#76bec3',10:'#83bca2',12:'#a891dc',20:'#74a9e8',100:'#d38dc2'};
// Rendering palette only. Explicitly saved colors always take precedence.
const palette:Record<number,string>={4:'#c53d61',6:'#cb662f',8:'#b4852e',10:'#16896a',12:'#16899a',20:'#2c71b9',100:'#8954b7'};

export function dieColor(item:PresetDie,definition:DieDefinition):string {
  if(item.color)return item.color;
  return definitionColor(definition);
}

export function definitionColor(definition:DieDefinition):string {
  if(definition.color==='#969696')return '#55595b';
  if(definition.name===`d${definition.sides}`&&definition.color===legacy[definition.sides])return palette[definition.sides];
  return definition.color;
}
