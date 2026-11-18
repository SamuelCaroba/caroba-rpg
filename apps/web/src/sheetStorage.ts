import { validateTemplate, type CharacterSheet, type SheetRepository, type SheetTemplate } from '@caroba/sheet-core';

type SheetData={templates:SheetTemplate[];sheets:CharacterSheet[];associations?:Record<string,string>};
export class IndexedDbSheetRepository implements SheetRepository {
  constructor(private factory:IDBFactory=indexedDB,private databaseName='caroba-sheets'){}
  private open():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{
    const request=this.factory.open(this.databaseName,1);
    request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('data'))request.result.createObjectStore('data');};
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });}
  async load():Promise<SheetData>{const db=await this.open();try{return await new Promise((resolve,reject)=>{
    const transaction=db.transaction('data','readonly'),request=transaction.objectStore('data').get('local');
    request.onsuccess=()=>{
      const saved=(request.result as SheetData|undefined)??{templates:[],sheets:[]};
      const templates=saved.templates.map(template=>validateTemplate(template));
      const sheets=saved.sheets.map(sheet=>{
        const kind=templates.find(template=>template.id===sheet.templateId)?.kind??'structured';
        return {...sheet,kind,...(kind==='freeText'?{text:sheet.text??'',values:{}}:{})};
      });
      resolve({templates,sheets,associations:saved.associations??{}});
    };request.onerror=()=>reject(request.error);
  });}finally{db.close();}}
  async save(data:SheetData):Promise<void>{const db=await this.open();try{await new Promise<void>((resolve,reject)=>{
    const transaction=db.transaction('data','readwrite');transaction.objectStore('data').put(data,'local');
    transaction.oncomplete=()=>resolve();transaction.onerror=()=>reject(transaction.error);transaction.onabort=()=>reject(transaction.error);
  });}finally{db.close();}}
}
