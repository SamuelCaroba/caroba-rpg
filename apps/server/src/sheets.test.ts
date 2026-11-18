import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addField, addSection, type SheetTemplate } from '@caroba/sheet-core';
import { Store } from './db';
import { Game, type Actor } from './game';

describe('fichas de campanha no servidor',()=>{
  let dir:string,file:string,store:Store,game:Game,campaignId:string,roomId:string,ana:Actor,beto:Actor,gm:Actor,template:SheetTemplate;
  beforeEach(()=>{
    dir=mkdtempSync(join(tmpdir(),'caroba-sheet-'));file=join(dir,'db.sqlite');store=new Store(file);game=new Game(store);
    campaignId=store.createCampaign('Campanha').id;const room=store.createRoom(campaignId,'Mesa');roomId=room.id;
    const a=store.join(room.code,'Ana'),b=store.join(room.code,'Beto');
    ana={role:'player',player:a.player,roomId,name:'Ana'};beto={role:'player',player:b.player,roomId,name:'Beto'};gm={role:'master',player:null,roomId,name:'Mestre'};
    template=game.sheets.createTemplate(campaignId,'Livre');template=addSection(template,'Recursos');template=addField(template,template.sections[0].id,'Vitalidade','resource');
    template=game.sheets.saveTemplate(template,0);
  });
  afterEach(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
  it('jogador altera a própria ficha e GM vê o valor imediatamente no snapshot',()=>{
    const sheet=game.sheets.createSheet(template.id,'Ana',ana.player!.id),field=template.sections[0].fields[0];
    game.act(ana,{type:'setSheetValue',sheetId:sheet.id,fieldId:field.id,value:{current:27,max:40},expectedVersion:0});
    expect(game.snapshot(gm).sheets.find(item=>item.id===sheet.id)?.values[field.id]).toEqual({current:27,max:40});
    expect(game.snapshot(ana).sheets.find(item=>item.id===sheet.id)?.version).toBe(1);
  });
  it('bloqueia alteração alheia, edição estrutural pelo jogador e campo somente GM',()=>{
    const sheet=game.sheets.createSheet(template.id,'Ana',ana.player!.id),field=template.sections[0].fields[0];
    expect(()=>game.act(beto,{type:'setSheetValue',sheetId:sheet.id,fieldId:field.id,value:{current:1,max:1},expectedVersion:0})).toThrow('não pode');
    const changed={...template,sections:template.sections.map(section=>({...section,fields:section.fields.map(item=>({...item,visibility:'gm' as const}))}))};
    template=game.sheets.saveTemplate(changed,template.version);
    expect(()=>game.act(ana,{type:'setSheetValue',sheetId:sheet.id,fieldId:field.id,value:{current:1,max:1},expectedVersion:1})).toThrow('não pode');
    expect(game.snapshot(ana).sheets[0].template.sections).toHaveLength(0);
    expect(game.snapshot(beto).sheets).toHaveLength(0);
    expect(()=>game.act(ana,{type:'setGridMode',mode:'combat'})).toThrow('mestre');
  });
  it('GM altera qualquer ficha; versão impede sobrescrita concorrente',()=>{
    const sheet=game.sheets.createSheet(template.id,'Ana',ana.player!.id),field=template.sections[0].fields[0];
    game.act(gm,{type:'setSheetValue',sheetId:sheet.id,fieldId:field.id,value:{current:3,max:8},expectedVersion:0});
    expect(()=>game.act(ana,{type:'setSheetValue',sheetId:sheet.id,fieldId:field.id,value:{current:4,max:8},expectedVersion:0})).toThrow('alterada');
    expect(game.sheets.sheet(sheet.id)?.values[field.id]).toEqual({current:3,max:8});
  });
  it('atribui dono, vincula token opcional e mantém fichas sem token',()=>{
    const sheet=game.sheets.createSheet(template.id,'Livre',null),token=store.tokens(roomId).find(item=>item.ownerId===ana.player!.id)!;
    expect(game.sheets.tokenSheetId(token.id)).toBeNull();expect(game.sheets.sheet(sheet.id)).toBeTruthy();
    const assigned=game.sheets.assignSheet(sheet.id,'Ficha Ana',ana.player!.id,0);expect(assigned.ownerId).toBe(ana.player!.id);
    game.sheets.linkToken(token.id,sheet.id);expect(game.snapshot(ana).sheets.find(item=>item.id===sheet.id)?.tokenId).toBe(token.id);
    game.sheets.linkToken(token.id,null);expect(game.sheets.tokenSheetId(token.id)).toBeNull();
    expect(store.token(token.id)).toBeTruthy();expect(game.sheets.sheet(sheet.id)).toBeTruthy();
  });
  it('modelo novo migra instâncias sem misturar seus valores e persiste após reiniciar',()=>{
    const first=game.sheets.createSheet(template.id,'Ana',ana.player!.id),second=game.sheets.createSheet(template.id,'Beto',beto.player!.id),field=template.sections[0].fields[0];
    game.sheets.updateValue(ana,first.id,field.id,{current:4,max:9},0);
    const next=addField(template,template.sections[0].id,'Nota','shortText');game.sheets.saveTemplate(next,template.version);
    expect(game.sheets.sheet(first.id)?.values[field.id]).toEqual({current:4,max:9});expect(game.sheets.sheet(second.id)?.values[field.id]).toEqual({current:0,max:0});
    expect(game.sheets.sheet(first.id)?.values[next.sections[0].fields[1].id]).toBe('');
    store.close();store=new Store(file);game=new Game(store);
    expect(game.sheets.sheet(first.id)?.values[field.id]).toEqual({current:4,max:9});
    expect(game.sheets.template(template.id)?.version).toBe(2);
  });
  it('salva Texto livre do dono, sincroniza ao GM e bloqueia outro jogador',()=>{
    const textTemplate=game.sheets.createTemplate(campaignId,'Diário',undefined,'freeText');
    const sheet=game.sheets.createSheet(textTemplate.id,'Notas de Ana',ana.player!.id);
    expect(game.snapshot(beto).sheets.some(item=>item.id===sheet.id)).toBe(false);
    expect(()=>game.act(beto,{type:'setSheetText',sheetId:sheet.id,text:'invasão',expectedVersion:0})).toThrow('não pode');
    game.act(ana,{type:'setSheetText',sheetId:sheet.id,text:'Primeira pista',expectedVersion:0});
    expect(game.snapshot(gm).sheets.find(item=>item.id===sheet.id)?.text).toBe('Primeira pista');
    expect(game.snapshot(ana).sheets.find(item=>item.id===sheet.id)?.version).toBe(1);
    expect(()=>game.act(ana,{type:'setSheetText',sheetId:sheet.id,text:'obsoleto',expectedVersion:0})).toThrow('alterada');
    game.act(gm,{type:'setSheetText',sheetId:sheet.id,text:'Anotação do GM',expectedVersion:1});
    const token=store.tokens(roomId).find(item=>item.ownerId===ana.player!.id)!;
    game.sheets.linkToken(token.id,sheet.id);
    expect(game.snapshot(ana).sheets.find(item=>item.id===sheet.id)?.tokenId).toBe(token.id);
    store.close();store=new Store(file);game=new Game(store);
    expect(game.sheets.sheet(sheet.id)?.text).toBe('Anotação do GM');
    expect(game.sheets.template(textTemplate.id)?.kind).toBe('freeText');
  });
});
