import { MAX_QUANTITY } from '@caroba/dice-core';

// "1, 1, 2", "1 1 2" e "3x1 2" programam a ordem exata das próximas rolagens.
export function parseProgrammedRolls(source:string,sides:number):number[]{
  const faces:number[]=[];
  for(const token of source.trim().split(/[\s,;]+/).filter(Boolean)){
    const repeat=/^(\d{1,5})x(\d{1,9})$/i.exec(token);
    if(repeat){
      const count=Number(repeat[1]),face=Number(repeat[2]);
      if(count<1)throw Error('Repetição inválida. Use, por exemplo, 3x1.');
      if(face<1||face>sides)throw Error(`Resultado programado inválido: use 1 a ${sides}.`);
      if(faces.length+count>MAX_QUANTITY)throw Error(`Programe até ${MAX_QUANTITY} resultados.`);
      for(let i=0;i<count;i++)faces.push(face);
      continue;
    }
    if(!/^\d+$/.test(token))throw Error(`“${token}” não é um resultado válido. Use números de 1 a ${sides}.`);
    const face=Number(token);
    if(face<1||face>sides)throw Error(`Resultado programado inválido: use 1 a ${sides}.`);
    faces.push(face);
  }
  if(!faces.length)throw Error('Digite ao menos um resultado.');
  if(faces.length>MAX_QUANTITY)throw Error(`Programe até ${MAX_QUANTITY} resultados.`);
  return faces;
}

export function formatProgrammedRolls(faces:number[]):string{return faces.join(', ');}

export function compactProgrammedRolls(faces:number[]):string{
  const visible=faces.slice(0,3).join(', ');
  return faces.length>3?`${visible}…`:visible;
}
