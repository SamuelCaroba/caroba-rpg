import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import type { ReferenceCatalog, ReferenceFile, ReferenceFolder, ReferenceMime, ReferenceVisibility, QuickReference } from '@caroba/shared';
import { Store } from './db.js';

export const MAX_PDF_BYTES=20_000_000;
export const MAX_IMAGE_BYTES=12_000_000;
export const MAX_MARKDOWN_BYTES=2_000_000;
type StoredFile=ReferenceFile&{storageName:string};
const mimeExtensions:Record<ReferenceMime,string[]>={'application/pdf':['pdf'],'image/png':['png'],'image/jpeg':['jpg','jpeg'],'image/webp':['webp'],'text/markdown':['md']};
function cleanText(value:unknown,label:string,max:number):string {if(typeof value!=='string'||!value.trim()||value.trim().length>max)throw Error(`${label} inválido.`);return value.trim();}
export function cleanCategory(value:unknown):string{return cleanText(value,'Categoria',40);}
export function cleanName(value:unknown):string{return cleanText(value,'Nome',80);}
export function cleanVisibility(value:unknown):ReferenceVisibility {if(value!=='all'&&value!=='gm')throw Error('Visibilidade inválida.');return value;}
export function cleanPage(value:unknown):number|null {if(value===null||value===undefined||value==='')return null;const page=Number(value);if(!Number.isInteger(page)||page<1||page>10000)throw Error('Página inválida.');return page;}
export async function inspectReferenceUpload(bytes:Buffer,mime:unknown,filename:unknown):Promise<{mimeType:ReferenceMime;extension:string;hash:string}> {
  if(typeof mime!=='string'||!(mime in mimeExtensions))throw Error('Tipo de arquivo não permitido.');
  const mimeType=mime as ReferenceMime;
  if(typeof filename!=='string'||filename.length>180||!filename.trim()||/[\\/\0]/.test(filename)||filename.includes('..'))throw Error('Nome de arquivo inválido.');
  const extension=/\.([a-z0-9]+)$/i.exec(filename)?.[1]?.toLowerCase();
  if(!extension||!mimeExtensions[mimeType].includes(extension))throw Error('Extensão incompatível com o tipo.');
  if(!bytes.length||bytes.length>(mimeType==='application/pdf'?MAX_PDF_BYTES:mimeType==='text/markdown'?MAX_MARKDOWN_BYTES:MAX_IMAGE_BYTES))throw Error('Arquivo acima do limite ou vazio.');
  if(mimeType==='application/pdf'){
    if(bytes.toString('ascii',0,5)!=='%PDF-'||!bytes.subarray(Math.max(0,bytes.length-1024)).includes(Buffer.from('%%EOF')))throw Error('PDF inválido.');
  }else if(mimeType==='text/markdown'){
    if(bytes.includes(0))throw Error('Markdown inválido.');
    try{new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw Error('Markdown deve usar UTF-8 válido.');}
  }else{
    const metadata=await sharp(bytes,{failOn:'error'}).metadata().catch(()=>null);
    const format=mimeType==='image/jpeg'?'jpeg':mimeType.split('/')[1];
    if(!metadata||metadata.format!==format||!metadata.width||!metadata.height||metadata.width>6000||metadata.height>6000)throw Error('Imagem inválida ou muito grande.');
  }
  return {mimeType,extension:mimeType==='image/jpeg'?'jpg':extension,hash:createHash('sha256').update(bytes).digest('hex')};
}

export class ReferenceService {
  private directory:string;
  constructor(private store:Store,dataDir:string){this.directory=join(dataDir,'references');mkdirSync(this.directory,{recursive:true});}
  private row(id:string):StoredFile|undefined {return this.store.db.prepare('SELECT id,campaign_id AS campaignId,name,category,folder_id AS folderId,mime_type AS mimeType,visibility,storage_name AS storageName,version,hash,size,created_at AS createdAt,updated_at AS updatedAt FROM reference_files WHERE id=?').get(id) as StoredFile|undefined;}
  private folder(id:string):ReferenceFolder|undefined{return this.store.db.prepare('SELECT id,campaign_id AS campaignId,name FROM reference_folders WHERE id=?').get(id) as ReferenceFolder|undefined;}
  private checkedFolder(campaignId:string,value:unknown):string|null{if(value===null||value===undefined||value==='')return null;if(typeof value!=='string'||this.folder(value)?.campaignId!==campaignId)throw Error('Pasta fora da campanha.');return value;}
  addFolder(campaignId:string,name:unknown):ReferenceFolder{if(!this.store.db.prepare('SELECT 1 FROM campaigns WHERE id=?').get(campaignId))throw Error('Campanha inexistente.');const id=randomUUID();this.store.db.prepare('INSERT INTO reference_folders(id,campaign_id,name) VALUES(?,?,?)').run(id,campaignId,cleanName(name));return this.folder(id)!;}
  renameFolder(id:string,name:unknown):ReferenceFolder{if(!this.folder(id))throw Error('Pasta inexistente.');this.store.db.prepare('UPDATE reference_folders SET name=? WHERE id=?').run(cleanName(name),id);return this.folder(id)!;}
  removeFolder(id:string):void{if(!this.folder(id))throw Error('Pasta inexistente.');this.store.db.transaction(()=>{this.store.db.prepare('UPDATE reference_files SET folder_id=NULL WHERE folder_id=?').run(id);this.store.db.prepare('DELETE FROM reference_folders WHERE id=?').run(id);})();}
  getFolder(id:string):ReferenceFolder|undefined{return this.folder(id);}
  private publicFile(row:StoredFile):ReferenceFile {const {storageName:_storageName,...file}=row;return file;}
  file(id:string):ReferenceFile|undefined {const row=this.row(id);return row&&this.publicFile(row);}
  catalog(campaignId:string,isMaster:boolean):ReferenceCatalog {
    if(!this.store.db.prepare('SELECT 1 FROM campaigns WHERE id=?').get(campaignId))throw Error('Campanha inexistente.');
    const rows=this.store.db.prepare('SELECT id,campaign_id AS campaignId,name,category,folder_id AS folderId,mime_type AS mimeType,visibility,storage_name AS storageName,version,hash,size,created_at AS createdAt,updated_at AS updatedAt FROM reference_files WHERE campaign_id=? ORDER BY category,name').all(campaignId) as StoredFile[];
    const files=rows.filter(row=>isMaster||row.visibility==='all').map(row=>this.publicFile(row));
    const visible=new Set(files.map(file=>file.id));
    const quicks=(this.store.db.prepare('SELECT id,campaign_id AS campaignId,name,file_id AS fileId,page,position FROM quick_references WHERE campaign_id=? ORDER BY position,id').all(campaignId) as QuickReference[]).filter(quick=>visible.has(quick.fileId));
    const folders=(this.store.db.prepare('SELECT id,campaign_id AS campaignId,name FROM reference_folders WHERE campaign_id=? ORDER BY name').all(campaignId) as ReferenceFolder[]).filter(folder=>isMaster||files.some(file=>file.folderId===folder.id));
    return {files,quicks,folders};
  }
  async create(campaignId:string,input:{name:unknown;category:unknown;visibility:unknown;filename:unknown;mime:unknown;folderId?:unknown},bytes:Buffer):Promise<ReferenceFile>{
    if(!this.store.db.prepare('SELECT 1 FROM campaigns WHERE id=?').get(campaignId))throw Error('Campanha inexistente.');
    const name=cleanName(input.name),category=cleanCategory(input.category),visibility=cleanVisibility(input.visibility),folderId=this.checkedFolder(campaignId,input.folderId),valid=await inspectReferenceUpload(bytes,input.mime,input.filename);
    const id=randomUUID(),storageName=`${id}.${valid.extension}`,path=join(this.directory,storageName),now=Date.now();
    writeFileSync(path,bytes,{flag:'wx'});
    try{this.store.db.prepare('INSERT INTO reference_files(id,campaign_id,name,category,folder_id,mime_type,visibility,storage_name,version,hash,size,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,campaignId,name,category,folderId,valid.mimeType,visibility,storageName,1,valid.hash,bytes.length,now,now);}catch(error){rmSync(path,{force:true});throw error;}
    return this.file(id)!;
  }
  update(id:string,input:{name:unknown;category:unknown;visibility:unknown;expectedVersion:unknown;folderId?:unknown}):ReferenceFile{
    const old=this.row(id);if(!old)throw Error('Arquivo inexistente.');
    const name=cleanName(input.name),category=cleanCategory(input.category),visibility=cleanVisibility(input.visibility);
    if(!Number.isInteger(input.expectedVersion)||input.expectedVersion!==old.version)throw Object.assign(Error('Arquivo alterado por outra pessoa.'),{code:'CONFLICT'});
    const folderId=input.folderId===undefined?(old.folderId??null):this.checkedFolder(old.campaignId,input.folderId);
    const result=this.store.db.prepare('UPDATE reference_files SET name=?,category=?,visibility=?,folder_id=?,version=version+1,updated_at=? WHERE id=? AND version=?').run(name,category,visibility,folderId,Date.now(),id,old.version);
    if(!result.changes)throw Object.assign(Error('Arquivo alterado por outra pessoa.'),{code:'CONFLICT'});return this.file(id)!;
  }
  async replace(id:string,filename:unknown,mime:unknown,bytes:Buffer,expectedVersion:unknown):Promise<ReferenceFile>{
    const old=this.row(id);if(!old)throw Error('Arquivo inexistente.');
    if(!Number.isInteger(expectedVersion)||expectedVersion!==old.version)throw Object.assign(Error('Arquivo alterado por outra pessoa.'),{code:'CONFLICT'});
    const valid=await inspectReferenceUpload(bytes,mime,filename);
    const storageName=`${randomUUID()}.${valid.extension}`,path=join(this.directory,storageName);
    writeFileSync(path,bytes,{flag:'wx'});
    try{const result=this.store.db.prepare('UPDATE reference_files SET mime_type=?,storage_name=?,version=version+1,hash=?,size=?,updated_at=? WHERE id=? AND version=?').run(valid.mimeType,storageName,valid.hash,bytes.length,Date.now(),id,old.version);if(!result.changes)throw Object.assign(Error('Arquivo alterado por outra pessoa.'),{code:'CONFLICT'});}catch(error){rmSync(path,{force:true});throw error;}
    rmSync(join(this.directory,old.storageName),{force:true});return this.file(id)!;
  }
  remove(id:string):void {const row=this.row(id);if(!row)throw Error('Arquivo inexistente.');this.store.db.prepare('DELETE FROM reference_files WHERE id=?').run(id);rmSync(join(this.directory,row.storageName),{force:true});}
  content(id:string):{file:ReferenceFile;stream:ReturnType<typeof createReadStream>}|undefined {
    const row=this.row(id);if(!row||!/^[-a-f0-9]{36}\.(pdf|png|jpg|webp|md)$/.test(row.storageName))return;
    const path=join(this.directory,row.storageName);if(!existsSync(path))return;
    return {file:this.publicFile(row),stream:createReadStream(path)};
  }
  addQuick(campaignId:string,input:{name:unknown;fileId:unknown;page:unknown}):QuickReference {
    const name=cleanName(input.name),page=cleanPage(input.page),file=typeof input.fileId==='string'?this.file(input.fileId):undefined;
    if(!file||file.campaignId!==campaignId)throw Error('Arquivo fora da campanha.');
    if(page!==null&&file.mimeType!=='application/pdf')throw Error('Página só se aplica a PDF.');
    const position=((this.store.db.prepare('SELECT MAX(position) AS value FROM quick_references WHERE campaign_id=?').get(campaignId) as {value:number|null}).value??-1)+1;
    const quick={id:randomUUID(),campaignId,name,fileId:file.id,page,position};
    this.store.db.prepare('INSERT INTO quick_references(id,campaign_id,name,file_id,page,position) VALUES(?,?,?,?,?,?)').run(quick.id,campaignId,name,file.id,page,position);return quick;
  }
  updateQuick(id:string,input:{name:unknown;page:unknown}):QuickReference {const quick=this.quick(id);if(!quick)throw Error('Acesso rápido inexistente.');const name=cleanName(input.name),page=cleanPage(input.page),file=this.file(quick.fileId);if(page!==null&&file?.mimeType!=='application/pdf')throw Error('Página só se aplica a PDF.');this.store.db.prepare('UPDATE quick_references SET name=?,page=? WHERE id=?').run(name,page,id);return this.quick(id)!;}
  quick(id:string):QuickReference|undefined{return this.store.db.prepare('SELECT id,campaign_id AS campaignId,name,file_id AS fileId,page,position FROM quick_references WHERE id=?').get(id) as QuickReference|undefined;}
  removeQuick(id:string):void {this.store.db.prepare('DELETE FROM quick_references WHERE id=?').run(id);}
  reorder(campaignId:string,ids:string[]):void {
    const current=this.catalog(campaignId,true).quicks.map(item=>item.id);
    if(ids.length!==current.length||new Set(ids).size!==ids.length||ids.some(id=>!current.includes(id)))throw Error('Ordem inválida.');
    this.store.db.transaction(()=>{const statement=this.store.db.prepare('UPDATE quick_references SET position=? WHERE id=? AND campaign_id=?');ids.forEach((id,index)=>statement.run(index,id,campaignId));})();
  }
}
