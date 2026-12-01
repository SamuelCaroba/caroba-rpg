import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DiceLibrary, MAX_MODIFIER, MAX_QUANTITY, MAX_SIDES, newId, parseExpression, parsePresetBundle, validateDiceInput, type DiceInput, type DicePreset, type DiceRepository, type DiceState, type FavoriteRoll, type HistoryEntry, type PresetDie, type RollResult, type RollScope } from '@caroba/dice-core';
import { IndexedDbDiceRepository } from './storage';
import { ArsenalBoundary } from './ArsenalBoundary';
import { DieCard } from './DieCard';
import { DiceDialog } from './DiceDialog';
import { dieColor } from './diceColor';
import { ArsenalEditor } from './ArsenalEditor';
import { ArsenalIconArt } from './ArsenalIcon';
import { dispatchRoll, rollDestinations } from './rollChannel';
import { DiceArt } from './DiceArt';
import { appearanceForDie, defaultDiceAppearance, modelsForDie } from './diceVisualModels';
import { checkDieImage, useDieImage } from './DieImage';
import { formatProgrammedRolls, parseProgrammedRolls } from './programRolls';
import type { DiceAppearance } from '@caroba/dice-core';
import './style.css';

type Screen='dice'|'history'|'favorites';
type Dialog='presets'|'addDie'|'dieAdded'|'existingDie'|'editDie'|'options'|'createPreset'|'editPreset'|'settings'|'importReview'|'program'|'programPicker'|null;
type DieFormState={sides:string;name:string;color:string;appearance:DiceAppearance;imageId?:string};
const emptyDie:DieFormState={sides:'',name:'',color:'#55595b',appearance:defaultDiceAppearance};

class MemoryDiceRepository implements DiceRepository {
  private state:DiceState|null=null;
  async load(){return this.state;}
  async update(apply:(current:DiceState|null)=>DiceState){
    return this.state=apply(this.state);
  }
}

// Start reading saved dice while React mounts; never show or save temporary defaults.
const startupRepository=new IndexedDbDiceRepository();
const startupLibrary=DiceLibrary.create(startupRepository)
  .then(instance=>({instance,persistent:true}))
  .catch(async()=>({instance:await DiceLibrary.create(new MemoryDiceRepository()),persistent:false}));

function App(){
  const library=useRef<DiceLibrary|null>(null),fileInput=useRef<HTMLInputElement|null>(null),menuButton=useRef<HTMLButtonElement|null>(null);
  const repository=useRef(startupRepository);
  const editedDicePreset=useRef<DicePreset|null>(null);
  const imageInput=useRef<HTMLInputElement|null>(null);
  const [chosenImage,setChosenImage]=useState<File|null>(null);
  const [imagePreview,setImagePreview]=useState<string|null>(null);
  const loadImage=useRef((id:string)=>repository.current.loadImage(id)).current;
  const [menuPosition,setMenuPosition]=useState({top:62,left:12});
  const [state,setState]=useState<DiceState|null>(null),[startupError,setStartupError]=useState(''),[error,setError]=useState('');
  const [screen,setScreen]=useState<Screen>('dice'),[dialog,setDialog]=useState<Dialog>(null),[menu,setMenu]=useState(false);
  const [itemId,setItemId]=useState(''),[editingFavorite,setEditingFavorite]=useState<FavoriteRoll|'new'|null>(null),[result,setResult]=useState<HistoryEntry|null>(null);
  const [editingDice,setEditingDice]=useState(false);
  const [quantityText,setQuantityText]=useState('1'),[modifierText,setModifierText]=useState('+0');
  const [planned,setPlanned]=useState<Record<string,number[]>>({}),[programText,setProgramText]=useState('');
  const [visibleHistoryCount,setVisibleHistoryCount]=useState(100);
  const [dieForm,setDieForm]=useState<DieFormState>(emptyDie),[presetName,setPresetName]=useState(''),[copyPreset,setCopyPreset]=useState(false);
  const storedPreview=useDieImage(dialog==='editDie'&&!chosenImage?dieForm.imageId:undefined,loadImage);
  useEffect(()=>{if(!chosenImage){setImagePreview(null);return;}const url=URL.createObjectURL(chosenImage);setImagePreview(url);return()=>URL.revokeObjectURL(url);},[chosenImage]);
  const [historyLimit,setHistoryLimit]=useState('500'),[haptics,setHaptics]=useState(false),[reorder,setReorder]=useState(false),[dropIndex,setDropIndex]=useState<number|null>(null);
  const [storageMessage,setStorageMessage]=useState('');
  const [storageFailed,setStorageFailed]=useState(false);
  useEffect(()=>{
    const back=(event:Event)=>{
      if(event.defaultPrevented)return;
      const keyboard=event instanceof KeyboardEvent;
      if(keyboard&&event.key!=='Escape')return;
      if(result)setResult(null);
      else if(dialog)setDialog(null);
      else if(editingFavorite)setEditingFavorite(null);
      else if(menu){setMenu(false);menuButton.current?.focus();}
      else if(screen==='dice'&&(editingDice||reorder)){
        setEditingDice(false);setReorder(false);menuButton.current?.focus();
      }else if(!keyboard&&screen!=='dice')setScreen('dice');
      else return;
      event.preventDefault();
    };
    window.addEventListener('caroba:back',back);
    window.addEventListener('keydown',back);
    return()=>{
      window.removeEventListener('caroba:back',back);
      window.removeEventListener('keydown',back);
    };
  },[dialog,result,editingFavorite,menu,screen,editingDice,reorder]);
  useEffect(()=>{if(screen!=='dice'){setEditingDice(false);setReorder(false);}},[screen]);
  const roomConnectedRef=useRef(false);
  const [roomConnected,setRoomConnected]=useState(false);
  const [rollScope,setRollScope]=useState<RollScope>("local");
  const screenScroll=useRef<Record<Screen,number>>({dice:0,history:0,favorites:0});
  const restoreScroll=(screen:Screen)=>(element:HTMLElement|null)=>{if(element)element.scrollTop=screenScroll.current[screen];};
  const pending=useRef(new Map<string,{label?:string;timer:number;scope:Exclude<RollScope,"local">}>());
  const sheetRollHandler=useRef<(expression:string,label:string,scope:'local'|'table'|'gm')=>void>(()=>{});
  const [importCandidate,setImportCandidate]=useState<{json:string;presets:number;dice:number}|null>(null);
  useEffect(()=>{
    let active=true,unsubscribe:(()=>void)|undefined;
    const ready=(instance:DiceLibrary)=>{
      if(!active)return;library.current=instance;setState(instance.getState());unsubscribe=instance.subscribe(setState);
      if(window.parent!==window)window.parent.postMessage({source:'caroba-dice',type:'ready'},location.origin);
    };
    startupLibrary.then(({instance,persistent})=>{
      ready(instance);
      if(active&&!persistent)setStorageFailed(true);
    }).catch(e=>{if(active)setStartupError(message(e));});
    return()=>{active=false;unsubscribe?.();};
  },[]);
  useEffect(()=>{
    if(window.parent===window)return;
    const receive=(event:MessageEvent)=>{
      if(event.origin!==location.origin||event.source!==window.parent||event.data?.source!=='caroba-rpg')return;
      if(event.data.type==='session'){
        const connected=Boolean(event.data.connected);
        roomConnectedRef.current=connected;
        setRoomConnected(connected);
        if(!connected&&pending.current.size){
          for(const request of pending.current.values())clearTimeout(request.timer);
          pending.current.clear();
          setError('Conexão perdida antes da confirmação. Confira as rolagens da sessão ao reconectar ou selecione Só eu para rolar localmente.');
        }
      }
      if(event.data.type==='navigate'&&['dice','history','favorites'].includes(event.data.screen)){
        const next=event.data.screen as Screen;
        if(next!=='favorites')setEditingFavorite(null);
        setScreen(next);
      }
      if(event.data.type==='sheetRoll'&&typeof event.data.expression==='string'&&typeof event.data.label==='string'&&['local','table','gm'].includes(event.data.scope))sheetRollHandler.current(event.data.expression,event.data.label,event.data.scope);
      if(event.data.type==='gridQuickRoll'&&typeof event.data.expression==='string'){
        try{
          const entry=library.current!.rollExpression(event.data.expression);
          void library.current!.flush().catch(e=>setError(message(e)));
          window.parent.postMessage({source:'caroba-dice',type:'gridRollResult',result:{expression:entry.expression,rolls:entry.rolls,total:entry.total}},location.origin);
        }catch(e){setError(message(e));}
      }
      if(event.data.type==='rollRejected'){
        const request=pending.current.get(event.data.requestId);
        if(!request)return;
        clearTimeout(request.timer);pending.current.delete(event.data.requestId);
        setError(event.data.message);
      }
      if(event.data.type==='rollResult'){
        const item=pending.current.get(event.data.requestId);if(!item||event.data.roll?.scope!==item.scope)return;
        clearTimeout(item.timer);pending.current.delete(event.data.requestId);
        try{const entry=library.current!.recordResult(event.data.roll.result as RollResult,item.label,item.scope);setResult(entry);void library.current!.flush().catch(e=>setError(message(e)));}
        catch(e){setError(message(e));}
      }
    };
    window.addEventListener('message',receive);
    return()=>{window.removeEventListener('message',receive);for(const item of pending.current.values())clearTimeout(item.timer);pending.current.clear();};
  },[]);
  useEffect(()=>{if(window.parent!==window)window.parent.postMessage({source:'caroba-dice',type:'navigation',screen},location.origin);},[screen]);
  function run<T>(fn:()=>T):T|undefined {try{setError('');const value=fn();void library.current?.flush().catch(e=>setError(message(e)));return value;}catch(e){setError(message(e));return undefined;}}
  function apply(fn:()=>void):boolean {try{setError('');fn();void library.current?.flush().catch(e=>setError(message(e)));return true;}catch(e){setError(message(e));return false;}}
  function syncPlanned(){
    const lib=library.current;if(!lib)return;
    const current=lib.getState(),preset=current.presets.find(p=>p.id===current.activePresetId),next:Record<string,number[]>={};
    for(const item of preset?.dice??[]){const faces=lib.programmedRolls(item.id);if(faces.length)next[item.id]=faces;}
    setPlanned(next);
  }
  useEffect(()=>{syncPlanned();},[state]);
  function close(){setDialog(null);setResult(null);}
  function requestRoomRoll(terms:DiceInput[],label:string|undefined,destination:'table'|'gm'){
    if(!roomConnectedRef.current||window.parent===window){setError('Sala desconectada. Aguarde a reconexão.');return;}
    try{terms.forEach(validateDiceInput);}catch(e){setError(message(e));return;}
    if(terms.reduce((n,t)=>n+t.quantity,0)>1000){setError('Na sala, use até 1000 dados por rolagem.');return;}
    const requestId=newId();
    const timer=window.setTimeout(()=>{pending.current.delete(requestId);setError('A mesa não respondeu à rolagem. Tente novamente.');},10000);
    pending.current.set(requestId,{label,timer,scope:destination});
    window.parent.postMessage({source:'caroba-dice',type:'rollRequest',requestId,scope:destination,terms,label},location.origin);
  }
  function routeRoll(scope:RollScope, input:()=>{terms:DiceInput[];label?:string}, local:()=>HistoryEntry, vibrate=false){
    setError('');
    try{
      dispatchRoll(scope,roomConnectedRef.current,()=>{
        const entry=run(local);
        if(entry){
          setResult(entry);
          if(vibrate&&state?.settings.haptics&&navigator.vibrate)navigator.vibrate(12);
        }
      },()=>{
        const {terms,label}=input();
        requestRoomRoll(terms,label,scope as 'table'|'gm');
      });
    }catch(error){setError(message(error));}
  }
  function rollItem(id:string){const n=Number(quantityText),m=Number(modifierText);routeRoll(rollScope,()=>{
    const item=active?.dice.find(d=>d.id===id),definition=state?.definitions.find(d=>d.id===item?.definitionId);
    if(!definition)throw Error('Dado fora do preset atual.');
    return {terms:[{sides:definition.sides,quantity:n,modifier:m}],label:item?.name||definition.name};
  },()=>library.current!.rollItem(id,n,m),true);}
  function rollFavorite(id:string){routeRoll(rollScope,()=>{
    const favorite=state?.favorites.find(f=>f.id===id);
    if(!favorite)throw Error('Favorito inexistente.');
    return {terms:favorite.terms??[parseExpression(favorite.expression)],label:favorite.name};
  },()=>library.current!.rollFavorite(id),true);}
  function repeatRoll(entry:HistoryEntry){const repeated=run(()=>library.current!.repeatHistory(entry.id));if(repeated)setResult(repeated);}
  sheetRollHandler.current=(expression,label,destination)=>{
    setScreen('dice');
    routeRoll(destination,()=>({terms:[parseExpression(expression)],label}),()=>library.current!.rollExpression(expression,label));
  };
  function openAdd(){setChosenImage(null);setDieForm({...emptyDie});setDialog('addDie');setMenu(false);}
  function openEdit(id:string){
    const item=active?.dice.find(d=>d.id===id),die=state?.definitions.find(d=>d.id===item?.definitionId);
    if(!active||!item||!die)return;
    editedDicePreset.current=active;
    setChosenImage(null);setItemId(id);setDieForm({sides:String(die.sides),name:item.name??die.name,color:dieColor(item,die),appearance:appearanceForDie(item,die),imageId:item.imageId});setDialog('editDie');
  }
  function openOptions(id:string){setItemId(id);setDialog('options');}
  function openProgram(id:string){
    const item=active?.dice.find(d=>d.id===id);
    if(!item)return;
    setError('');setItemId(id);setProgramText(formatProgrammedRolls(planned[id]??[]));setDialog('program');
  }
  function saveProgram(){
    if(!selectedDefinition)return;
    const faces=run(()=>library.current!.programRolls(itemId,parseProgrammedRolls(programText,selectedDefinition.sides)));
    if(!faces)return;
    syncPlanned();setDialog(null);
  }
  function clearProgram(){
    if(!apply(()=>library.current!.clearProgrammedRolls(itemId)))return;
    syncPlanned();setProgramText('');setDialog(null);
  }
  async function saveDie(){
    if(dialog==='addDie'){
      const id=run(()=>library.current!.addDie({sides:Number(dieForm.sides)}));
      if(id){setItemId(id);setDialog('dieAdded');setReorder(false);}
      return;
    }
    const preset=editedDicePreset.current;
    if(!preset)return;
    try{
      setError('');let imageId=dieForm.imageId??null;
      const previousImageId=preset.dice.find(item=>item.id===itemId)?.imageId;
      if(chosenImage){imageId=newId();await repository.current.saveImage(imageId,chosenImage);}
      library.current!.editItem(itemId,{name:dieForm.name,color:dieForm.color,appearance:dieForm.appearance,imageId,visual:dieForm.appearance==='generic'?'card':'facet',icon:'none'},preset);
      await library.current!.flush();
      if(previousImageId&&previousImageId!==imageId)await repository.current.deleteImage(previousImageId);
      setDialog(null);setChosenImage(null);setReorder(false);
    }catch(e){setError(message(e));}
  }
  function openFavorite(existing?:FavoriteRoll){setEditingFavorite(existing??'new');}
  function exportPresets(){const json=library.current!.exportPresets(),url=URL.createObjectURL(new Blob([json],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='caroba-dice-presets.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),30_000);setMenu(false);}
  async function loadImport(file:File){try{if(file.size>2_000_000)throw Error('Arquivo maior que 2 MB.');const json=await file.text(),bundle=parsePresetBundle(json);setImportCandidate({json,presets:bundle.presets.length,dice:bundle.definitions.length});setDialog('importReview');}catch(e){setError(message(e));}}
  const active=state?.presets.find(p=>p.id===state.activePresetId);
  const selectedItem=active?.dice.find(d=>d.id===itemId),selectedDefinition=state?.definitions.find(d=>d.id===selectedItem?.definitionId);
  function menuAction(action:()=>void){menuButton.current?.focus();setMenu(false);action();}
  const storageWarning=storageFailed&&<p className="dice-storage-notice" role="status">Armazenamento local indisponível. Alterações duram só até fechar esta página.</p>;
  if(startupError)return <main className="startup"><h1>Caroba Dice</h1><p>{startupError}</p><p>Confira se o navegador permite armazenamento local e recarregue a página.</p></main>;
  if(!state||!active)return <div className={`dice-app ${window.parent!==window?'embedded':''}`} aria-busy="true" aria-label="Preparando Dice"><header className="app-header"><div className="brand-copy"><strong>CAROBA DICE</strong><span>Clássico · toque e role</span></div><button className="header-menu" aria-label="Abrir menu" disabled>⋮</button></header></div>;
  if(editingFavorite)return <div className={`dice-app ${window.parent!==window?'embedded':''}`}><ArsenalBoundary onReset={()=>{setEditingFavorite(null);setScreen('favorites');}}><ArsenalEditor key={editingFavorite==='new'?'new':editingFavorite.id} favorite={editingFavorite==='new'?undefined:editingFavorite} definitions={state.definitions} onBack={()=>setEditingFavorite(null)} onSave={input=>{if(apply(()=>library.current!.saveArsenalItem(input,editingFavorite==='new'?undefined:editingFavorite)))setEditingFavorite(null);}}/></ArsenalBoundary>{storageWarning}{error&&<button className="error-toast" role="alert" onClick={()=>setError('')}>{error} ×</button>}</div>;
  return <div className={`dice-app ${window.parent!==window?'embedded':''}`}>
    <header className="app-header"><div className="brand-copy"><strong>CAROBA DICE</strong><span>{screen==='dice'?`${active.name} · toque e role`:screen==='history'?'Suas rolagens':'Rolagens salvas'}</span></div>{window.parent!==window&&<button className="back-to-rpg" onClick={()=>window.parent.postMessage({source:'caroba-dice',type:'back'},location.origin)}>← Mesa RPG</button>}<button ref={menuButton} className="header-menu" aria-label="Abrir menu" aria-expanded={menu} onClick={()=>{const rect=menuButton.current?.getBoundingClientRect();if(rect)setMenuPosition({top:rect.bottom+4,left:Math.max(8,Math.min(window.innerWidth-268,rect.left+rect.width/2-130))});setMenu(!menu);}}>⋮</button></header>
    {!result&&storageWarning}
    {menu&&<><button className="menu-shade" aria-label="Fechar menu" onClick={()=>setMenu(false)}/><nav className="menu-list" style={menuPosition} aria-label="Menu do Dice">
      <button onClick={()=>menuAction(()=>setDialog('presets'))}>Preset de dados</button>
      <button onClick={()=>menuAction(()=>{setPresetName('');setCopyPreset(false);setDialog('createPreset');})}>Criar novo preset</button>
      <button onClick={()=>menuAction(openAdd)}>Adicionar dado</button>
      <button onClick={()=>menuAction(()=>{setScreen('dice');setReorder(false);setEditingDice(true);})}>Editar dados</button>
      <button onClick={()=>menuAction(()=>{setError('');setDialog('programPicker');})}>Programar resultados</button>
      <button onClick={()=>menuAction(()=>{setHistoryLimit(String(state.settings.historyLimit));setHaptics(state.settings.haptics);setDialog('settings');})}>Configurações</button>
    </nav></>}
    <input ref={fileInput} tabIndex={-1} className="visually-hidden" type="file" accept="application/json,.json" onChange={e=>{const file=e.target.files?.[0];if(file)void loadImport(file);e.target.value='';}}/>
    {(screen==='dice'||screen==='favorites')&&(roomConnected||rollScope!=='local')&&<label className="roll-destination">
      Destino da rolagem
      <select value={rollScope} onChange={event=>setRollScope(event.target.value as RollScope)}>
        <option value="local">Só eu</option><option value="table">Mesa</option><option value="gm">Só GM</option>
      </select>
    </label>}
    {screen==='dice'&&<>
      {editingDice&&<div className="reorder-banner"><span>Toque em um dado para personalizar.</span><button onClick={()=>{setEditingDice(false);menuButton.current?.focus();}}>Concluir</button></div>}
      {reorder&&<div className="reorder-banner"><span>Segure e arraste um dado para mudar a ordem. Segure e solte para ver outras opções.</span><button onClick={()=>setReorder(false)}>Concluir</button></div>}
      <main className="dice-scroll" ref={restoreScroll('dice')} onScroll={event=>{screenScroll.current.dice=event.currentTarget.scrollTop;}}><div className="dice-grid">{active.dice.map((item,index)=>{const definition=state.definitions.find(d=>d.id===item.definitionId);return definition&&<DieCard key={item.id} item={item} definition={definition} index={index} reorder={reorder} dropIndex={dropIndex} onRoll={editingDice?openEdit:rollItem} editing={editingDice} onOptions={openOptions} programmed={planned[item.id]} onMove={(id,to)=>run(()=>library.current!.moveItem(id,to))} onDropHint={setDropIndex} loadImage={loadImage}/>;})}</div>
        {active.dice.length===0&&<div className="empty-state"><strong>Preset vazio</strong><p>Adicione um dado para começar.</p><button onClick={openAdd}>+ Adicionar dado</button></div>}
      </main>
      <footer className="roll-controls"><div className="control"><label htmlFor="quantity">Quantidade</label><div className="stepper"><button aria-label="Diminuir quantidade" onClick={()=>setQuantityText(String(Math.max(1,Number(quantityText||1)-1)))}>−</button><input id="quantity" inputMode="numeric" type="text" value={quantityText} onChange={e=>{if(/^\d*$/.test(e.target.value))setQuantityText(e.target.value);}} onBlur={()=>setQuantityText(String(Math.max(1,Math.min(MAX_QUANTITY,Number(quantityText)||1))))}/><button aria-label="Aumentar quantidade" onClick={()=>setQuantityText(String(Math.min(MAX_QUANTITY,Number(quantityText||1)+1)))}>+</button></div></div><div className="control"><label htmlFor="modifier">Modificador</label><div className="stepper"><button aria-label="Diminuir modificador" onClick={()=>setModifierText(signed(Math.max(-MAX_MODIFIER,Number(modifierText||0)-1)))}>−</button><input id="modifier" inputMode="numeric" type="text" value={modifierText} onChange={e=>{if(/^[+-]?\d*$/.test(e.target.value))setModifierText(e.target.value);}} onFocus={e=>e.target.select()} onBlur={()=>setModifierText(signed(Math.max(-MAX_MODIFIER,Math.min(MAX_MODIFIER,Number(modifierText)||0))))}/><button aria-label="Aumentar modificador" onClick={()=>setModifierText(signed(Math.min(MAX_MODIFIER,Number(modifierText||0)+1)))}>+</button></div></div></footer>
    </>}
    {screen==='history'&&<main className="list-screen" ref={restoreScroll('history')} onScroll={event=>{screenScroll.current.history=event.currentTarget.scrollTop;}}><div className="section-heading"><h1>Histórico</h1><button disabled={!state.history.length} onClick={()=>{if(confirm('Limpar todo o histórico?'))run(()=>library.current!.clearHistory());}}>Limpar</button></div>{state.history.length===0?<div className="empty-state">As rolagens aparecerão aqui.</div>:<>{state.history.slice(0,visibleHistoryCount).map(h=><article className="history-row" key={h.id}><button className="history-details" onClick={()=>setResult(h)} aria-label={`Ver detalhes de ${h.expression}`}><span><time>{new Date(h.createdAt).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</time>{h.scope&&<small>{rollDestinations[h.scope]}</small>}<strong>{h.label?`${h.label} · `:''}{h.expression}</strong><small>{h.rolls.slice(0,24).join(', ')}{h.rolls.length>24?` … +${h.rolls.length-24}`:''}</small></span><b>{h.total}</b></button><div className="row-actions"><button onClick={()=>repeatRoll(h)}>Repetir</button><button aria-label={`Remover rolagem ${h.expression}`} onClick={()=>run(()=>library.current!.removeHistory(h.id))}>×</button></div></article>)}{visibleHistoryCount<state.history.length&&<button className="load-more" onClick={()=>setVisibleHistoryCount(count=>count+100)}>Mostrar mais rolagens</button>}</>}</main>}
    {screen==='favorites'&&<main className="list-screen" ref={restoreScroll('favorites')} onScroll={event=>{screenScroll.current.favorites=event.currentTarget.scrollTop;}}><div className="section-heading"><h1>Arsenal</h1><button onClick={()=>openFavorite()}>+ Salvar rolagem</button></div><ArsenalBoundary onReset={()=>setScreen('dice')}>{state.favorites.length===0?<div className="empty-state">Salve uma rolagem para acessá-la com um toque.</div>:state.favorites.map(f=><article className="favorite-row" key={f.id}><button className="favorite-roll" onClick={()=>rollFavorite(f.id)}><ArsenalIconArt icon={f.icon??'sword'}/><span><strong>{f.name}</strong><small>{f.expression}</small></span></button><button aria-label={`Editar ${f.name}`} onClick={()=>openFavorite(f)}>Editar</button><button aria-label={`Remover ${f.name}`} onClick={()=>run(()=>library.current!.removeFavorite(f.id))}>×</button></article>)}</ArsenalBoundary></main>}
    <nav className="bottom-nav" aria-label="Áreas do Caroba Dice"><button className={screen==='dice'?'active':''} aria-current={screen==='dice'?'page':undefined} onClick={()=>setScreen('dice')}><span className="nav-icon" aria-hidden="true">◇</span><span>Dados</span></button><button className={screen==='history'?'active':''} aria-current={screen==='history'?'page':undefined} onClick={()=>setScreen('history')}><span className="nav-icon" aria-hidden="true">▤</span><span>Histórico</span></button><button className={screen==='favorites'?'active':''} aria-current={screen==='favorites'?'page':undefined} onClick={()=>setScreen('favorites')}><span className="nav-icon" aria-hidden="true">✦</span><span>Arsenal</span></button></nav>
    {dialog&&<DiceDialog title={dialogTitle(dialog)} onClose={()=>setDialog(null)}>
      {(dialog==='editDie'||dialog==='addDie')&&storageWarning}
      {error&&<p className="dice-dialog-error" role="alert">{error}</p>}
      {dialog==='presets'&&<div className="dialog-body preset-list">{state.presets.map(p=><button key={p.id} onClick={()=>{run(()=>library.current!.setActivePreset(p.id));setDialog(null);setScreen('dice');}}><span>{p.id===active.id?'✓':' '}</span>{p.name}<small>{p.dice.length} dados</small></button>)}<button className="primary" onClick={()=>{setPresetName('');setCopyPreset(false);setDialog('createPreset');}}>+ Novo preset</button></div>}
      {(dialog==='addDie'||dialog==='editDie')&&<div className="dialog-body form">
        {dialog==='addDie'?<label>Número de lados<input data-initial-focus inputMode="numeric" type="number" min="1" max={MAX_SIDES} value={dieForm.sides} onChange={e=>setDieForm({...dieForm,sides:e.target.value})} placeholder="14000"/></label>:<>
          <p className="option-subtitle">d{selectedDefinition?.sides}</p>
          <label>Nome opcional<input maxLength={80} value={dieForm.name} onChange={e=>setDieForm({...dieForm,name:e.target.value})} placeholder="Ex.: Cientista"/></label>
          <div className="appearance-heading">Aparência</div>
          <div className="appearance-current" aria-label="Prévia da aparência atual">
            {dieForm.imageId||chosenImage?<img src={imagePreview||storedPreview||undefined} alt="Imagem personalizada do dado"/>:<DiceArt sides={selectedDefinition?.sides??0} color={dieForm.color} icon="none" visual={dieForm.appearance==='generic'?'card':'facet'} appearance={dieForm.appearance}/>}<span>{dieForm.imageId||chosenImage?'Imagem personalizada':modelsForDie(selectedDefinition?.sides??0).find(model=>model.id===dieForm.appearance)?.name}</span>
          </div>
          <div className="appearance-grid" role="group" aria-label="Modelos de aparência">
            {modelsForDie(selectedDefinition?.sides??0).map(model=><button key={model.id} className={`appearance-option ${!dieForm.imageId&&!chosenImage&&dieForm.appearance===model.id?'selected':''}`} aria-pressed={!dieForm.imageId&&!chosenImage&&dieForm.appearance===model.id} onClick={()=>{setChosenImage(null);setDieForm(current=>({...current,appearance:model.id,imageId:undefined}));}}><DiceArt sides={selectedDefinition?.sides??0} color={dieForm.color} icon="none" visual={model.id==='generic'?'card':'facet'} appearance={model.id}/><span>{model.name}</span></button>)}
            <button className={`appearance-option image-option ${dieForm.imageId||chosenImage?'selected':''}`} aria-pressed={Boolean(dieForm.imageId||chosenImage)} disabled={storageFailed} onClick={()=>imageInput.current?.click()}>{imagePreview||storedPreview?<img src={imagePreview||storedPreview||undefined} alt=""/>:<span className="image-plus">＋</span>}<span>{storageFailed?'Imagem indisponível':'Imagem personalizada'}</span></button>
          </div>
          <input ref={imageInput} tabIndex={-1} className="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" onChange={e=>{const file=e.target.files?.[0];if(file)void checkDieImage(file).then(()=>{setChosenImage(file);setDieForm(current=>({...current,imageId:undefined}));}).catch(err=>setError(message(err)));e.target.value='';}}/>
          <label>Cor<input type="color" value={dieForm.color} onChange={e=>setDieForm({...dieForm,color:e.target.value})}/></label>
          <button className="secondary" onClick={()=>{if(selectedDefinition){setChosenImage(null);setDieForm(current=>({...current,color:dieColor({id:'',definitionId:selectedDefinition.id},selectedDefinition),appearance:defaultDiceAppearance,imageId:undefined}));}}}>Voltar ao padrão</button>
        </>}
        {dialog==='addDie'&&<button className="primary" onClick={()=>void saveDie()}>Adicionar dado</button>}
      </div>}
      {dialog==='editDie'&&<div className="dialog-actions"><button className="primary" onClick={()=>void saveDie()}>Salvar dado</button></div>}
      {dialog==='dieAdded'&&<div className="dialog-body form">
        <p>Seu dado já está na grade.</p>
        <button className="primary" data-initial-focus onClick={()=>openEdit(itemId)}>Personalizar</button>
        <button className="secondary" onClick={()=>setDialog(null)}>Concluir</button>
      </div>}
      {dialog==='existingDie' &&<div className="dialog-body preset-list">{state.definitions.map(d=><button key={d.id} onClick={()=>{if(run(()=>library.current!.addExistingDie(d.id))){setDialog(null);}}}><span>✦</span>{d.name}<small>d{d.sides}</small></button>)}</div>}
      {dialog==='options'&&selectedItem&&selectedDefinition&&<div className="dialog-body option-list"><p className="option-subtitle">{selectedItem.name||selectedDefinition.name} · d{selectedDefinition.sides}</p><button onClick={()=>openEdit(itemId)}>Editar</button><button onClick={()=>openProgram(itemId)}>Programar resultados{planned[itemId]?.length?` · ${planned[itemId].length} na fila`:''}</button><button onClick={()=>{setDialog(null);setEditingDice(false);setReorder(true);}}>Mover arrastando</button><button className="danger" onClick={()=>{run(()=>library.current!.removeItem(itemId));setDialog(null);}}>Remover do preset</button></div>}
      {dialog==='programPicker'&&<div className="dialog-body preset-list">{active.dice.length===0?<p>Adicione um dado ao preset para programar resultados.</p>:active.dice.map(item=>{const definition=state.definitions.find(d=>d.id===item.definitionId),queue=planned[item.id];return definition&&<button key={item.id} onClick={()=>openProgram(item.id)}><span>◇</span>{item.name||definition.name}<small>d{definition.sides}{queue?.length?` · ${queue.length} na fila`:''}</small></button>;})}</div>}
      {dialog==='program'&&selectedItem&&selectedDefinition&&<div className="dialog-body form">
        <p className="option-subtitle">{selectedItem.name||selectedDefinition.name} · d{selectedDefinition.sides}</p>
        <label>Resultados na ordem<input data-initial-focus autoComplete="off" value={programText} onChange={e=>setProgramText(e.target.value)} placeholder="1, 1, 2"/></label>
        <small>Separe por vírgula, espaço ou linha. Use 3x1 para repetir o mesmo resultado. A fila é usada uma rolagem por vez; ao acabar, o dado volta a ser sorteado.</small>
        <p>Vale apenas para “Só eu”. Em Mesa ou Só GM quem sorteia é o servidor.</p>
        <button className="primary" onClick={saveProgram}>Salvar programação</button>
        {planned[itemId]?.length?<button className="secondary" onClick={clearProgram}>Limpar fila</button>:null}
      </div>}
      {dialog==='createPreset'&&<div className="dialog-body form"><label>Nome do preset<input data-initial-focus maxLength={80} value={presetName} onChange={e=>setPresetName(e.target.value)} placeholder="Meu RPG"/></label><label className="checkbox"><input type="checkbox" checked={copyPreset} onChange={e=>setCopyPreset(e.target.checked)}/> Copiar dados do preset atual</label><button className="primary" onClick={()=>{const id=run(()=>library.current!.createPreset(presetName,copyPreset));if(id){setDialog(null);setScreen('dice');}}}>Criar preset</button></div>}
      {dialog==='editPreset'&&<div className="dialog-body form"><label>Nome<input data-initial-focus maxLength={80} value={presetName} onChange={e=>setPresetName(e.target.value)}/></label><button className="primary" onClick={()=>{if(apply(()=>library.current!.renamePreset(active.id,presetName)))setDialog(null);}}>Salvar nome</button><p>Para editar um dado, segure-o. A ordem pode ser alterada no menu Reorganizar dados.</p><button className="danger" disabled={state.presets.length===1} onClick={()=>{if(confirm(`Excluir o preset ${active.name}? Os dados em outros presets serão mantidos.`)){if(apply(()=>library.current!.deletePreset(active.id)))setDialog(null);}}}>Excluir preset</button></div>}
      {dialog==='settings'&&<div className="dialog-body form"><label>Limite do histórico (20 a 5000)<input inputMode="numeric" type="number" min="20" max="5000" value={historyLimit} onChange={e=>setHistoryLimit(e.target.value)}/></label><label className="checkbox"><input type="checkbox" checked={haptics} onChange={e=>setHaptics(e.target.checked)}/> Vibração curta ao rolar (se disponível)</label><button className="primary" onClick={()=>{if(apply(()=>library.current!.setSettings({historyLimit:Number(historyLimit),haptics})))setDialog(null);}}>Salvar configurações</button><button className="secondary" onClick={async()=>{try{if(!navigator.storage?.persist)throw Error('Seu navegador não oferece esta opção aqui.');const granted=await navigator.storage.persist();setStorageMessage(granted?'Armazenamento persistente ativado.':'O navegador não concedeu armazenamento persistente. Exporte presets para backup.');}catch(e){setStorageMessage(message(e));}}}>Solicitar armazenamento persistente</button>{storageMessage&&<small>{storageMessage}</small>}</div>}
      {dialog==='importReview'&&importCandidate&&<div className="dialog-body form"><p>Arquivo validado: <strong>{importCandidate.presets} presets</strong> e <strong>{importCandidate.dice} dados</strong>.</p><p>A importação substituirá os presets e favoritos atuais. Histórico e configurações serão mantidos.</p><button className="primary" onClick={()=>{if(apply(()=>library.current!.importPresets(importCandidate.json))){setDialog(null);setScreen('dice');}}}>Importar</button></div>}
    </DiceDialog>}
    {result&&<DiceDialog title="Resultado da rolagem" result onClose={()=>setResult(null)}><div className="result-content"><div className="result-expression">{result.expression}</div>{result.scope&&result.scope!=='local'&&<p className="result-recipient">{result.scope==='gm'?'Só GM · Você e o GM':'Mesa · Participantes e Tela da Mesa'}</p>}<div className={`result-total ${String(result.total).length>8?'compact':''}`}>{result.total}</div>{result.parts&&result.parts.length>1?<div className="result-parts">{result.parts.map((part,index)=><div key={index}><strong>{part.expression}</strong><span>{part.rolls.join(', ')} → {part.total}</span></div>)}</div>:<div className="result-rolls">{result.rolls.join(', ')}</div>}</div></DiceDialog>}
    {!dialog&&error&&<button className="error-toast" role="alert" onClick={()=>setError('')}>{error} ×</button>}
  </div>;
}
function signed(n:number){return n>=0?`+${n}`:String(n);}
function message(error:unknown){return error instanceof Error?error.message:String(error);}
function dialogTitle(dialog:Dialog){return ({presets:'Preset de dados',addDie:'Adicionar dado',dieAdded:'Dado adicionado',existingDie:'Dados já criados',editDie:'Editar dado',options:'Opções do dado',createPreset:'Novo preset',editPreset:'Editar preset',settings:'Configurações',importReview:'Importar presets',program:'Programar resultados',programPicker:'Programar resultados'} as Record<string,string>)[dialog||'']||'';}
createRoot(document.getElementById('root')!).render(<App/>);
const nativeWebView=(window as Window & {Capacitor?:{isNativePlatform?:()=>boolean}}).Capacitor?.isNativePlatform?.()===true||(window.parent!==window&&(window.parent as Window & {Capacitor?:{isNativePlatform?:()=>boolean}}).Capacitor?.isNativePlatform?.()===true);
if(!nativeWebView&&import.meta.env.PROD&&'serviceWorker' in navigator&&globalThis.isSecureContext)navigator.serviceWorker.register('./sw.js').catch(()=>{});

