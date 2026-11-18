import { parseStoredState, type DiceRepository, type DiceState } from '@caroba/dice-core';

export class IndexedDbDiceRepository implements DiceRepository {
  private connection:Promise<IDBDatabase>|null=null;
  constructor(private factory:IDBFactory=globalThis.indexedDB,private databaseName='caroba-dice',private openTimeoutMs=5000){}
  private db():Promise<IDBDatabase>{
    if(!this.factory)throw Error('IndexedDB não está disponível neste navegador.');
    if(!this.connection)this.connection=new Promise((resolve,reject)=>{
      const request=this.factory.open(this.databaseName,2);
      const timer=globalThis.setTimeout(()=>reject(Error('IndexedDB demorou a responder. Feche outras abas do Dice e tente novamente.')),this.openTimeoutMs);
      request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('state'))request.result.createObjectStore('state');if(!request.result.objectStoreNames.contains('die-images'))request.result.createObjectStore('die-images');};
      request.onsuccess=()=>{globalThis.clearTimeout(timer);request.result.onversionchange=()=>{request.result.close();this.connection=null;};resolve(request.result);};
      request.onerror=()=>{globalThis.clearTimeout(timer);reject(request.error||Error('Falha ao abrir IndexedDB.'));};
      request.onblocked=()=>{globalThis.clearTimeout(timer);reject(Error('Feche outras abas antigas do Dice e tente novamente.'));};
    });
    return this.connection;
  }
  async load():Promise<DiceState|null>{
    const db=await this.db();
    return new Promise((resolve,reject)=>{const tx=db.transaction('state','readonly'),request=tx.objectStore('state').get('main');request.onsuccess=()=>{try{resolve(request.result===undefined?null:parseStoredState(request.result));}catch(e){reject(e);}};request.onerror=()=>reject(request.error||Error('Falha ao ler dados locais.'));});
  }
  async update(apply:(current:DiceState|null)=>DiceState):Promise<DiceState>{
    const db=await this.db();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('state','readwrite');
      const store=tx.objectStore('state');
      const request=store.get('main');
      let next:DiceState;
      let failure:unknown;
      request.onsuccess=()=>{
        try{
          const current=request.result===undefined?null:parseStoredState(request.result);
          next=apply(current);
          if(next!==current)store.put(next,'main');
        }catch(error){
          failure=error;
          tx.abort();
        }
      };
      tx.oncomplete=()=>resolve(next);
      tx.onabort=()=>reject(failure??tx.error??Error('Gravação local cancelada.'));
    });
  }
  async saveImage(id:string,image:Blob):Promise<void>{
    const db=await this.db();
    return new Promise((resolve,reject)=>{const tx=db.transaction('die-images','readwrite');tx.objectStore('die-images').put(image,id);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error||Error('Falha ao salvar imagem local.'));tx.onabort=()=>reject(tx.error||Error('Imagem local não foi salva.'));});
  }
  async loadImage(id:string):Promise<Blob|null>{
    const db=await this.db();
    return new Promise((resolve,reject)=>{const tx=db.transaction('die-images','readonly'),request=tx.objectStore('die-images').get(id);request.onsuccess=()=>resolve(request.result instanceof Blob?request.result:null);request.onerror=()=>reject(request.error||Error('Falha ao ler imagem local.'));});
  }
  async deleteImage(id:string):Promise<void>{
    const db=await this.db();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(['state','die-images'],'readwrite');
      const request=tx.objectStore('state').get('main');
      let failure:unknown;
      request.onsuccess=()=>{
        try{
          const current=request.result===undefined?null:parseStoredState(request.result);
          if(!current?.presets.some(preset=>preset.dice.some(item=>item.imageId===id))){
            tx.objectStore('die-images').delete(id);
          }
        }catch(error){
          failure=error;
          tx.abort();
        }
      };
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(failure??tx.error??Error('Falha ao remover imagem local.'));
    });
  }
}
