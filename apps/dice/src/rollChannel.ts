import type { RollScope } from '@caroba/dice-core';
export const rollDestinations:Record<RollScope,string>={local:'Só eu',table:'Mesa',gm:'Só GM'};

export function dispatchRoll(scope:RollScope,connected:boolean,local:()=>void,shared:()=>void):void {
  if(scope==='local'){local();return;}
  if(!connected)throw Error('Sala desconectada. Aguarde a reconexão.');
  shared();
}
