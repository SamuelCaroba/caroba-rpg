export type RollScope='local'|'table'|'gm';

export function dispatchRoll(scope:RollScope,connected:boolean,local:()=>void,shared:()=>void):void {
  if(scope==='local'){local();return;}
  if(!connected)throw Error('Sala desconectada. Aguarde a reconexão.');
  shared();
}
