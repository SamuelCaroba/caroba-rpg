import React, { useMemo, useState } from 'react';
import type { Snapshot, Token } from '@caroba/shared';
import { Grid } from './Grid';

const now=Date.now();
const testTokens:Token[]=Array.from({length:50},(_,index)=>({id:`scale-token-${index}`,roomId:'scale-preview',name:index===0?'Herói de teste':`Token ${index+1}`,image:null,color:index%4===0?'#bf7e68':'#718c7e',size:1,hp:10,maxHp:10,mana:4,status:'',ownerId:null,x:index%10,y:Math.floor(index/10),hidden:false,version:0}));
const testSnapshot:Snapshot={room:{id:'scale-preview',campaignId:'scale-preview',code:'0000',name:'Teste de escala',revision:1,mode:'free',active:true},scene:{id:'scale-preview-scene',roomId:'scale-preview',name:'Cena inicial',position:0,size:'infinite'},me:{role:'master',playerId:null,name:'Teste'},players:[],characters:[],tokens:testTokens,walls:[],terrain:[],effects:[],fog:[],texts:[],map:{image:null,imageX:0,imageY:0,imageScale:1},sessionRolls:[],sheets:[]};

export function ScalePreview(){
  const [selected,setSelected]=useState<string|null>(null),[revision,setRevision]=useState(0);
  const sheets=useMemo(()=>Array.from({length:20},(_,index)=>({id:`sheet-${index}`,name:`Ficha de teste ${index+1}`,fields:index===0?Array.from({length:250},(_,field)=>`Característica ${field+1}: valor de exemplo`):null})),[revision]);
  const notes=useMemo(()=>Array.from({length:40_000},(_,index)=>`Linha de anotação ${index+1}.`).join('\n'),[revision]);
  const history=useMemo(()=>Array.from({length:1000},(_,index)=>({id:`history-${index}`,time:new Date(now-index*60_000).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}),expression:index%2?'2d6+4':'1d20+5',total:index%2?11:18})),[revision]);
  const arsenal=useMemo(()=>Array.from({length:250},(_,index)=>({id:`favorite-${index}`,name:`Atalho ${index+1}`,expression:index%2?'2d6+4':'1d20+5'})),[revision]);
  return <main style={{height:'100dvh',overflow:'auto',background:'#111619',color:'#edf2ef',fontFamily:'system-ui,sans-serif',padding:'16px',boxSizing:'border-box'}}>
    <header style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}><div><h1 style={{margin:'0 0 3px',fontSize:22}}>Dados de teste de escala</h1><p style={{margin:0,color:'#b5c2bd'}}>Somente desenvolvimento. Os dados são temporários e não são gravados.</p></div><button style={{minHeight:42,padding:'8px 14px'}} onClick={()=>setRevision(value=>value+1)}>Recriar dados</button></header>
    <section style={{marginTop:18,border:'1px solid #526064',height:'min(48vh,480px)',minHeight:260,position:'relative'}}><Grid snap={testSnapshot} selected={selected} onSelect={setSelected} send={()=>{}} tool="select" color="#777" fog="hidden" onText={()=>{}} onMapMove={()=>{}} ping={null} active/></section>
    <p>50 tokens • 20 fichas • ficha estruturada com 250 campos • ficha de texto com 40 mil linhas • 1.000 rolagens • 250 atalhos</p>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,320px),1fr))',gap:12,alignItems:'start'}}>
      <section style={{border:'1px solid #526064',padding:12}}><h2>Fichas de teste ({sheets.length})</h2><div style={{maxHeight:240,overflow:'auto'}}>{sheets.map(sheet=><article key={sheet.id} style={{padding:'7px 0',borderBottom:'1px solid #394649'}}><strong>{sheet.name}</strong><small style={{display:'block',color:'#b5c2bd'}}>{sheet.fields?`${sheet.fields.length} campos estruturados`:indexLabel(sheet.id)}</small></article>)}</div><h3>Estruturada grande</h3><div style={{maxHeight:150,overflow:'auto',fontSize:12}}>{sheets[0].fields?.map(field=><div key={field}>{field}</div>)}</div></section>
      <section style={{border:'1px solid #526064',padding:12}}><h2>Texto livre grande</h2><textarea aria-label="Texto grande de teste" readOnly value={notes} style={{width:'100%',height:260,boxSizing:'border-box',background:'#20292c',color:'#edf2ef',padding:10}}/></section>
      <section style={{border:'1px solid #526064',padding:12}}><h2>Histórico ({history.length})</h2><div style={{maxHeight:380,overflow:'auto'}}>{history.map(entry=><article key={entry.id} style={{display:'grid',gridTemplateColumns:'48px 1fr auto',gap:8,padding:'6px 0',borderBottom:'1px solid #394649'}}><small>{entry.time}</small><span>{entry.expression}</span><strong>{entry.total}</strong></article>)}</div></section>
      <section style={{border:'1px solid #526064',padding:12}}><h2>Arsenal ({arsenal.length})</h2><div style={{maxHeight:380,overflow:'auto'}}>{arsenal.map(item=><article key={item.id} style={{display:'flex',justifyContent:'space-between',gap:10,padding:'6px 0',borderBottom:'1px solid #394649'}}><span>{item.name}</span><code>{item.expression}</code></article>)}</div></section>
    </div>
  </main>;
}

function indexLabel(id:string){return id.endsWith('1')?'Texto simples':'Ficha estruturada';}
