import { useState } from 'react';
import { MAX_MODIFIER, MAX_QUANTITY, newId, parseExpression, type ArsenalIcon, type DiceInput, type DieDefinition, type FavoriteRoll } from '@caroba/dice-core';
import { definitionColor } from './diceColor';
import { DiceArt } from './DiceArt';
import { ArsenalIconArt, arsenalIconLabels, arsenalIcons } from './ArsenalIcon';

type DraftTerm={id:string;sides:number;quantity:string;modifier:string};
type SaveInput={id?:string;name:string;icon:ArsenalIcon;terms:DiceInput[]};
const draft=(value:DiceInput):DraftTerm=>({id:newId(),sides:value.sides,quantity:String(value.quantity),modifier:signed(value.modifier)});
function signed(value:number){return value>=0?`+${value}`:String(value);}

export function ArsenalEditor({favorite,definitions,onSave,onBack}:{favorite?:FavoriteRoll;definitions:DieDefinition[];onSave:(input:SaveInput)=>void;onBack:()=>void}){
  const initial=favorite?.terms??(favorite?[parseExpression(favorite.expression)]:[{sides:20,quantity:1,modifier:0}]);
  const [name,setName]=useState(favorite?.name??'');
  const [icon,setIcon]=useState<ArsenalIcon>(favorite?.icon??'sword');
  const [terms,setTerms]=useState<DraftTerm[]>(()=>initial.map(draft));
  const [picker,setPicker]=useState<{kind:'icon'}|{kind:'die';index:number}|null>(null);
  const available=[...new Map(definitions.map(die=>[die.sides,die])).values()];
  const update=(index:number,patch:Partial<DraftTerm>)=>setTerms(current=>current.map((term,i)=>i===index?{...term,...patch}:term));
  const save=()=>onSave({id:favorite?.id,name,icon,terms:terms.map(term=>({sides:term.sides,quantity:Number(term.quantity),modifier:Number(term.modifier)}))});
  return <>
    <header className="arsenal-editor-header"><button aria-label="Voltar ao Arsenal" onClick={onBack}>←</button><h1>{favorite?'Editar item do arsenal':'Novo item do arsenal'}</h1></header>
    <main className="arsenal-editor-body">
      <div className="arsenal-name-row"><button className="arsenal-main-icon" aria-label="Trocar ícone do item" onClick={()=>setPicker({kind:'icon'})}><ArsenalIconArt icon={icon}/></button><label>Nome do item<input autoFocus maxLength={80} value={name} onChange={e=>setName(e.target.value)} placeholder="Ex.: Ataque"/></label></div>
      <div className="arsenal-term-list">{terms.map((term,index)=>{
        const definition=available.find(die=>die.sides===term.sides);
        return <section className="arsenal-term" key={term.id}>
          <button className="arsenal-die-choice" aria-label={`Trocar d${term.sides}`} onClick={()=>setPicker({kind:'die',index})}><DiceArt sides={term.sides} color={definition ? definitionColor(definition) : '#55595b'} icon={definition?.icon??'none'} visual={definition?.visual??'card'}/><span>d{term.sides}</span></button>
          <div className="arsenal-term-controls"><label>Quantidade<div className="arsenal-stepper"><button aria-label={`Diminuir quantidade do dado ${index+1}`} onClick={()=>update(index,{quantity:String(Math.max(1,Number(term.quantity||1)-1))})}>−</button><input aria-label={`Quantidade do dado ${index+1}`} inputMode="numeric" value={term.quantity} onChange={e=>{if(/^\d*$/.test(e.target.value))update(index,{quantity:e.target.value});}} onBlur={()=>update(index,{quantity:String(Math.max(1,Math.min(MAX_QUANTITY,Number(term.quantity)||1)))})}/><button aria-label={`Aumentar quantidade do dado ${index+1}`} onClick={()=>update(index,{quantity:String(Math.min(MAX_QUANTITY,Number(term.quantity||1)+1))})}>+</button></div></label><label>Modificador<div className="arsenal-stepper"><button aria-label={`Diminuir modificador do dado ${index+1}`} onClick={()=>update(index,{modifier:signed(Math.max(-MAX_MODIFIER,Number(term.modifier||0)-1))})}>−</button><input aria-label={`Modificador do dado ${index+1}`} inputMode="numeric" value={term.modifier} onChange={e=>{if(/^[+-]?\d*$/.test(e.target.value))update(index,{modifier:e.target.value});}} onFocus={e=>e.target.select()} onBlur={()=>update(index,{modifier:signed(Math.max(-MAX_MODIFIER,Math.min(MAX_MODIFIER,Number(term.modifier)||0)))})}/><button aria-label={`Aumentar modificador do dado ${index+1}`} onClick={()=>update(index,{modifier:signed(Math.min(MAX_MODIFIER,Number(term.modifier||0)+1))})}>+</button></div></label></div>
          <button className="arsenal-remove-term" aria-label={`Remover dado ${index+1}`} disabled={terms.length===1} onClick={()=>setTerms(current=>current.filter((_,i)=>i!==index))}>✕</button>
        </section>;
      })}</div>
      <div className="arsenal-editor-actions"><button className="primary" onClick={save}>Salvar</button><button onClick={()=>setPicker({kind:'die',index:terms.length})} disabled={terms.length>=16}>Adicionar dado</button></div>
    </main>
    {picker&&<div className="overlay arsenal-picker-overlay" onPointerDown={e=>{if(e.target===e.currentTarget)setPicker(null);}}><section className="arsenal-picker" role="dialog" aria-modal="true" aria-label={picker.kind==='icon'?'Escolher ícone':'Escolher dado'}><h2>{picker.kind==='icon'?'Escolher ícone':'Escolher dado'}</h2><div className="arsenal-picker-grid">{picker.kind==='icon'?arsenalIcons.map(choice=><button key={choice} className={choice===icon?'selected':''} onClick={()=>{setIcon(choice);setPicker(null);}}><ArsenalIconArt icon={choice}/><span>{arsenalIconLabels[choice]}</span></button>):available.map(die=><button key={die.sides} onClick={()=>{if(picker.index===terms.length)setTerms(current=>[...current,draft({sides:die.sides,quantity:1,modifier:0})]);else update(picker.index,{sides:die.sides});setPicker(null);}}><DiceArt sides={die.sides} color={definitionColor(die)} icon={die.icon} visual={die.visual}/><span>d{die.sides}</span></button>)}</div><button className="arsenal-picker-close" onClick={()=>setPicker(null)}>Fechar</button></section></div>}
  </>;
}
