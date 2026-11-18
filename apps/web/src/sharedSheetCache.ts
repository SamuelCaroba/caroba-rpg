import type { FieldValue, SheetTemplate, SheetView } from '@caroba/sheet-core';

export type SharedEdit={sheetId:string;fieldId:string|null;kind:'value'|'text';base:FieldValue|string;next:FieldValue|string;sent?:FieldValue|string;status:'pending'|'conflict';remote?:FieldValue|string};
export type SharedSheetCache={templates:SheetTemplate[];views:SheetView[];edits:SharedEdit[];playerId:string|null};
export const emptySharedCache=():SharedSheetCache=>({templates:[],views:[],edits:[],playerId:null});
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export const editKey=(edit:SharedEdit)=>`${edit.sheetId}:${edit.fieldId??'text'}`;
function fieldValue(view:SheetView,edit:SharedEdit):FieldValue|string|undefined{return edit.kind==='text'?view.text??'':view.values[edit.fieldId!];}
export function overlayShared(views:SheetView[],edits:SharedEdit[]):SheetView[]{return views.map(view=>{
  const next={...view,values:{...view.values}};
  for(const edit of edits.filter(item=>item.sheetId===view.id)){
    if(edit.kind==='text')next.text=edit.next as string;
    else next.values[edit.fieldId!]=edit.next as FieldValue;
  }
  return next;
});}
export function addSharedEdit(cache:SharedSheetCache,view:SheetView,kind:'text'|'value',fieldId:string|null,next:FieldValue|string):SharedSheetCache {
  const key=`${view.id}:${fieldId??'text'}`,old=cache.edits.find(edit=>editKey(edit)===key);
  const base=old?.base??(kind==='text'?view.text??'':view.values[fieldId!]);
  if(base===undefined)throw Error('Campo não disponível na cópia local.');
  const edit:SharedEdit={sheetId:view.id,fieldId,kind,base,next,sent:old?.sent,status:'pending'};
  const edits=cache.edits.filter(item=>editKey(item)!==key);
  if(!equal(base,next))edits.push(edit);
  return {...cache,edits};
}
export function reconcileShared(cache:SharedSheetCache,views:SheetView[],templates=cache.templates,playerId=cache.playerId):SharedSheetCache {
  const edits=cache.edits.flatMap<SharedEdit>(edit=>{
    const view=views.find(item=>item.id===edit.sheetId);
    if(!view)return [{...edit,status:'conflict' as const}];
    const remote=fieldValue(view,edit);
    if(equal(remote,edit.next))return [];
    if(edit.sent!==undefined&&equal(remote,edit.sent))return [{...edit,base:remote as FieldValue|string,sent:undefined,status:'pending' as const}];
    if(edit.status==='conflict'&&!equal(remote,edit.base))return [{...edit,remote,status:'conflict' as const}];
    return equal(remote,edit.base)?[{...edit,status:'pending' as const}]:[{...edit,remote,status:'conflict' as const}];
  });
  return {templates,views,edits,playerId};
}
export function markSharedSent(cache:SharedSheetCache,key:string):SharedSheetCache{return {...cache,edits:cache.edits.map(edit=>editKey(edit)===key?{...edit,sent:edit.next}:edit)};}
export function resolveSharedConflict(cache:SharedSheetCache,key:string,choice:'local'|'server'):SharedSheetCache {
  return {...cache,edits:cache.edits.flatMap(edit=>{
    if(editKey(edit)!==key)return [edit];
    if(choice==='server')return [];
    return [{...edit,base:edit.remote??edit.base,remote:undefined,sent:undefined,status:'pending' as const}];
  })};
}

export interface SharedSheetStorage {load(key:string):Promise<SharedSheetCache>;save(key:string,value:SharedSheetCache):Promise<void>}
export class IndexedDbSharedSheetStorage implements SharedSheetStorage {
  constructor(private factory:IDBFactory=indexedDB,private databaseName='caroba-shared-sheets'){}
  private open():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const request=this.factory.open(this.databaseName,1);request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('sessions'))request.result.createObjectStore('sessions');};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}
  async load(key:string):Promise<SharedSheetCache>{const db=await this.open();try{return await new Promise((resolve,reject)=>{const request=db.transaction('sessions','readonly').objectStore('sessions').get(key);request.onsuccess=()=>resolve(request.result as SharedSheetCache|undefined??emptySharedCache());request.onerror=()=>reject(request.error);});}finally{db.close();}}
  async save(key:string,value:SharedSheetCache):Promise<void>{const db=await this.open();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('sessions','readwrite');tx.objectStore('sessions').put(value,key);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}finally{db.close();}}
}
