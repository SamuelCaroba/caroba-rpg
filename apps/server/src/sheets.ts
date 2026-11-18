import { createCharacterSheet, createTemplate, duplicateTemplate, fieldById, migrateSheet, projectSheet, setSheetText, setSheetValue, validateTemplate, type CharacterSheet, type SheetTemplate, type SheetView } from '@caroba/sheet-core';
import type { Actor } from './game.js';
import { Store } from './db.js';

export class SheetService {
  constructor(private store:Store){}
  templates(campaignId:string):SheetTemplate[]{return (this.store.db.prepare('SELECT document FROM sheet_templates WHERE campaign_id=? ORDER BY rowid').all(campaignId) as {document:string}[]).map(row=>validateTemplate(JSON.parse(row.document)));}
  template(id:string):SheetTemplate|undefined {const row=this.store.db.prepare('SELECT document FROM sheet_templates WHERE id=?').get(id) as {document:string}|undefined;return row?validateTemplate(JSON.parse(row.document)):undefined;}
  private hydrate(row:{id:string;campaignId:string;templateId:string;templateVersion:number;name:string;ownerId:string|null;vals:string;version:number}):CharacterSheet {
    const {vals,...rest}=row,template=this.template(rest.templateId);if(!template)throw Error('Modelo inexistente.');
    const data=JSON.parse(vals) as Record<string,unknown>;
    return template.kind==='freeText'?{...rest,kind:'freeText',values:{},text:typeof data.text==='string'?data.text:''}:{...rest,kind:'structured',values:data as CharacterSheet['values']};
  }
  sheets(campaignId:string):CharacterSheet[]{return (this.store.db.prepare('SELECT id,campaign_id AS campaignId,template_id AS templateId,template_version AS templateVersion,name,owner_id AS ownerId,vals AS vals,version FROM character_sheets WHERE campaign_id=? ORDER BY rowid').all(campaignId) as Array<{id:string;campaignId:string;templateId:string;templateVersion:number;name:string;ownerId:string|null;vals:string;version:number}>).map(row=>this.hydrate(row));}
  sheet(id:string):CharacterSheet|undefined {const row=this.store.db.prepare('SELECT id,campaign_id AS campaignId,template_id AS templateId,template_version AS templateVersion,name,owner_id AS ownerId,vals AS vals,version FROM character_sheets WHERE id=?').get(id) as {id:string;campaignId:string;templateId:string;templateVersion:number;name:string;ownerId:string|null;vals:string;version:number}|undefined;return row?this.hydrate(row):undefined;}
  createTemplate(campaignId:string,name:string,imported?:SheetTemplate,kind:'structured'|'freeText'='structured'):SheetTemplate {
    if(!this.store.db.prepare('SELECT 1 FROM campaigns WHERE id=?').get(campaignId))throw Error('Campanha inexistente.');
    const template=imported?validateTemplate({...imported,campaignId}):createTemplate(campaignId,name,kind);
    this.store.db.prepare('INSERT INTO sheet_templates(id,campaign_id,name,version,document) VALUES(?,?,?,?,?)').run(template.id,campaignId,template.name,template.version,JSON.stringify(template));return template;
  }
  duplicateTemplate(id:string):SheetTemplate {const source=this.template(id);if(!source)throw Error('Modelo inexistente.');return this.createTemplate(source.campaignId,'',duplicateTemplate(source));}
  saveTemplate(input:SheetTemplate,expectedVersion:number):SheetTemplate {
    const old=this.template(input.id);if(!old)throw Error('Modelo inexistente.');if(old.campaignId!==input.campaignId)throw Error('Campanha incompatível.');
    if(old.kind!==input.kind)throw Error('O tipo do modelo não pode ser alterado.');
    if(old.version!==expectedVersion)throw Object.assign(Error('Modelo alterado por outra pessoa.'),{code:'CONFLICT'});
    const next=validateTemplate({...input,version:old.version+1});
    this.store.db.transaction(()=>{
      const result=this.store.db.prepare('UPDATE sheet_templates SET name=?,version=?,document=? WHERE id=? AND version=?').run(next.name,next.version,JSON.stringify(next),next.id,expectedVersion);
      if(!result.changes)throw Object.assign(Error('Modelo alterado por outra pessoa.'),{code:'CONFLICT'});
      const update=this.store.db.prepare('UPDATE character_sheets SET template_version=?,vals=?,version=version+1 WHERE id=?');
      for(const sheet of this.sheets(next.campaignId).filter(item=>item.templateId===next.id)){
        const migrated=migrateSheet(sheet,next);update.run(next.version,JSON.stringify(migrated.kind==='freeText'?{text:migrated.text}:migrated.values),sheet.id);
      }
    })();return next;
  }
  deleteTemplate(id:string):void {if(this.store.db.prepare('SELECT 1 FROM character_sheets WHERE template_id=? LIMIT 1').get(id))throw Error('Remova as fichas desse modelo antes de excluí-lo.');this.store.db.prepare('DELETE FROM sheet_templates WHERE id=?').run(id);}
  private validOwner(campaignId:string,ownerId:string|null):void {
    if(ownerId&&!this.store.db.prepare('SELECT 1 FROM players p JOIN rooms r ON r.id=p.room_id WHERE p.id=? AND r.campaign_id=?').get(ownerId,campaignId))throw Error('Dono fora da campanha.');
  }
  createSheet(templateId:string,name:string,ownerId:string|null):CharacterSheet {
    const template=this.template(templateId);if(!template)throw Error('Modelo inexistente.');this.validOwner(template.campaignId,ownerId);
    if(!name.trim()||name.length>80)throw Error('Nome da ficha inválido.');
    const sheet=createCharacterSheet(template,name.trim(),ownerId);
    this.store.db.prepare('INSERT INTO character_sheets(id,campaign_id,template_id,template_version,name,owner_id,vals,version) VALUES(?,?,?,?,?,?,?,?)').run(sheet.id,sheet.campaignId,sheet.templateId,sheet.templateVersion,sheet.name,sheet.ownerId,JSON.stringify(sheet.kind==='freeText'?{text:sheet.text}:sheet.values),sheet.version);
    return sheet;
  }
  assignSheet(id:string,name:string,ownerId:string|null,expectedVersion:number):CharacterSheet {
    const sheet=this.sheet(id);if(!sheet)throw Error('Ficha inexistente.');this.validOwner(sheet.campaignId,ownerId);if(!name.trim()||name.length>80)throw Error('Nome inválido.');
    const result=this.store.db.prepare('UPDATE character_sheets SET name=?,owner_id=?,version=version+1 WHERE id=? AND version=?').run(name.trim(),ownerId,id,expectedVersion);
    if(!result.changes)throw Object.assign(Error('Ficha alterada por outra pessoa.'),{code:'CONFLICT'});
    return this.sheet(id)!;
  }
  deleteSheet(id:string):void {this.store.db.prepare('DELETE FROM character_sheets WHERE id=?').run(id);}
  linkToken(tokenId:string,sheetId:string|null):void {
    const token=this.store.token(tokenId);if(!token)throw Error('Token inexistente.');
    if(sheetId){const sheet=this.sheet(sheetId),room=this.store.roomById(token.roomId);if(!sheet||!room||sheet.campaignId!==room.campaignId)throw Error('Ficha fora da campanha.');
      if(token.ownerId&&sheet.ownerId&&token.ownerId!==sheet.ownerId)throw Error('Dono da ficha difere do token.');
      this.store.db.prepare('DELETE FROM token_sheet_links WHERE sheet_id=?').run(sheetId);
      this.store.db.prepare('INSERT INTO token_sheet_links(token_id,sheet_id) VALUES(?,?) ON CONFLICT(token_id) DO UPDATE SET sheet_id=excluded.sheet_id').run(tokenId,sheetId);
    }else this.store.db.prepare('DELETE FROM token_sheet_links WHERE token_id=?').run(tokenId);
  }
  tokenSheetId(tokenId:string):string|null {return (this.store.db.prepare('SELECT sheet_id AS sheetId FROM token_sheet_links WHERE token_id=?').get(tokenId) as {sheetId:string}|undefined)?.sheetId??null;}
  updateValue(actor:Actor,sheetId:string,fieldId:string,value:unknown,expectedVersion:number):CharacterSheet {
    const room=this.store.roomById(actor.roomId),sheet=this.sheet(sheetId);if(!room||!sheet||sheet.campaignId!==room.campaignId)throw Error('Ficha fora da sala.');
    const template=this.template(sheet.templateId);if(!template)throw Error('Modelo inexistente.');
    const field=fieldById(template,fieldId);if(!field)throw Error('Campo inexistente.');
    if(actor.role==='player'&&(sheet.ownerId!==actor.player?.id||field.visibility==='gm'||!field.editable))throw Error('Você não pode alterar este campo.');
    if(sheet.version!==expectedVersion)throw Object.assign(Error('Ficha alterada por outro participante.'),{code:'CONFLICT'});
    const updated=setSheetValue(sheet,template,fieldId,value);
    const result=this.store.db.prepare('UPDATE character_sheets SET vals=?,version=version+1 WHERE id=? AND version=?').run(JSON.stringify(updated.values),sheetId,expectedVersion);
    if(!result.changes)throw Object.assign(Error('Ficha alterada por outro participante.'),{code:'CONFLICT'});
    this.store.revision(room.id);return updated;
  }
  updateValueAsMaster(sheetId:string,fieldId:string,value:unknown,expectedVersion:number):CharacterSheet {
    const sheet=this.sheet(sheetId);if(!sheet)throw Error('Ficha inexistente.');
    const template=this.template(sheet.templateId);if(!template)throw Error('Modelo inexistente.');
    const updated=setSheetValue(sheet,template,fieldId,value);
    const result=this.store.db.prepare('UPDATE character_sheets SET vals=?,version=version+1 WHERE id=? AND version=?').run(JSON.stringify(updated.values),sheetId,expectedVersion);
    if(!result.changes)throw Object.assign(Error('Ficha alterada por outro participante.'),{code:'CONFLICT'});
    return updated;
  }
  private writeText(sheet:CharacterSheet,value:unknown,expectedVersion:number):CharacterSheet {
    const template=this.template(sheet.templateId);if(!template)throw Error('Modelo inexistente.');
    if(sheet.version!==expectedVersion)throw Object.assign(Error('Ficha alterada por outro participante.'),{code:'CONFLICT'});
    const updated=setSheetText(sheet,template,value);
    const result=this.store.db.prepare('UPDATE character_sheets SET vals=?,version=version+1 WHERE id=? AND version=?').run(JSON.stringify({text:updated.text}),sheet.id,expectedVersion);
    if(!result.changes)throw Object.assign(Error('Ficha alterada por outro participante.'),{code:'CONFLICT'});
    return updated;
  }
  updateText(actor:Actor,sheetId:string,value:unknown,expectedVersion:number):CharacterSheet {
    const room=this.store.roomById(actor.roomId),sheet=this.sheet(sheetId);if(!room||!sheet||sheet.campaignId!==room.campaignId)throw Error('Ficha fora da sala.');
    if(actor.role==='player'&&sheet.ownerId!==actor.player?.id)throw Error('Você não pode alterar esta ficha.');
    const updated=this.writeText(sheet,value,expectedVersion);this.store.revision(room.id);return updated;
  }
  updateTextAsMaster(sheetId:string,value:unknown,expectedVersion:number):CharacterSheet {
    const sheet=this.sheet(sheetId);if(!sheet)throw Error('Ficha inexistente.');return this.writeText(sheet,value,expectedVersion);
  }
  views(actor:Actor):SheetView[] {
    const room=this.store.roomById(actor.roomId);if(!room)throw Error('Sala inexistente.');
    return this.sheets(room.campaignId).flatMap(sheet=>{
      const template=this.template(sheet.templateId);if(!template)return [];
      const viewer=actor.role==='master'?'gm':sheet.ownerId===actor.player?.id?'owner':'other';
      const link=this.store.db.prepare('SELECT token_id AS tokenId FROM token_sheet_links WHERE sheet_id=?').get(sheet.id) as {tokenId:string}|undefined;
      const view=projectSheet(sheet,template,viewer,link?.tokenId??null);return view?[view]:[];
    });
  }
}
