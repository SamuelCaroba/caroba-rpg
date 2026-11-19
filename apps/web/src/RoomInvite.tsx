import { useEffect, useRef, useState } from 'react';
import type { Snapshot } from '@caroba/shared';

export interface InviteAddress {ip:string;name:string}

interface InviteProps {
  code: string;
  addresses: InviteAddress[];
  address: string;
  invitation: {url:string;qr:string}|null;
  problem: string;
  players: Snapshot['players'];
  onAddress: (address:string)=>void;
  onRefresh: ()=>void;
}

export function RoomInvite({code,addresses,address,invitation,problem,players,onAddress,onRefresh}:InviteProps){
  const link=useRef<HTMLInputElement>(null);
  const [copied,setCopied]=useState(false);
  useEffect(()=>setCopied(false),[invitation?.url]);

  async function copy(){
    if(!invitation)return;
    try{
      await navigator.clipboard.writeText(invitation.url);
      setCopied(true);
    }catch{
      link.current?.focus();
      link.current?.select();
    }
  }

  return <div className="room-invite">
    <div className="room-invite-code">
      {invitation?<img src={invitation.qr} alt={`QR Code de convite da sala ${code}`}/>:<p role="status">{problem||'Gerando convite…'}</p>}
    </div>
    <div className="room-invite-details">
      <p>Peça aos jogadores para escanear o QR com a câmera do celular no mesmo Wi-Fi.</p>
      {invitation&&<div className="room-invite-link">
        <input ref={link} aria-label="Link do jogador" readOnly value={invitation.url} onFocus={event=>event.currentTarget.select()}/>
        <button onClick={()=>void copy()}>{copied?'Copiado':'Copiar link'}</button>
      </div>}
      {addresses.length>1&&<label>Endereço de rede do PC
        <select value={address} onChange={event=>onAddress(event.target.value)}>
          {addresses.map(({ip,name})=><option key={ip} value={ip}>{name?`${name} · ${ip}`:ip}</option>)}
        </select>
      </label>}
      <button className="invite-refresh" onClick={onRefresh}>Atualizar rede</button>
      <h3>Jogadores conectados <span>{players.length}</span></h3>
      {players.length?<ul className="invite-players">{players.map(player=><li key={player.id}>{player.name}</li>)}</ul>:<p>Aguardando jogadores.</p>}
    </div>
  </div>;
}

export function RoomInviteDialog({onClose,...props}:InviteProps&{onClose:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal();},[]);
  return <dialog className="room-invite-dialog" ref={dialog} aria-labelledby="room-invite-title" onClose={onClose}>
    <header>
      <h2 id="room-invite-title">Convidar jogadores · Sala {props.code}</h2>
      <button onClick={()=>dialog.current?.close()}>Fechar</button>
    </header>
    <RoomInvite {...props}/>
  </dialog>;
}
