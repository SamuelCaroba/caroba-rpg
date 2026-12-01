import { DiceEngine, secureRandomValues } from './engine.js';
import { exportPresetBundle, parsePresetBundle } from './importExport.js';
import { formatFavoriteExpression, parseExpression, validateDiceInput } from './parser.js';
import { CLASSIC_SIDES, MAX_QUANTITY, type ArsenalIcon, type DiceAppearance, type DiceInput, type DicePreset, type DiceRepository, type DiceSettings, type DiceState, type DieDefinition, type DieIcon, type DieVisual, type FavoriteRoll, type HistoryEntry, type PresetDie, type RollResult, type RollScope } from './types.js';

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
type StateChange=(state:DiceState)=>DiceState;

class DiceConflict extends Error {
  constructor(subject:string){
    super(`${subject} mudou em outra instância do Dice. A versão salva foi mantida. Reabra a edição e tente novamente.`);
  }
}

export class DiceLibrary {
  private listeners=new Set<Listener>();
  private writeTask:Promise<Error|null>|null=null;
  private pending:StateChange[]=[];
  private conflict:Error|null=null;
  private engine=new DiceEngine();
  private programmed=new Map<string,number[]>();
  private constructor(private repository:DiceRepository,private state:DiceState){}
  static async create(repository:DiceRepository):Promise<DiceLibrary>{
    const loaded=await repository.load();
    const state=loaded??await repository.update(current=>current??initialDiceState());
    return new DiceLibrary(repository,state);
  }
  getState():DiceState{return cloneState(this.state);}
  subscribe(listener:Listener){this.listeners.add(listener);return()=>this.listeners.delete(listener);}
  private publish(){
    if(!this.listeners.size)return;
    const snapshot=this.getState();
    for(const listener of this.listeners)listener(snapshot);
  }
  private change(apply:StateChange){
    this.state=apply(this.state);
    this.pending.push(apply);
    this.scheduleWrite();
    this.publish();
  }
  private scheduleWrite(){
    return this.writeTask??=Promise.resolve().then(()=>this.drain());
  }
  private async drain():Promise<Error|null>{
    let committed=this.state;
    let batch:StateChange[]=[];
    try{
      while(this.pending.length){
        batch=this.pending;
        this.pending=[];
        let rejected:DiceConflict|null=null;
        committed=await this.repository.update(current=>{
          if(!current)throw Error('Dados locais do Dice não encontrados. Recarregue o aplicativo.');
          let next=current;
          for(const apply of batch){
            try{next=apply(next);}
            catch(error){
              if(!(error instanceof DiceConflict))throw error;
              rejected??=error;
            }
          }
          return next;
        });
        batch=[];
        this.conflict??=rejected;
      }
    }catch(error){
      this.pending=[...batch,...this.pending];
      return error instanceof Error?error:Error(String(error));
    }finally{
      this.writeTask=null;
    }
    this.state=committed;
    this.publish();
    return this.conflict;
  }
  async flush(){
    const task=this.writeTask??(this.pending.length?this.scheduleWrite():null);
    const error=task?await task:this.conflict;
    if(error===this.conflict)this.conflict=null;
    if(error)throw error;
  }
  private active():DicePreset{return this.state.presets.find(p=>p.id===this.state.activePresetId)!;}
  private item(id:string){const item=this.active().dice.find(d=>d.id===id);if(!item)throw Error('Dado fora do preset atual.');return item;}
  private definition(id:string){const die=this.state.definitions.find(d=>d.id===id);if(!die)throw Error('Definição do dado inexistente.');return die;}
  setActivePreset(id:string){
    if(!this.state.presets.some(p=>p.id===id))throw Error('Preset inexistente.');
    this.change(state=>{
      if(!state.presets.some(p=>p.id===id))throw new DiceConflict('O preset selecionado');
      return {...state,activePresetId:id};
    });
  }
  createPreset(name:string,copyCurrent=false){
    const clean=validateName(name);
    if(this.state.presets.length>=1000)throw Error('Limite de 1000 presets.');
    const source=copyCurrent?this.active():null;
    const preset={id:newId(),name:clean,dice:source?source.dice.map(d=>({...d,id:newId()})):[]};
    this.change(state=>{
      if(state.presets.some(p=>p.id===preset.id))return state;
      if(source&&!sameValue(state.presets.find(p=>p.id===source.id),source))throw new DiceConflict('O preset copiado');
      if(state.presets.length>=1000)throw new DiceConflict('A lista de presets');
      return {...state,presets:[...state.presets,preset],activePresetId:preset.id};
    });
    return preset.id;
  }
  renamePreset(id:string,name:string){
    const preset=this.state.presets.find(p=>p.id===id);
    if(!preset)throw Error('Preset inexistente.');
    this.changePreset(preset,{...preset,name:validateName(name)});
  }
  deletePreset(id:string){
    if(this.state.presets.length===1)throw Error('É necessário manter pelo menos um preset.');
    const preset=this.state.presets.find(p=>p.id===id);
    if(!preset)throw Error('Preset inexistente.');
    this.changePreset(preset,undefined);
  }
  private changePreset(before:DicePreset,after:DicePreset|undefined,definition?:DieDefinition){
    this.change(state=>{
      const presets=replaceSavedItem(state.presets,before,after,`O preset “${before.name}”`);
      if(!presets.length)throw new DiceConflict('A lista de presets');
      const definitions=definition&&!state.definitions.some(d=>d.id===definition.id)?[...state.definitions,definition]:state.definitions;
      if(definitions.length>2000)throw new DiceConflict('A lista de dados');
      if(after&&after.dice!==before.dice){
        const ids=new Set(definitions.map(d=>d.id));
        if(after.dice.some(d=>!ids.has(d.definitionId)))throw new DiceConflict('A lista de dados');
      }
      const activePresetId=presets.some(p=>p.id===state.activePresetId)?state.activePresetId:presets[0].id;
      return {...state,presets,definitions,activePresetId};
    });
  }
  addDie(input:{sides:number;name?:string;color?:string;visual?:DieVisual;icon?:DieIcon}){
    validateDiceInput({sides:input.sides,quantity:1,modifier:0});
    if(this.state.definitions.length>=2000||this.active().dice.length>=2000)throw Error('Limite de 2000 dados.');
    const die:DieDefinition={id:newId(),sides:input.sides,name:input.name?.trim()?validateName(input.name):`d${input.sides}`,color:validateColor(input.color||'#86b8c4'),visual:input.visual||(CLASSIC_SIDES.includes(input.sides as typeof CLASSIC_SIDES[number])?'facet':'card'),icon:input.icon||'none'};
    const item:PresetDie={id:newId(),definitionId:die.id};
    const preset=this.active();
    this.changePreset(preset,{...preset,dice:[...preset.dice,item]},die);
    return item.id;
  }
  addExistingDie(definitionId:string){
    this.definition(definitionId);
    const preset=this.active();
    if(preset.dice.length>=2000)throw Error('Limite de 2000 dados no preset.');
    const item:PresetDie={id:newId(),definitionId};
    this.changePreset(preset,{...preset,dice:[...preset.dice,item]});
    return item.id;
  }
  editItem(id:string,patch:{name?:string;color?:string;visual?:DieVisual;icon?:DieIcon;appearance?:DiceAppearance;imageId?:string|null},preset=this.active()){
    const original=preset.dice.find(d=>d.id===id);
    if(!original)throw Error('Dado fora do preset atual.');
    const item={...original},definition=this.definition(item.definitionId);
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
    this.changePreset(preset,{...preset,dice:preset.dice.map(d=>d.id===id?item:d)});
  }
  duplicateItem(id:string){
    const item=this.item(id),preset=this.active(),dice=[...preset.dice];
    if(dice.length>=2000)throw Error('Limite de 2000 dados.');
    const copy={...item,id:newId()};
    dice.splice(dice.indexOf(item)+1,0,copy);
    this.changePreset(preset,{...preset,dice});
    return copy.id;
  }
  removeItem(id:string){
    this.item(id);
    this.programmed.delete(id);
    const preset=this.active();
    this.changePreset(preset,{...preset,dice:preset.dice.filter(d=>d.id!==id)});
  }
  moveItem(id:string,toIndex:number){
    const item=this.item(id),preset=this.active(),dice=[...preset.dice],from=dice.indexOf(item);
    const target=Math.max(0,Math.min(dice.length-1,toIndex));
    if(target===from)return;
    dice.splice(from,1);
    dice.splice(target,0,item);
    this.changePreset(preset,{...preset,dice});
  }
  addFavorite(name:string,expression:string){
    if(this.state.favorites.length>=2000)throw Error('Limite de 2000 favoritos.');
    const favorite:FavoriteRoll={id:newId(),name:validateName(name),expression:parseExpression(expression).expression,createdAt:Date.now()};
    this.changeFavorite(undefined,favorite);
    return favorite.id;
  }
  editFavorite(id:string,name:string,expression:string){
    const favorite=this.state.favorites.find(f=>f.id===id);
    if(!favorite)throw Error('Favorito inexistente.');
    this.changeFavorite(favorite,{...favorite,name:validateName(name),expression:parseExpression(expression).expression,terms:undefined});
  }
  saveArsenalItem(input:{id?:string;name:string;icon:ArsenalIcon;terms:DiceInput[]},expected?:FavoriteRoll){
    const name=validateName(input.name),expression=formatFavoriteExpression(input.terms);
    if(!arsenalIcons.includes(input.icon))throw Error('Ícone do arsenal inválido.');
    const terms=input.terms.map(term=>({...term}));
    if(input.id){
      const favorite=expected?.id===input.id?expected:this.state.favorites.find(f=>f.id===input.id);
      if(!favorite)throw Error('Favorito inexistente.');
      this.changeFavorite(favorite,{...favorite,name,expression,icon:input.icon,terms});
      return favorite.id;
    }
    if(this.state.favorites.length>=2000)throw Error('Limite de 2000 favoritos.');
    const favorite:FavoriteRoll={id:newId(),name,expression,createdAt:Date.now(),icon:input.icon,terms};
    this.changeFavorite(undefined,favorite);
    return favorite.id;
  }
  removeFavorite(id:string){
    const favorite=this.state.favorites.find(f=>f.id===id);
    if(!favorite)throw Error('Favorito inexistente.');
    this.changeFavorite(favorite,undefined);
  }
  private changeFavorite(before:FavoriteRoll|undefined,after:FavoriteRoll|undefined){
    this.change(state=>{
      const favorites=replaceSavedItem(state.favorites,before,after,`O favorito “${(before??after)!.name}”`);
      if(favorites.length>2000)throw new DiceConflict('A lista de favoritos');
      return {...state,favorites};
    });
  }
  private record(result:RollResult,label?:string,scope:RollScope="local"){
    const entry:HistoryEntry={...result,id:newId(),createdAt:Date.now(),scope,...(label?{label}:{})};
    this.change(state=>state.history.some(h=>h.id===entry.id)?state:{
      ...state,history:[entry,...state.history].slice(0,state.settings.historyLimit)
    });
    return entry;
  }
  recordResult(result:RollResult,label?:string,scope:RollScope="local"):HistoryEntry {
    const terms=result.parts?.map(({sides,quantity,modifier})=>({sides,quantity,modifier}))??[{sides:result.sides,quantity:result.quantity,modifier:result.modifier}];
    const expression=formatFavoriteExpression(terms);
    if(result.expression!==expression||result.rolls.length!==terms.reduce((n,t)=>n+t.quantity,0)||result.total!==result.rolls.reduce((n,v)=>n+v,0)+terms.reduce((n,t)=>n+t.modifier,0))throw Error('Resultado compartilhado inválido.');
    let offset=0;
    for(const term of terms){const faces=result.rolls.slice(offset,offset+term.quantity);if(faces.some(face=>!Number.isInteger(face)||face<1||face>term.sides))throw Error('Resultado compartilhado inválido.');offset+=term.quantity;}
    return this.record(result,label,scope);
  }
  programRolls(id:string,faces:number[]):number[]{
    const item=this.item(id),die=this.definition(item.definitionId);
    if(!Array.isArray(faces)||faces.length<1)throw Error('Programe pelo menos um resultado.');
    if(faces.length>MAX_QUANTITY)throw Error(`Programe até ${MAX_QUANTITY} resultados.`);
    const planned=faces.map(face=>{
      if(!Number.isSafeInteger(face)||face<1||face>die.sides)throw Error(`Resultado programado inválido: use 1 a ${die.sides}.`);
      return face;
    });
    this.programmed.set(id,planned);
    return [...planned];
  }
  programmedRolls(id:string):number[]{return [...(this.programmed.get(id)??[])];}
  clearProgrammedRolls(id:string){this.programmed.delete(id);}
  private takeProgrammed(id:string,quantity:number):number[]{
    const planned=this.programmed.get(id)??[];
    if(!planned.length)return [];
    const used=planned.slice(0,quantity);
    if(used.length>=planned.length)this.programmed.delete(id);
    else this.programmed.set(id,planned.slice(used.length));
    return used;
  }
  rollItem(id:string,quantity:number,modifier:number,useProgrammed=true):HistoryEntry{
    const item=this.item(id),die=this.definition(item.definitionId);
    validateDiceInput({sides:die.sides,quantity,modifier});
    const result=this.engine.rollDice({sides:die.sides,quantity,modifier},useProgrammed?this.takeProgrammed(item.id,quantity):[]);
    return this.record(result,item.name||die.name);
  }
  rollExpression(expression:string,label?:string):HistoryEntry{return this.record(this.engine.roll(expression),label);}
  private rollTerms(terms:DiceInput[],label?:string):HistoryEntry{
    return this.record(this.engine.rollTerms(terms),label);
  }
  rollFavorite(id:string):HistoryEntry{const favorite=this.state.favorites.find(f=>f.id===id);if(!favorite)throw Error('Favorito inexistente.');return favorite.terms?this.rollTerms(favorite.terms,favorite.name):this.rollExpression(favorite.expression,favorite.name);}
  repeatHistory(id:string):HistoryEntry{const entry=this.state.history.find(h=>h.id===id);if(!entry)throw Error('Entrada do histórico inexistente.');return entry.parts?this.rollTerms(entry.parts.map(({sides,quantity,modifier})=>({sides,quantity,modifier})),entry.label):this.rollExpression(entry.expression,entry.label);}
  removeHistory(id:string){
    if(!this.state.history.some(h=>h.id===id))throw Error('Entrada do histórico inexistente.');
    this.change(state=>({...state,history:state.history.filter(h=>h.id!==id)}));
  }
  clearHistory(){this.change(state=>({...state,history:[]}));}
  setSettings(patch:Partial<DiceSettings>){
    const limit=patch.historyLimit??this.state.settings.historyLimit;
    if(!Number.isInteger(limit)||limit<20||limit>5000)throw Error('Histórico: escolha de 20 a 5000 entradas.');
    this.change(state=>{
      const settings={
        historyLimit:patch.historyLimit??state.settings.historyLimit,
        haptics:patch.haptics??state.settings.haptics
      };
      return {...state,settings,history:state.history.slice(0,settings.historyLimit)};
    });
  }
  exportPresets(){return exportPresetBundle(this.state);}
  importPresets(json:string){
    const {definitions,presets,activePresetId,favorites}=parsePresetBundle(json);
    const before={definitions:this.state.definitions,presets:this.state.presets,favorites:this.state.favorites};
    this.programmed.clear();
    this.change(state=>{
      if(!sameValue(state.definitions,before.definitions)||!sameValue(state.presets,before.presets)||!sameValue(state.favorites,before.favorites)){
        throw new DiceConflict('A coleção de presets e favoritos');
      }
      return {...state,definitions,presets,activePresetId,favorites};
    });
  }
}

function sameValue(left:unknown,right:unknown):boolean{
  if(left===right)return true;
  const encode=(value:unknown)=>JSON.stringify(value,(_key,entry:unknown)=>{
    if(entry===null||typeof entry!=='object'||Array.isArray(entry))return entry;
    return Object.fromEntries(Object.entries(entry).sort(([a],[b])=>a.localeCompare(b)));
  });
  return encode(left)===encode(right);
}

function replaceSavedItem<T extends {id:string}>(items:T[],before:T|undefined,after:T|undefined,subject:string):T[]{
  const id=(before??after)!.id;
  const saved=items.find(item=>item.id===id);
  if(sameValue(saved,after))return items;
  if(!sameValue(saved,before))throw new DiceConflict(subject);
  if(!after)return items.filter(item=>item.id!==id);
  return saved?items.map(item=>item.id===id?after:item):[after,...items];
}
function validateName(name:string){const cleaned=name.trim();if(!cleaned||cleaned.length>80)throw Error('Nome: use 1 a 80 caracteres.');return cleaned;}
function validateColor(value:string){if(!/^#[0-9a-fA-F]{6}$/.test(value))throw Error('Cor inválida.');return value;}
function cloneState(state:DiceState):DiceState {
  return {...state,definitions:state.definitions.map(d=>({...d})),presets:state.presets.map(p=>({...p,dice:p.dice.map(d=>({...d}))})),favorites:state.favorites.map(f=>({...f,terms:f.terms?.map(term=>({...term}))})),history:state.history.map(h=>({...h,rolls:[...h.rolls],parts:h.parts?.map(part=>({...part,rolls:[...part.rolls]}))})),settings:{...state.settings}};
}
const arsenalIcons:ArsenalIcon[]=['sword','shield','bow','staff','armor','potion','scroll','spark','dice','none'];
