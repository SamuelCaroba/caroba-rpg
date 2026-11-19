import { z } from 'zod';
import { formatFavoriteExpression, parseExpression } from './parser.js';
import { MAX_FAVORITE_TERMS } from './parser.js';
import { MAX_MODIFIER, MAX_QUANTITY, MAX_SIDES, type DiceState, type DieDefinition, type DicePreset, type FavoriteRoll } from './types.js';

const uuid=z.string().uuid();
const name=z.string().trim().min(1).max(80);
const color=z.string().regex(/^#[0-9a-fA-F]{6}$/);
const visual=z.enum(['facet','card']);
const icon=z.enum(['none','spark','star','bolt','moon','skull','sun','heart','shield','flame']);
const appearance=z.enum(['classic','arcane','metallic','generic','3d']);
const definition=z.object({id:uuid,sides:z.number().int().min(1).max(MAX_SIDES),name:name,color,visual,icon});
const item=z.object({id:uuid,definitionId:uuid,name:name.optional(),color:color.optional(),visual:visual.optional(),icon:icon.optional(),appearance:appearance.optional(),imageId:uuid.optional()});
const preset=z.object({id:uuid,name,dice:z.array(item).max(2000)});
const term=z.object({sides:z.number().int().min(1).max(MAX_SIDES),quantity:z.number().int().min(1).max(MAX_QUANTITY),modifier:z.number().int().min(-MAX_MODIFIER).max(MAX_MODIFIER)});
const arsenalIcon=z.enum(['sword','shield','bow','staff','armor','potion','scroll','spark','dice','none']);
const favorite=z.object({id:uuid,name,expression:z.string().min(1).max(512),createdAt:z.number().int().nonnegative(),icon:arsenalIcon.optional(),terms:z.array(term).min(1).max(MAX_FAVORITE_TERMS).optional()});
const part=term.extend({expression:z.string().min(1).max(80),rolls:z.array(z.number().int()).max(MAX_QUANTITY),total:z.number().int()});
const history=z.object({id:uuid,scope:z.enum(["local","table","gm"]).optional(),createdAt:z.number().int().nonnegative(),label:z.string().max(80).optional(),expression:z.string().min(1).max(512),sides:z.number().int().min(1).max(MAX_SIDES),quantity:z.number().int().min(1).max(MAX_QUANTITY),modifier:z.number().int(),rolls:z.array(z.number().int()).max(MAX_QUANTITY),total:z.number().int(),parts:z.array(part).min(1).max(MAX_FAVORITE_TERMS).optional()});
const settings=z.object({historyLimit:z.number().int().min(20).max(5000),haptics:z.boolean()});
const bundle=z.strictObject({format:z.literal('caroba-dice-presets'),version:z.literal(1),definitions:z.array(definition).max(2000),presets:z.array(preset).min(1).max(1000),activePresetId:uuid,favorites:z.array(favorite).max(2000)});
const state=z.object({schemaVersion:z.literal(1),definitions:z.array(definition).max(2000),presets:z.array(preset).min(1).max(1000),activePresetId:uuid,favorites:z.array(favorite).max(2000),history:z.array(history).max(5000),settings});

export interface PresetBundle { format:'caroba-dice-presets'; version:1; definitions:DieDefinition[]; presets:DicePreset[]; activePresetId:string; favorites:FavoriteRoll[] }
function unique(ids:string[],label:string){if(new Set(ids).size!==ids.length)throw Error(`${label} duplicados no arquivo.`);}
function validateReferences(value:PresetBundle){
  unique(value.definitions.map(d=>d.id),'IDs de dados');
  unique(value.presets.map(p=>p.id),'IDs de presets');
  unique(value.presets.flatMap(p=>p.dice.map(d=>d.id)),'IDs de itens');
  unique(value.favorites.map(f=>f.id),'IDs de favoritos');
  const definitions=new Set(value.definitions.map(d=>d.id));
  for(const p of value.presets)for(const item of p.dice)if(!definitions.has(item.definitionId))throw Error('Preset referencia dado inexistente.');
  if(!value.presets.some(p=>p.id===value.activePresetId))throw Error('Preset ativo inexistente.');
  for(const f of value.favorites){
    if(f.terms){if(formatFavoriteExpression(f.terms)!==f.expression)throw Error('Expressão do arsenal não corresponde aos dados.');}
    else parseExpression(f.expression);
  }
}
export function parsePresetBundle(json:string):PresetBundle {
  if(json.length>2_000_000)throw Error('Arquivo de importação muito grande (máximo 2 MB).');
  let raw:unknown;try{raw=JSON.parse(json);}catch{throw Error('JSON inválido.');}
  const parsed=bundle.safeParse(raw);
  if(!parsed.success)throw Error('Arquivo de presets inválido ou incompatível.');
  validateReferences(parsed.data);
  return parsed.data;
}
export function exportPresetBundle(value:DiceState):string {
  return JSON.stringify({format:'caroba-dice-presets',version:1,definitions:value.definitions,presets:value.presets,activePresetId:value.activePresetId,favorites:value.favorites},null,2);
}
export function parseStoredState(raw:unknown):DiceState {
  const parsed=state.safeParse(raw);if(!parsed.success)throw Error('Dados locais do Dice estão corrompidos ou são de outra versão.');
  validateReferences({...parsed.data,format:'caroba-dice-presets',version:1});
  return parsed.data;
}
