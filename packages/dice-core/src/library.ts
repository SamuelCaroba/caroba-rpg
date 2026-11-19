import { DiceEngine, secureRandomValues } from './engine.js';
import { exportPresetBundle, parsePresetBundle } from './importExport.js';
import { formatFavoriteExpression, parseExpression, validateDiceInput } from './parser.js';
import { CLASSIC_SIDES, type ArsenalIcon, type DiceAppearance, type DiceInput, type DicePreset, type DiceRepository, type DiceSettings, type DiceState, type DieDefinition, type DieIcon, type DieVisual, type FavoriteRoll, type HistoryEntry, type PresetDie, type RollResult, type RollScope } from './types.js';

const colors=['#ef8076','#ebb969','#76bec3','#83bca2','#a891dc','#74a9e8','#d38dc2'];
export function newId():string {
  const bytes=new Uint8Array(16);secureRandomValues(bytes);bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  const s=[...bytes].map(x=>x.toString(16).padStart(2,'0')).join('');
  return `${s.slice(0,8)}-${s.slice(8,12)}-${s.slice(12,16)}-${s.slice(16,20)}-${s.slice(20)}`;
}
export function initialDiceState():DiceState {
  const definitions:DieDefinition[]=CLASSIC_SIDES.map((sides,i)=>({id:newId(),sides,name:`d${sides}`,color:colors[i],visual:'facet',icon:'none'}));
  const items=(sides:number[])=>definitions.filter(d=>sides.includes(d.sides)).map(d=>({id:newId(),definitionId:d.id}));
  const preset:DicePreset={id:newId(),name:'Clássico',dice:items([...CLASSIC_SIDES])};
  const presets=[preset,{id:newId(),name:'D20',dice:items([20])},{id:newId(),name:'Percentual',dice:items([100])},{id:newId(),name:'D6',dice:items([6])}];
  return {schemaVersion:1,definitions,presets,activePresetId:preset.id,favorites:[],history:[],settings:{historyLimit:500,haptics:false}};
}
type Listener=(state:DiceState)=>void;
export class DiceLibrary {
  private listeners=new Set<Listener>();
  private writeTask:Promise<void>|null=null;
  private pendingSnapshot:DiceState|null=null;
  private saveError:Error|null=null;
  private engine=new DiceEngine();
  private constructor(private repository:DiceRepository,private state:DiceState){}
  static async create(repository:DiceRepository):Promise<DiceLibrary>{
    const loaded=await repository.load();const state=loaded??initialDiceState();
    if(!loaded)await repository.save(state);
    return new DiceLibrary(repository,state);
  }
  getState():DiceState{return cloneState(this.state);}
  subscribe(listener:Listener){this.listeners.add(listener);return()=>this.listeners.delete(listener);}
  private changed(){
    const snapshot=this.getState();for(const listener of this.listeners)listener(snapshot);
    this.pendingSnapshot=snapshot;
    if(!this.writeTask)this.writeTask=Promise.resolve().then(()=>this.drain());
  }
  private async drain(){
    try{while(this.pendingSnapshot){const snapshot=this.pendingSnapshot;this.pendingSnapshot=null;await this.repository.save(snapshot);this.saveError=null;}}
    catch(error){this.saveError=error instanceof Error?error:Error(String(error));}
    finally{this.writeTask=null;if(this.pendingSnapshot)this.writeTask=Promise.resolve().then(()=>this.drain());}
  }
  async flush(){while(this.writeTask)await this.writeTask;if(this.saveError)throw this.saveError;}
  private active():DicePreset{return this.state.presets.find(p=>p.id===this.state.activePresetId)!;}
  private item(id:string){const item=this.active().dice.find(d=>d.id===id);if(!item)throw Error('Dado fora do preset atual.');return item;}
  private definition(id:string){const die=this.state.definitions.find(d=>d.id===id);if(!die)throw Error('Definição do dado inexistente.');return die;}
  setActivePreset(id:string){if(!this.state.presets.some(p=>p.id===id))throw Error('Preset inexistente.');this.state.activePresetId=id;this.changed();}
  createPreset(name:string,copyCurrent=false){
    const clean=validateName(name);
    if(this.state.presets.length>=1000)throw Error('Limite de 1000 presets.');
    const dice=copyCurrent?this.active().dice.map(d=>({...d,id:newId()})):[];
    const preset={id:newId(),name:clean,dice};this.state.presets.push(preset);this.state.activePresetId=preset.id;this.changed();return preset.id;
  }
  renamePreset(id:string,name:string){const preset=this.state.presets.find(p=>p.id===id);if(!preset)throw Error('Preset inexistente.');preset.name=validateName(name);this.changed();}
  deletePreset(id:string){if(this.state.presets.length===1)throw Error('É necessário manter pelo menos um preset.');const index=this.state.presets.findIndex(p=>p.id===id);if(index<0)throw Error('Preset inexistente.');this.state.presets.splice(index,1);if(this.state.activePresetId===id)this.state.activePresetId=this.state.presets[0].id;this.changed();}
  addDie(input:{sides:number;name?:string;color?:string;visual?:DieVisual;icon?:DieIcon}){
    validateDiceInput({sides:input.sides,quantity:1,modifier:0});
    if(this.state.definitions.length>=2000||this.active().dice.length>=2000)throw Error('Limite de 2000 dados.');
    const die:DieDefinition={id:newId(),sides:input.sides,name:input.name?.trim()?validateName(input.name):`d${input.sides}`,color:validateColor(input.color||'#86b8c4'),visual:input.visual||(CLASSIC_SIDES.includes(input.sides as typeof CLASSIC_SIDES[number])?'facet':'card'),icon:input.icon||'none'};
    const item:PresetDie={id:newId(),definitionId:die.id};this.state.definitions.push(die);this.active().dice.push(item);this.changed();return item.id;
  }
  addExistingDie(definitionId:string){this.definition(definitionId);if(this.active().dice.length>=2000)throw Error('Limite de 2000 dados no preset.');const item:PresetDie={id:newId(),definitionId};this.active().dice.push(item);this.changed();return item.id;}
  editItem(id:string,patch:{name?:string;color?:string;visual?:DieVisual;icon?:DieIcon;appearance?:DiceAppearance;imageId?:string|null}){
    const item=this.item(id),definition=this.definition(item.definitionId);
    if(patch.appearance!==undefined){
      const standard=CLASSIC_SIDES.includes(definition.sides as typeof CLASSIC_SIDES[number]);
      if(!['classic','arcane','metallic','generic','3d'].includes(patch.appearance)||(!standard&&!['generic','3d'].includes(patch.appearance)))throw Error('Aparência incompatível com este dado.');
      item.appearance=patch.appearance;
    }
    if(patch.imageId!==undefined){if(patch.imageId===null)delete item.imageId;else if(/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(patch.imageId))item.imageId=patch.imageId;else throw Error('Imagem local inválida.');}
    if(patch.name!==undefined)item.name=patch.name.trim()?validateName(patch.name):undefined;
    if(patch.color!==undefined)item.color=validateColor(patch.color);
    if(patch.visual!==undefined)item.visual=patch.visual;
    if(patch.icon!==undefined)item.icon=patch.icon;
    this.changed();
  }
  duplicateItem(id:string){const item=this.item(id);if(this.active().dice.length>=2000)throw Error('Limite de 2000 dados.');const index=this.active().dice.indexOf(item);const copy={...item,id:newId()};this.active().dice.splice(index+1,0,copy);this.changed();return copy.id;}
  removeItem(id:string){const preset=this.active(),index=preset.dice.findIndex(d=>d.id===id);if(index<0)throw Error('Dado fora do preset atual.');preset.dice.splice(index,1);this.changed();}
  moveItem(id:string,toIndex:number){const dice=this.active().dice,from=dice.findIndex(d=>d.id===id);if(from<0)throw Error('Dado fora do preset atual.');const target=Math.max(0,Math.min(dice.length-1,toIndex));if(target===from)return;const [item]=dice.splice(from,1);dice.splice(target,0,item);this.changed();}
  addFavorite(name:string,expression:string){if(this.state.favorites.length>=2000)throw Error('Limite de 2000 favoritos.');const parsed=parseExpression(expression);const favorite:FavoriteRoll={id:newId(),name:validateName(name),expression:parsed.expression,createdAt:Date.now()};this.state.favorites.unshift(favorite);this.changed();return favorite.id;}
  editFavorite(id:string,name:string,expression:string){const favorite=this.state.favorites.find(f=>f.id===id);if(!favorite)throw Error('Favorito inexistente.');const cleanName=validateName(name),cleanExpression=parseExpression(expression).expression;favorite.name=cleanName;favorite.expression=cleanExpression;delete favorite.terms;this.changed();}
  saveArsenalItem(input:{id?:string;name:string;icon:ArsenalIcon;terms:DiceInput[]}){
    const name=validateName(input.name),expression=formatFavoriteExpression(input.terms);
    if(!arsenalIcons.includes(input.icon))throw Error('Ícone do arsenal inválido.');
    const terms=input.terms.map(term=>({...term}));
    if(input.id){
      const favorite=this.state.favorites.find(f=>f.id===input.id);if(!favorite)throw Error('Favorito inexistente.');
      Object.assign(favorite,{name,expression,icon:input.icon,terms});this.changed();return favorite.id;
    }
    if(this.state.favorites.length>=2000)throw Error('Limite de 2000 favoritos.');
    const favorite:FavoriteRoll={id:newId(),name,expression,createdAt:Date.now(),icon:input.icon,terms};
    this.state.favorites.unshift(favorite);this.changed();return favorite.id;
  }
  removeFavorite(id:string){const index=this.state.favorites.findIndex(f=>f.id===id);if(index<0)throw Error('Favorito inexistente.');this.state.favorites.splice(index,1);this.changed();}
  private record(result:RollResult,label?:string,scope:RollScope="local"){const entry:HistoryEntry={...result,id:newId(),createdAt:Date.now(),scope,...(label?{label}:{})};this.state.history.unshift(entry);this.state.history.length=Math.min(this.state.history.length,this.state.settings.historyLimit);this.changed();return entry;}
  recordResult(result:RollResult,label?:string,scope:RollScope="local"):HistoryEntry {
    const terms=result.parts?.map(({sides,quantity,modifier})=>({sides,quantity,modifier}))??[{sides:result.sides,quantity:result.quantity,modifier:result.modifier}];
    const expression=formatFavoriteExpression(terms);
    if(result.expression!==expression||result.rolls.length!==terms.reduce((n,t)=>n+t.quantity,0)||result.total!==result.rolls.reduce((n,v)=>n+v,0)+terms.reduce((n,t)=>n+t.modifier,0))throw Error('Resultado compartilhado inválido.');
    let offset=0;
    for(const term of terms){const faces=result.rolls.slice(offset,offset+term.quantity);if(faces.some(face=>!Number.isInteger(face)||face<1||face>term.sides))throw Error('Resultado compartilhado inválido.');offset+=term.quantity;}
    return this.record(result,label,scope);
  }
  rollItem(id:string,quantity:number,modifier:number):HistoryEntry{const item=this.item(id),die=this.definition(item.definitionId);const result=this.engine.rollDice({sides:die.sides,quantity,modifier});return this.record(result,item.name||die.name);}
  rollExpression(expression:string,label?:string):HistoryEntry{return this.record(this.engine.roll(expression),label);}
  private rollTerms(terms:DiceInput[],label?:string):HistoryEntry{
    return this.record(this.engine.rollTerms(terms),label);
  }
  rollFavorite(id:string):HistoryEntry{const favorite=this.state.favorites.find(f=>f.id===id);if(!favorite)throw Error('Favorito inexistente.');return favorite.terms?this.rollTerms(favorite.terms,favorite.name):this.rollExpression(favorite.expression,favorite.name);}
  repeatHistory(id:string):HistoryEntry{const entry=this.state.history.find(h=>h.id===id);if(!entry)throw Error('Entrada do histórico inexistente.');return entry.parts?this.rollTerms(entry.parts.map(({sides,quantity,modifier})=>({sides,quantity,modifier})),entry.label):this.rollExpression(entry.expression,entry.label);}
  removeHistory(id:string){const index=this.state.history.findIndex(h=>h.id===id);if(index<0)throw Error('Entrada do histórico inexistente.');this.state.history.splice(index,1);this.changed();}
  clearHistory(){this.state.history=[];this.changed();}
  setSettings(patch:Partial<DiceSettings>){const next={...this.state.settings,...patch};if(!Number.isInteger(next.historyLimit)||next.historyLimit<20||next.historyLimit>5000)throw Error('Histórico: escolha de 20 a 5000 entradas.');this.state.settings=next;this.state.history.length=Math.min(this.state.history.length,next.historyLimit);this.changed();}
  exportPresets(){return exportPresetBundle(this.state);}
  importPresets(json:string){const bundle=parsePresetBundle(json);this.state={...this.state,definitions:bundle.definitions,presets:bundle.presets,activePresetId:bundle.activePresetId,favorites:bundle.favorites};this.changed();}
}
function validateName(name:string){const cleaned=name.trim();if(!cleaned||cleaned.length>80)throw Error('Nome: use 1 a 80 caracteres.');return cleaned;}
function validateColor(value:string){if(!/^#[0-9a-fA-F]{6}$/.test(value))throw Error('Cor inválida.');return value;}
function cloneState(state:DiceState):DiceState {
  return {...state,definitions:state.definitions.map(d=>({...d})),presets:state.presets.map(p=>({...p,dice:p.dice.map(d=>({...d}))})),favorites:state.favorites.map(f=>({...f,terms:f.terms?.map(term=>({...term}))})),history:state.history.map(h=>({...h,rolls:[...h.rolls],parts:h.parts?.map(part=>({...part,rolls:[...part.rolls]}))})),settings:{...state.settings}};
}
const arsenalIcons:ArsenalIcon[]=['sword','shield','bow','staff','armor','potion','scroll','spark','dice','none'];
