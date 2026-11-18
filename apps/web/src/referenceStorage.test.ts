import { describe, expect, it, vi } from 'vitest';
import { indexedDB as fakeIndexedDB } from 'fake-indexeddb';
import { webcrypto } from 'node:crypto';
import type { ReferenceFile } from '@caroba/shared';
import { IndexedDbReferenceStorage } from './referenceStorage';

describe('armazenamento de Referência no navegador',()=>{
  it('persiste pastas locais e move arquivos entre pasta e raiz sem upload',async()=>{
    const request=vi.spyOn(globalThis,'fetch');
    const name=`caroba-folders-${crypto.randomUUID()}`,storage=new IndexedDbReferenceStorage(fakeIndexedDB,name);
    const collection=await storage.addCollection('Ilha');
    const folder=await storage.addPersonalFolder(collection.id,'Mapas');
    const file=await storage.addPersonal(new File(['%PDF-1.4\n%%EOF'],'mapa.pdf',{type:'application/pdf'}),'Mapa','Mapas',collection.id,folder.id);
    const reopened=new IndexedDbReferenceStorage(fakeIndexedDB,name);
    expect((await reopened.personalFolders())[0].id).toBe(folder.id);
    expect((await reopened.personalFiles())[0].folderId).toBe(folder.id);
    await reopened.removePersonalFolder(folder.id);
    expect((await reopened.personalFiles())[0]).toMatchObject({id:file.id,folderId:null});
    expect(request).not.toHaveBeenCalled();request.mockRestore();
  });
  it('persiste arquivo e atalho pessoais sem chamar o servidor',async()=>{
    const request=vi.spyOn(globalThis,'fetch');
    const database=`caroba-ref-${crypto.randomUUID()}`,storage=new IndexedDbReferenceStorage(fakeIndexedDB,database);
    const file=new File(['%PDF-1.4\n%%EOF'],'minha-cola.pdf',{type:'application/pdf'});
    const saved=await storage.addPersonal(file,'Minha cola','Regras');
    const quick=await storage.addPersonalQuick('Tabela',saved.id,3);
    const reopened=new IndexedDbReferenceStorage(fakeIndexedDB,database);
    expect((await reopened.personalFiles())[0].name).toBe('Minha cola');
    expect((await reopened.personalBlob(saved.id))?.size).toBe(file.size);
    expect((await reopened.personalQuicks())[0]).toMatchObject({id:quick.id,page:3,fileId:saved.id});
    expect(request).not.toHaveBeenCalled();request.mockRestore();
  });
  it('persiste Markdown pessoal offline e mantém acesso rápido',async()=>{
    const request=vi.spyOn(globalThis,'fetch');
    const database=`caroba-md-${crypto.randomUUID()}`,storage=new IndexedDbReferenceStorage(fakeIndexedDB,database);
    const file=new File(['# Anotações\n- Pista'],'anotacoes.md',{type:'text/plain'});
    const saved=await storage.addPersonal(file,'Anotações','Pistas');
    await storage.addPersonalQuick('Pistas',saved.id,null);
    const reopened=new IndexedDbReferenceStorage(fakeIndexedDB,database);
    expect((await reopened.personalFiles())[0].mimeType).toBe('text/markdown');
    expect((await reopened.personalBlob(saved.id))?.size).toBe(file.size);
    expect((await reopened.personalQuicks())[0].fileId).toBe(saved.id);
    expect(request).not.toHaveBeenCalled();request.mockRestore();
  });
  it('guarda cópia escolhida, detecta nova versão e preserva arquivo removido',async()=>{
    const storage=new IndexedDbReferenceStorage(fakeIndexedDB,`caroba-ref-${crypto.randomUUID()}`);
    const file:ReferenceFile={id:crypto.randomUUID(),campaignId:crypto.randomUUID(),name:'Mapa',category:'Mapas',mimeType:'image/png',visibility:'all',version:1,hash:'a',size:3,createdAt:1,updatedAt:1};
    await storage.saveCampaignCopy(file,new Blob(['abc'],{type:'image/png'}));
    await storage.saveCampaignQuicks(file.campaignId,[{id:crypto.randomUUID(),campaignId:file.campaignId,name:'Mapa',fileId:file.id,page:null,position:0}]);
    expect((await storage.campaignCopies(file.campaignId))[0].file.version).toBe(1);
    expect((await storage.campaignQuicks(file.campaignId))[0].fileId).toBe(file.id);
    await storage.markMissingCampaignFiles(file.campaignId,[]);
    expect((await storage.campaignCopies(file.campaignId))[0].removed).toBe(true);
    expect((await storage.campaignBlob(file.campaignId,file.id))?.size).toBe(3);
    await storage.saveCampaignCopy({...file,version:2,hash:'b'},new Blob(['updated']));
    expect((await storage.campaignCopies(file.campaignId))[0].file.version).toBe(2);
    expect(await storage.lastCampaign()).toBe(file.campaignId);
  });
  it('mantém Geral e coleções opcionais com arquivos locais, mesmo sem randomUUID',async()=>{
    const original=globalThis.crypto;
    vi.stubGlobal('crypto',{getRandomValues:webcrypto.getRandomValues.bind(webcrypto)});
    try{
      const database='caroba-ref-collections-'+Date.now(),storage=new IndexedDbReferenceStorage(fakeIndexedDB,database);
      expect((await storage.collections()).map(item=>item.name)).toEqual(['Geral']);
      const collection=await storage.addCollection('Ilha do Eclipse');
      const file=await storage.addPersonal(new File(['%PDF-1.4\n%%EOF'],'mapa.pdf',{type:'application/pdf'}),'Mapa','Mapas',collection.id);
      await storage.addPersonalQuick('Mapa rápido',file.id,null);
      await storage.setActiveCollection(collection.id);
      const reopened=new IndexedDbReferenceStorage(fakeIndexedDB,database);
      expect(await reopened.activeCollection()).toBe(collection.id);
      expect((await reopened.personalFiles())[0].collectionId).toBe(collection.id);
      expect((await reopened.personalQuicks())[0].fileId).toBe(file.id);
      expect((await reopened.collections()).map(item=>item.name)).toEqual(['Geral','Ilha do Eclipse']);
      await reopened.setPersonalCollection(file.id,'general');
      expect((await reopened.personalFiles())[0].collectionId).toBe('general');
    }finally{vi.stubGlobal('crypto',original);vi.unstubAllGlobals();}
  });
  it('renomeia e exclui coleção pessoal sem apagar arquivos ou atalhos',async()=>{
    const name=`caroba-collection-edit-${crypto.randomUUID()}`,storage=new IndexedDbReferenceStorage(fakeIndexedDB,name);
    const collection=await storage.addCollection('Investigação'),folder=await storage.addPersonalFolder(collection.id,'Pistas');
    const file=await storage.addPersonal(new File(['# Pista'],'pista.md',{type:'text/markdown'}),'Pista','Documentos',collection.id,folder.id);
    await storage.addPersonalQuick('Pista rápida',file.id,null);
    await storage.setActiveCollection(collection.id);
    await storage.renameCollection(collection.id,'Caso novo');
    expect((await storage.collections()).find(item=>item.id===collection.id)?.name).toBe('Caso novo');
    await storage.removeCollection(collection.id);
    const reopened=new IndexedDbReferenceStorage(fakeIndexedDB,name);
    expect(await reopened.activeCollection()).toBe('general');
    expect((await reopened.personalFiles())[0]).toMatchObject({id:file.id,collectionId:'general',folderId:null});
    expect((await reopened.personalBlob(file.id))?.size).toBeGreaterThan(0);
    expect((await reopened.personalQuicks())[0].fileId).toBe(file.id);
    await expect(reopened.removeCollection('general')).rejects.toThrow();
  });
  it('permite arquivo privado dentro de pasta da campanha sem enviá-lo ao servidor',async()=>{
    const storage=new IndexedDbReferenceStorage(fakeIndexedDB,`caroba-folder-mix-${crypto.randomUUID()}`),campaignId=crypto.randomUUID();
    const collection=await storage.ensureCampaignCollection(campaignId,'Campanha'),folder={id:crypto.randomUUID(),campaignId,name:'Mapas'};
    await storage.saveCampaignFolders(campaignId,[folder]);
    const file=await storage.addPersonal(new File(['# Mapa'],'mapa.md',{type:'text/markdown'}),'Meu mapa','Mapas',collection.id,folder.id);
    expect((await storage.personalFiles())[0]).toMatchObject({id:file.id,collectionId:collection.id,folderId:folder.id});
    expect((await storage.personalBlob(file.id))?.size).toBeGreaterThan(0);
  });
});
