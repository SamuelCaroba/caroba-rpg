import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve, extname, basename } from 'node:path';
import { networkInterfaces } from 'node:os';
import { randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import QRCode from 'qrcode';
import sharp from 'sharp';
import { ClientAction, MAP_PRESETS, presetUrl, RoomDisplaySelection, tokenVisual, type ServerEvent } from '@caroba/shared';
import { hash, Store } from './db.js';
import { Game, type Actor } from './game.js';
import { authenticateDisplay, authenticateRoom, sameSecret } from './auth.js';
import { MapImages } from './mapImage.js';
import { canReceiveRoll } from './rollAudience.js';
import { parseTemplateImport, validateTemplate, type SheetTemplate } from '@caroba/sheet-core';
import { MAX_PDF_BYTES, ReferenceService } from './references.js';
import { publicDisplaySnapshot } from './display.js';
import { startDiscovery } from './discovery.js';

const root = resolve(fileURLToPath(new URL('../../../',import.meta.url)));
const dataDir = resolve(process.env.CAROBA_DATA_DIR || join(root,'data'));
const webDir = join(root,'apps','web','dist');
const presetDir = join(root,'apps','web','public','presets','maps');
const store = new Store(join(dataDir,'caroba.sqlite'));
for(const [name] of MAP_PRESETS){const file=join(presetDir,name);if(existsSync(file)){const meta=await sharp(file).metadata();if(meta.width&&meta.height)store.db.prepare('INSERT INTO map_assets(image,pixel_width,pixel_height) VALUES(?,?,?) ON CONFLICT(image) DO UPDATE SET pixel_width=excluded.pixel_width,pixel_height=excluded.pixel_height').run(presetUrl(name),meta.width,meta.height);}}
for(const row of store.db.prepare('SELECT image FROM map_assets WHERE pixel_width IS NULL OR pixel_height IS NULL').all() as {image:string}[]){if(!/^\/uploads\/[a-f0-9-]{36}\.(png|jpg|webp)$/.test(row.image))continue;const file=join(dataDir,'uploads',basename(row.image));if(existsSync(file)){try{const meta=await sharp(file).metadata();if(meta.width&&meta.height)store.db.prepare('UPDATE map_assets SET pixel_width=?,pixel_height=? WHERE image=?').run(meta.width,meta.height,row.image);}catch{/* Arquivo antigo ausente; continuará indisponível para ajuste por imagem. */}}}
const masterKey = store.masterKey();
const mapImages = new MapImages(store,masterKey,dataDir,presetDir);
const game = new Game(store,(roomId,playerId)=>mapImages.url(roomId,playerId));
const references = new ReferenceService(store,dataDir);
const port = Number(process.env.PORT || 4174);
const diceDir = join(root,'apps','dice','dist');
const sockets = new Map<WebSocket, Actor>();
const displaySockets = new Map<WebSocket, string>();
function localNetworkAddresses(){
  return Object.entries(networkInterfaces()).flatMap(([name,addresses])=>(addresses??[])
    .filter(address=>address.family==='IPv4'&&!address.internal&&!address.address.startsWith('169.254.'))
    .map(address=>({name,ip:address.address})))
    .sort((a,b)=>adapterPriority(a.name)-adapterPriority(b.name)||rank(a.ip)-rank(b.ip));
}
const currentIps=()=>[...new Set(localNetworkAddresses().map(address=>address.ip))];
function adapterPriority(name:string){
  if(/vpn|virtual|vmware|vbox|hyper-v|vethernet|wireguard|tailscale|zerotier|loopback/i.test(name))return 2;
  if(/wi[ -]?fi|wireless|wlan/i.test(name))return 0;
  return 1;
}
let discovery:ReturnType<typeof startDiscovery>|undefined;
function rank(ip:string){if(ip.startsWith('192.168.'))return 0;if(/^172\.(1[6-9]|2\d|3[01])\./.test(ip))return 1;if(ip.startsWith('10.'))return 2;return 3;}
const send = (ws: WebSocket, event: ServerEvent) => { if (ws.readyState===WebSocket.OPEN) ws.send(JSON.stringify(event)); };
const sameKey = (key: string) => sameSecret(key,masterKey);
let gmPairing:{code:string;expires:number}|null={code:randomBytes(6).toString('base64url').toUpperCase(),expires:Date.now()+10*60_000};
const gmPairAttempts=new Map<string,{count:number;expires:number}>();
function auth(req: IncomingMessage) { return sameKey((req.headers.authorization || '').replace(/^Bearer /,'')); }
function json(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(data));
}
async function body(req: IncomingMessage, max=100_000): Promise<Buffer> {
  const chunks: Buffer[]=[]; let size=0;
  for await (const chunk of req) { size+=chunk.length; if(size>max) throw Error('Envio muito grande'); chunks.push(chunk); }
  return Buffer.concat(chunks);
}
function broadcast(roomId: string, event: ServerEvent) { for(const [ws,a] of sockets) if(a.roomId===roomId) send(ws,event); }
function displaySnapshots(roomId:string){const room=store.roomById(roomId);if(!room)return;const event={type:'displaySnapshot',data:publicDisplaySnapshot(store,references,room.code)} as const;for(const [ws,id] of displaySockets)if(id===roomId&&ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(event));}
function snapshots(roomId: string) { for(const [ws,a] of sockets) if(a.roomId===roomId) send(ws,{type:'snapshot',data:game.snapshot(a)});displaySnapshots(roomId); }
function campaignSnapshots(campaignId:string){for(const room of store.rooms())if(room.active&&room.campaignId===campaignId)snapshots(room.id);}
function referenceChanged(campaignId:string){for(const room of store.rooms())if(room.active&&room.campaignId===campaignId){broadcast(room.id,{type:'referenceChanged',campaignId});displaySnapshots(room.id);}}
function referenceViewer(req:IncomingMessage,campaignId:string):'master'|'player'|'display'|null {
  if(auth(req))return 'master';
  const displayCode=req.headers['x-caroba-room'],displayToken=req.headers['x-caroba-display'];
  if(typeof displayCode==='string')try{const room=authenticateDisplay(store,displayCode,displayToken);return room.campaignId===campaignId?'display':null;}catch{}
  const code=req.headers['x-caroba-room'],token=req.headers['x-caroba-session'];
  if(typeof code!=='string'||typeof token!=='string')return null;
  try{const actor=authenticateRoom(store,code,{sessionToken:token},masterKey),room=store.roomById(actor.roomId);return actor.role==='player'&&room?.campaignId===campaignId?'player':null;}catch{return null;}
}
function canViewTokenImage(req:IncomingMessage,path:string):boolean {
  const code=req.headers['x-caroba-room'];
  if(typeof code!=='string')return false;
  if(req.headers['x-caroba-display']){
    try{
      authenticateDisplay(store,code,req.headers['x-caroba-display']);
      const content=publicDisplaySnapshot(store,references,code).content;
      return content.type==='grid'&&content.grid.tokens.some(token=>token.image===path);
    }catch{return false;}
  }
  try{
    const actor=authenticateRoom(store,code,{sessionToken:req.headers['x-caroba-session']},masterKey);
    return game.snapshot(actor).tokens.some(token=>tokenVisual(token).image===path||(token.ownerId===actor.player?.id&&(token.image===path||token.forms?.some(form=>form.image===path))));
  }catch{return false;}
}
function presence(roomId:string) {
  const connected=new Map<string,NonNullable<Actor['player']>>();
  for(const actor of sockets.values())if(actor.roomId===roomId&&actor.player)connected.set(actor.player.id,actor.player);
  for(const [ws,actor] of sockets)if(actor.roomId===roomId)send(ws,{type:'presence',players:[...connected.values()].map(player=>actor.role==='master'?{...player,sceneId:store.playerScene(player.id).id}:{id:player.id,roomId:player.roomId,name:player.name})});
}
const server = createServer(async (req,res)=>{
  try {
    const url = new URL(req.url || '/',`http://${req.headers.host || 'localhost'}`);
    const path = url.pathname;
    const origin=req.headers.origin;
    const capacitorOrigin=origin==='http://localhost'||origin==='https://localhost';
    if(capacitorOrigin){
      res.setHeader('Access-Control-Allow-Origin',origin);
      res.setHeader('Vary','Origin');
      res.setHeader('Access-Control-Allow-Methods','GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type, X-Caroba-Room, X-Caroba-Session, X-Caroba-Display');
      res.setHeader('Access-Control-Allow-Private-Network','true');
    }
    if(req.method==='OPTIONS'&&(path.startsWith('/api/')||path.startsWith('/uploads/'))){res.writeHead(capacitorOrigin?204:403);return res.end();}
    if(path==='/api/gm-session' && req.method==='GET') {
      if(!auth(req))return json(res,403,{error:'Autorização GM necessária'});
      return json(res,200,{authorized:true});
    }
    if(path==='/api/gm-pair'&&req.method==='GET'){
      if(!auth(req))return json(res,403,{error:'Acesso do mestre necessário'});
      if(url.searchParams.has('renew')||!gmPairing||gmPairing.expires<Date.now())gmPairing={code:randomBytes(6).toString('base64url').toUpperCase(),expires:Date.now()+10*60_000};
      return json(res,200,{code:gmPairing.code,expires:gmPairing.expires});
    }
    if(path==='/api/gm-pair'&&req.method==='POST'){
      const address=req.socket.remoteAddress||'unknown',now=Date.now(),attempt=gmPairAttempts.get(address);
      if(attempt&&attempt.expires>now&&attempt.count>=6)return json(res,429,{error:'Muitas tentativas. Aguarde alguns minutos.'});
      const input=JSON.parse((await body(req,128)).toString()) as {code?:unknown};
      const code=typeof input.code==='string'?input.code.trim().toUpperCase():'';
      if(!gmPairing||gmPairing.expires<now||!sameSecret(code,gmPairing.code)){
        gmPairAttempts.set(address,{count:(attempt&&attempt.expires>now?attempt.count:0)+1,expires:now+15*60_000});
        return json(res,401,{error:'Código de pareamento inválido ou vencido.'});
      }
      gmPairing=null;gmPairAttempts.delete(address);
      return json(res,200,{masterKey});
    }
    if (path==='/api/info' && req.method==='GET') return json(res,200,{
      ...(discovery?.info()??{app:'caroba-rpg',ips:currentIps(),port}),
      interfaces:localNetworkAddresses()
    });
    if (path==='/api/servers' && req.method==='GET') return json(res,200,{servers:await discovery?.list()??[]});
    if (path==='/api/map-presets' && req.method==='GET') return json(res,200,{presets:MAP_PRESETS.map(([name,label])=>({name,label,url:presetUrl(name),available:!!store.db.prepare('SELECT 1 FROM map_assets WHERE image=? AND pixel_width IS NOT NULL').get(presetUrl(name))}))});
    if (path==='/api/campaigns' && req.method==='GET') { if(!auth(req)) return json(res,401,{error:'Acesso do mestre necessário'}); return json(res,200,{campaigns:store.campaigns(),rooms:store.rooms()}); }
    if (path==='/api/campaigns' && req.method==='POST') {
      if(!auth(req)) return json(res,401,{error:'Acesso do mestre necessário'});
      const input=JSON.parse((await body(req)).toString());
      if(typeof input.name!=='string'||!input.name.trim()||input.name.length>80) return json(res,400,{error:'Nome inválido'});
      return json(res,201,store.createCampaign(input.name.trim()));
    }
    const cleanupMatch=path.match(/^\/api\/campaigns\/([0-9a-f-]{36})\/ended-rooms$/i);
    if(cleanupMatch&&req.method==='DELETE'){
      if(!auth(req))return json(res,401,{error:'Acesso do mestre necessário'});
      if(!store.campaign(cleanupMatch[1]))return json(res,404,{error:'Campanha inexistente'});
      return json(res,200,{deleted:store.deleteEndedRooms(cleanupMatch[1])});
    }
    const deleteEndedMatch=path.match(/^\/api\/campaigns\/([0-9a-f-]{36})\/ended-rooms\/([0-9a-f-]{36})$/i);
    if(deleteEndedMatch&&req.method==='DELETE'){
      if(!auth(req))return json(res,401,{error:'Acesso do mestre necessário'});
      const room=store.rooms().find(item=>item.id===deleteEndedMatch[2]&&item.campaignId===deleteEndedMatch[1]);
      if(!room)return json(res,404,{error:'Sala inexistente nesta campanha'});
      if(room.active)return json(res,409,{error:'Uma sala ativa não pode ser excluída'});
      return json(res,200,{deleted:store.deleteEndedRooms(deleteEndedMatch[1],room.id)});
    }
    const displayMatch=path.match(/^\/api\/rooms\/(\d{4})\/display(-access)?$/);
    if(displayMatch){
      if(!auth(req))return json(res,401,{error:'Acesso do mestre necessário'});
      const room=store.room(displayMatch[1]);if(!room)return json(res,404,{error:'Sala inexistente'});
      if(displayMatch[2]==='-access'&&req.method==='POST'){
        const ips=currentIps();const ip=url.searchParams.get('ip')||ips[0]||'localhost';if(ip!=='localhost'&&!ips.includes(ip))return json(res,400,{error:'IP inválido'});
        const token=randomBytes(32).toString('base64url');store.setRoomDisplayTokenHash(room.id,hash(token));
        for(const [socket,id] of displaySockets)if(id===room.id)socket.close(4001,'Acesso renovado');
        const displayUrl=`http://${ip}:${port}/display/${room.code}#key=${token}`;
        return json(res,200,{url:displayUrl,qr:await QRCode.toDataURL(displayUrl,{margin:1,width:360})});
      }
      if(!displayMatch[2]&&req.method==='GET')return json(res,200,store.roomDisplay(room.id));
      if(!displayMatch[2]&&req.method==='PUT'){
        const parsed=RoomDisplaySelection.safeParse(JSON.parse((await body(req)).toString()));if(!parsed.success)return json(res,400,{error:'Configuração inválida.'});
        const selection=parsed.data;
        if(selection.mode==='reference'){
          const file=references.file(selection.referenceFileId);
          if(!file||file.campaignId!==room.campaignId||file.visibility!=='all')return json(res,400,{error:'Escolha um material visível para todos da campanha.'});
          if(selection.page!==null&&file.mimeType!=='application/pdf')return json(res,400,{error:'A página só pode ser definida para PDF.'});
        }
        store.updateRoomDisplay(room.id,{mode:selection.mode,referenceFileId:selection.mode==='reference'?selection.referenceFileId:null,page:selection.mode==='reference'?selection.page:null,showLastRoll:selection.showLastRoll});
        store.revision(room.id);displaySnapshots(room.id);return json(res,200,{saved:true});
      }
      return json(res,405,{error:'Método não permitido'});
    }
    const displayMapMatch=path.match(/^\/api\/display\/(\d{4})\/map$/);
    if(displayMapMatch&&req.method==='GET'){
      try{const room=authenticateDisplay(store,displayMapMatch[1],req.headers['x-caroba-display']),scene=store.displayScene(room.id);if(store.roomDisplay(room.id).mode!=='grid'||!store.map(room.id,scene.id).image)return json(res,404,{error:'Imagem indisponível para a Tela da Mesa'});const pixels=await mapImages.render(room.id,scene.id);res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});return res.end(pixels);}
      catch{return json(res,403,{error:'Mapa indisponível'});}
    }
    if(path==='/api/references'&&req.method==='GET'){
      const campaignId=url.searchParams.get('campaignId')||'',viewer=referenceViewer(req,campaignId);
      if(!viewer)return json(res,403,{error:'Acesso à campanha negado'});
      return json(res,200,references.catalog(campaignId,viewer==='master'));
    }
    if(path==='/api/references'&&req.method==='POST'){
      if(!auth(req))return json(res,401,{error:'Acesso do mestre necessário'});
      const campaignId=url.searchParams.get('campaignId')||'';
      const file=await references.create(campaignId,{name:url.searchParams.get('name'),category:url.searchParams.get('category'),folderId:url.searchParams.get('folderId'),visibility:url.searchParams.get('visibility'),filename:url.searchParams.get('filename'),mime:req.headers['content-type']},await body(req,MAX_PDF_BYTES));
      referenceChanged(campaignId);return json(res,201,file);
    }
    if(path==='/api/reference-folders'&&req.method==='POST'){
      if(!auth(req))return json(res,401,{error:'Acesso do mestre necessário'});
      const input=JSON.parse((await body(req)).toString()) as {campaignId:string;name:unknown};
      const folder=references.addFolder(input.campaignId,input.name);referenceChanged(folder.campaignId);return json(res,201,folder);
    }
    const folderMatch=path.match(/^\/api\/reference-folders\/([a-f0-9-]{36})$/);
    if(folderMatch){
      if(!auth(req))return json(res,401,{error:'Acesso do mestre necessário'});
      const folder=references.getFolder(folderMatch[1]);if(!folder)return json(res,404,{error:'Pasta inexistente'});
      if(req.method==='PATCH'){const input=JSON.parse((await body(req)).toString()) as {name:unknown};const updated=references.renameFolder(folder.id,input.name);referenceChanged(folder.campaignId);return json(res,200,updated);}
      if(req.method==='DELETE'){references.removeFolder(folder.id);referenceChanged(folder.campaignId);return json(res,200,{deleted:true});}
    }
    const referenceMatch=path.match(/^\/api\/references\/([a-f0-9-]{36})(?:\/(content))?$/);
    if(referenceMatch){
      const id=referenceMatch[1],operation=referenceMatch[2],file=references.file(id);
      if(!file)return json(res,404,{error:'Arquivo inexistente'});
      if(operation==='content'&&req.method==='GET'){
        const viewer=referenceViewer(req,file.campaignId);
        if(!viewer||(viewer==='player'||viewer==='display')&&file.visibility==='gm')return json(res,403,{error:'Arquivo indisponível'});
        const content=references.content(id);if(!content)return json(res,404,{error:'Conteúdo indisponível'});
        res.writeHead(200,{'Content-Type':file.mimeType,'Content-Length':file.size,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'inline'});
        content.stream.on('error',()=>res.destroy()).pipe(res);return;
      }
      if(!auth(req))return json(res,401,{error:'Acesso do mestre necessário'});
      if(!operation&&req.method==='PATCH'){
        const input=JSON.parse((await body(req)).toString()) as {name:unknown;category:unknown;visibility:unknown;expectedVersion:unknown};
        const updated=references.update(id,input);referenceChanged(file.campaignId);return json(res,200,updated);
      }
      if(operation==='content'&&req.method==='PUT'){
        const expectedVersion=Number(url.searchParams.get('expectedVersion'));
        const updated=await references.replace(id,url.searchParams.get('filename'),req.headers['content-type'],await body(req,MAX_PDF_BYTES),expectedVersion);
        referenceChanged(file.campaignId);return json(res,200,updated);
      }
      if(!operation&&req.method==='DELETE'){references.remove(id);referenceChanged(file.campaignId);return json(res,200,{deleted:true});}
    }
    if(path==='/api/reference-quicks'&&req.method==='POST'){
      if(!auth(req))return json(res,401,{error:'Acesso do mestre necessário'});
      const input=JSON.parse((await body(req)).toString()) as {campaignId:string;name:unknown;fileId:unknown;page:unknown};
      const quick=references.addQuick(input.campaignId,input);referenceChanged(quick.campaignId);return json(res,201,quick);
    }
    if(path==='/api/reference-quicks/order'&&req.method==='PUT'){
      if(!auth(req))return json(res,401,{error:'Acesso do mestre necessário'});
      const input=JSON.parse((await body(req)).toString()) as {campaignId:string;ids:string[]};
      if(!Array.isArray(input.ids)||input.ids.length>1000||input.ids.some(id=>typeof id!=='string'))throw Error('Ordem inválida.');
      references.reorder(input.campaignId,input.ids);referenceChanged(input.campaignId);return json(res,200,{ordered:true});
    }
    const quickMatch=path.match(/^\/api\/reference-quicks\/([a-f0-9-]{36})$/);
    if(quickMatch){
      if(!auth(req))return json(res,401,{error:'Acesso do mestre necessário'});
      const quick=references.quick(quickMatch[1]);if(!quick)return json(res,404,{error:'Acesso rápido inexistente'});
      if(req.method==='PATCH'){const input=JSON.parse((await body(req)).toString()) as {name:unknown;page:unknown};const updated=references.updateQuick(quick.id,input);referenceChanged(quick.campaignId);return json(res,200,updated);}
      if(req.method==='DELETE'){references.removeQuick(quick.id);referenceChanged(quick.campaignId);return json(res,200,{deleted:true});}
    }
    if(path==='/api/sheets'&&req.method==='GET'){
      if(!auth(req))return json(res,401,{error:'Acesso do mestre necessário'});
      const campaignId=url.searchParams.get('campaignId')||'';
      if(!store.campaigns().some(c=>c.id===campaignId))return json(res,404,{error:'Campanha inexistente'});
      return json(res,200,{templates:game.sheets.templates(campaignId),sheets:game.sheets.sheets(campaignId)});
    }
    if(path==='/api/sheet-templates'&&req.method==='POST'){
      if(!auth(req))return json(res,401,{error:'Acesso do mestre necessário'});
      const input=JSON.parse((await body(req,1_000_000)).toString()) as {campaignId:string;name:string;kind?:'structured'|'freeText';templateJson?:string};
      const imported=input.templateJson?parseTemplateImport(input.templateJson,input.campaignId):undefined;
      if(input.kind!==undefined&&input.kind!=='structured'&&input.kind!=='freeText')throw Error('Tipo de ficha inválido.');
      const template=game.sheets.createTemplate(input.campaignId,input.name,imported,input.kind);campaignSnapshots(template.campaignId);return json(res,201,template);
    }
    const templateMatch=path.match(/^\/api\/sheet-templates\/([a-f0-9-]{36})(?:\/(duplicate))?$/);
    if(templateMatch){
      if(!auth(req))return json(res,401,{error:'Acesso do mestre necessário'});
      const [,id,operation]=templateMatch;
      if(operation==='duplicate'&&req.method==='POST'){const template=game.sheets.duplicateTemplate(id);campaignSnapshots(template.campaignId);return json(res,201,template);}
      if(!operation&&req.method==='PUT'){
        const input=JSON.parse((await body(req,1_000_000)).toString()) as {template:SheetTemplate;expectedVersion:number};
        if(input.template?.id!==id)throw Error('ID de modelo incompatível.');
        const template=game.sheets.saveTemplate(validateTemplate(input.template),input.expectedVersion);campaignSnapshots(template.campaignId);return json(res,200,template);
      }
      if(!operation&&req.method==='DELETE'){const old=game.sheets.template(id);if(!old)return json(res,404,{error:'Modelo inexistente'});game.sheets.deleteTemplate(id);campaignSnapshots(old.campaignId);return json(res,200,{deleted:true});}
    }
    if(path==='/api/character-sheets'&&req.method==='POST'){
      if(!auth(req))return json(res,401,{error:'Acesso do mestre necessário'});
      const input=JSON.parse((await body(req)).toString()) as {templateId:string;name:string;ownerId:string|null};
      const sheet=game.sheets.createSheet(input.templateId,input.name,input.ownerId??null);campaignSnapshots(sheet.campaignId);return json(res,201,sheet);
    }
    const characterMatch=path.match(/^\/api\/character-sheets\/([a-f0-9-]{36})(?:\/(values|text))?$/);
    if(characterMatch){
      if(!auth(req))return json(res,401,{error:'Acesso do mestre necessário'});
      const id=characterMatch[1],operation=characterMatch[2],old=game.sheets.sheet(id);if(!old)return json(res,404,{error:'Ficha inexistente'});
      if(operation==='values'&&req.method==='PUT'){const input=JSON.parse((await body(req)).toString()) as {fieldId:string;value:unknown;expectedVersion:number};const sheet=game.sheets.updateValueAsMaster(id,input.fieldId,input.value,input.expectedVersion);campaignSnapshots(sheet.campaignId);return json(res,200,sheet);}
      if(operation==='text'&&req.method==='PUT'){const input=JSON.parse((await body(req,120_000)).toString()) as {text:unknown;expectedVersion:number};const sheet=game.sheets.updateTextAsMaster(id,input.text,input.expectedVersion);campaignSnapshots(sheet.campaignId);return json(res,200,sheet);}
      if(req.method==='PUT'){const input=JSON.parse((await body(req)).toString()) as {name:string;ownerId:string|null;expectedVersion:number};const sheet=game.sheets.assignSheet(id,input.name,input.ownerId??null,input.expectedVersion);campaignSnapshots(sheet.campaignId);return json(res,200,sheet);}
      if(req.method==='DELETE'){game.sheets.deleteSheet(id);campaignSnapshots(old.campaignId);return json(res,200,{deleted:true});}
    }
    if(path==='/api/token-sheet-links'&&req.method==='POST'){
      if(!auth(req))return json(res,401,{error:'Acesso do mestre necessário'});
      const input=JSON.parse((await body(req)).toString()) as {tokenId:string;sheetId:string|null};const token=store.token(input.tokenId);if(!token)return json(res,404,{error:'Token inexistente'});
      game.sheets.linkToken(token.id,input.sheetId??null);store.revision(token.roomId);snapshots(token.roomId);return json(res,200,{linked:true});
    }
    if (path==='/api/rooms' && req.method==='POST') {
      if(!auth(req)) return json(res,401,{error:'Acesso do mestre necessário'});
      const input=JSON.parse((await body(req)).toString());
      if(typeof input.name!=='string'||!input.name.trim()||input.name.length>80) return json(res,400,{error:'Nome inválido'});
      return json(res,201,store.createRoom(input.campaignId,input.name.trim()));
    }
    const endMatch=path.match(/^\/api\/rooms\/([0-9]{4})\/end$/);
    if(endMatch&&req.method==='POST'){
      if(!auth(req))return json(res,401,{error:'Acesso do mestre necessário'});
      const room=store.room(endMatch[1]);if(!room)return json(res,404,{error:'Sala inexistente'});
      store.endRoom(room.id);
      broadcast(room.id,{type:'roomClosed'});
      for(const [ws,actor] of sockets)if(actor.roomId===room.id)ws.close();
      for(const [ws,id] of displaySockets)if(id===room.id){send(ws,{type:'roomClosed'});ws.close(4000,'Mesa encerrada');}
      return json(res,200,{closed:true});
    }
    if (path==='/api/open-rooms' && req.method==='GET') {
      const rooms=store.rooms().filter(room=>room.active).map(({code,name})=>({code,name}));
      return json(res,200,{rooms});
    }
    if (path==='/api/join' && req.method==='POST') {
      const input=JSON.parse((await body(req)).toString());
      if(typeof input.code!=='string'||typeof input.name!=='string'||!input.name.trim()||input.name.length>40) return json(res,400,{error:'Nome ou código inválido'});
      const joined=store.join(input.code,input.name.trim(),typeof input.priorToken==='string'?input.priorToken:undefined);
      snapshots(joined.room.id);
      return json(res,200,joined);
    }
    if (path==='/api/qr' && req.method==='GET') {
      if(!auth(req)) return json(res,401,{error:'Acesso do mestre necessário'});
      const code=url.searchParams.get('code') || ''; if(!store.room(code)) return json(res,404,{error:'Sala inexistente'});
      const ips=currentIps();
      const ip=url.searchParams.get('ip') || ips[0];
      if(!ip||!ips.includes(ip)) return json(res,400,{error:'Conecte o PC à rede dos jogadores e escolha um endereço de rede válido.'});
      const playerUrl=`http://${ip}:${port}/sala/${code}`;
      return json(res,200,{url:playerUrl,qr:await QRCode.toDataURL(playerUrl,{margin:1,width:320})});
    }
    if ((path==='/api/upload'||path==='/api/token-visual-upload') && req.method==='POST') {
      if(path==='/api/upload'){
        if(!auth(req))return json(res,401,{error:'Acesso do mestre necessário'});
      }else{
        const code=req.headers['x-caroba-room'],sessionToken=req.headers['x-caroba-session'],tokenId=url.searchParams.get('tokenId');
        if(typeof code!=='string'||typeof sessionToken!=='string'||!tokenId)return json(res,401,{error:'Sessão necessária'});
        let actor:Actor;try{actor=authenticateRoom(store,code,{sessionToken},masterKey);}catch{return json(res,401,{error:'Sessão inválida'});}
        const token=store.token(tokenId);
        if(!actor.player||!token||token.roomId!==actor.roomId||token.sceneId!==store.playerScene(actor.player.id).id||token.ownerId!==actor.player.id||token.hidden)return json(res,403,{error:'Você não controla este token'});
      }
      const bytes=await body(req,12_000_000), type=req.headers['content-type'];
      const png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
      const jpg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
      const webp=bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
      const ext=png?'png':jpg?'jpg':webp?'webp':null;
      if(!ext || (type && !['image/png','image/jpeg','image/webp','application/octet-stream'].includes(type))) return json(res,400,{error:'Use PNG, JPG ou WebP'});
      const dimensions=await sharp(bytes).metadata();
      if(!dimensions.width||!dimensions.height||dimensions.width>12000||dimensions.height>12000)return json(res,400,{error:'Dimensões inválidas'});
      const file=`${randomUUID()}.${ext}`;
      const {mkdirSync,writeFileSync}=await import('node:fs'); mkdirSync(join(dataDir,'uploads'),{recursive:true}); writeFileSync(join(dataDir,'uploads',file),bytes);
      if(path==='/api/upload')store.db.prepare('INSERT INTO map_assets(image,pixel_width,pixel_height) VALUES(?,?,?) ON CONFLICT(image) DO UPDATE SET pixel_width=excluded.pixel_width,pixel_height=excluded.pixel_height').run(`/uploads/${file}`,dimensions.width,dimensions.height);
      return json(res,201,{url:`/uploads/${file}`});
    }
    const mapMatch=path.match(/^\/api\/map\/([a-f0-9-]{36})\/([a-f0-9-]{36})\/([a-f0-9]{20})\.png$/);
    if(mapMatch&&req.method==='GET'){
      const [,roomId,playerId,marker]=mapMatch;
      const code=req.headers['x-caroba-room'],sessionToken=req.headers['x-caroba-session'];
      if(typeof code!=='string'||typeof sessionToken!=='string')return json(res,401,{error:'Sessão necessária'});
      let actor:Actor;try{actor=authenticateRoom(store,code,{sessionToken},masterKey);}catch{return json(res,401,{error:'Sessão inválida'});}
      if(actor.role!=='player'||actor.roomId!==roomId||actor.player?.id!==playerId)return json(res,403,{error:'Mapa indisponível'});
      if(!store.roomById(roomId)||!mapImages.valid(roomId,playerId,marker))return json(res,403,{error:'Mapa indisponível'});
      const pixels=await mapImages.render(roomId,store.playerScene(playerId).id);
      res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'private, max-age=60','X-Content-Type-Options':'nosniff'});return res.end(pixels);
    }
    if (path.startsWith('/uploads/') && req.method==='GET') {
      const file=path.slice('/uploads/'.length);
      if(!/^[a-f0-9-]{36}\.(png|jpg|webp)$/.test(file)) return json(res,404,{error:'Arquivo não encontrado'});
      if(!auth(req)&&!canViewTokenImage(req,path))return json(res,403,{error:'Imagem indisponível para esta sessão'});
      const full=join(dataDir,'uploads',file); if(!existsSync(full)) return json(res,404,{error:'Arquivo não encontrado'});
      res.writeHead(200,{'Content-Type':file.endsWith('.png')?'image/png':file.endsWith('.jpg')?'image/jpeg':'image/webp','Cache-Control':'private, no-store'});
      return res.end(readFileSync(full));
    }
    if(path.startsWith('/api/'))return json(res,404,{error:'Rota inexistente'});
    if (req.method==='GET') {
      if(path==='/dice'){res.writeHead(308,{Location:'/dice/'});return res.end();}
      const dice=path==='/dice'||path.startsWith('/dice/');
      const directory=dice?diceDir:webDir;
      if(!existsSync(directory)) return json(res,503,{error:'Interface não compilada. Rode npm run build.'});
      let target=resolve(directory,`.${decodeURIComponent(dice?path.slice(5)||'/':path)}`);
      if(target!==directory&&!target.startsWith(directory+'\\')&&!target.startsWith(directory+'/')) return json(res,403,{error:'Acesso negado'});
      const missingAsset=!existsSync(target)&&!!extname(target);
      if(!existsSync(target)||!extname(target)) target=join(directory,'index.html');
      if(missingAsset) return json(res,404,{error:'Arquivo não encontrado'});
      const targetExt=extname(target);
      const entry=targetExt==='.html'||basename(target)==='sw.js';
      const mime:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.ico':'image/x-icon','.png':'image/png','.webmanifest':'application/manifest+json'};
      res.writeHead(200,{'Content-Type':mime[targetExt]||'application/octet-stream','X-Content-Type-Options':'nosniff',...(entry?{'Cache-Control':'no-cache'}:{})});
      return res.end(readFileSync(target));
    }
    json(res,404,{error:'Rota inexistente'});
  } catch(e) { json(res,400,{error:e instanceof Error?e.message:'Erro'}); }
});
const wss = new WebSocketServer({server,path:'/ws',maxPayload:100_000,perMessageDeflate:false});
wss.on('connection',ws=>{
  let attempts=0,windowStart=Date.now();
  ws.on('message',raw=>{
    let rollRequestId:string|undefined;
    try {
      if(Date.now()-windowStart>1000) { windowStart=Date.now(); attempts=0; }
      const msg=JSON.parse(raw.toString());
      if(sockets.has(ws)&&msg?.type==='shareRoll'&&typeof msg.requestId==='string'&&msg.requestId.length<=100)rollRequestId=msg.requestId;
      if(++attempts>40)throw Error('Ações rápidas demais');
      let actor=sockets.get(ws);
      if(!actor&&!displaySockets.has(ws)) {
        if(msg?.type==='displayAuth'&&typeof msg.code==='string'){
          const room=authenticateDisplay(store,msg.code,msg.displayToken);displaySockets.set(ws,room.id);ws.send(JSON.stringify({type:'displaySnapshot',data:publicDisplaySnapshot(store,references,room.code)}));return;
        }
        if(msg?.type!=='auth'||typeof msg.code!=='string') throw Error('Autenticação necessária');
        actor=authenticateRoom(store,msg.code,msg,masterKey);
        const created=actor.player?store.ensurePlayerToken(actor.player):false;
        sockets.set(ws,actor);
        if(created)snapshots(actor.roomId);else send(ws,{type:'snapshot',data:game.snapshot(actor)});
        presence(actor.roomId); return;
      }
      if(displaySockets.has(ws))throw Error('A Tela da Mesa permite somente visualizar.');
      if(!actor)throw Error('Autenticação necessária');
      const action=ClientAction.parse(msg);
      if(action.type==='snapshot') return send(ws,{type:'snapshot',data:game.snapshot(actor)});
      const event=game.act(actor,action);
      if(event?.type==='ping') {
        const sceneId=actor.role==='master'?store.gmScene(actor.roomId).id:store.playerScene(actor.player!.id).id;
        for(const [client,target] of sockets)if(target.roomId===actor.roomId&&(target.role==='master'?store.gmScene(target.roomId).id:store.playerScene(target.player!.id).id)===sceneId)send(client,event);
      }
      else if(event?.type==='rollShared') {
        for(const [client,target] of sockets)if(canReceiveRoll(event.roll,target))send(client,event);
        snapshots(actor.roomId);
      }
      else {
        if(event?.type==='gridModeChanged')broadcast(actor.roomId,event);
        if(event?.type==='tokenMoved') {
          for(const [client,target] of sockets) if(target.roomId===actor.roomId && game.snapshot(target).tokens.some(t=>t.id===event.tokenId)) send(client,event);
        }
        snapshots(actor.roomId);
      }
    } catch(e) {
      if(rollRequestId){send(ws,{type:'rollRejected',requestId:rollRequestId,message:'A sala recusou a rolagem. Confira os valores ou selecione Só eu.'});return;}
      send(ws,{type:'error',message:e instanceof Error?e.message:'Ação inválida',code:(e as {code?:string})?.code}); if((e as {code?:string})?.code==='CONFLICT' && sockets.has(ws)) send(ws,{type:'snapshot',data:game.snapshot(sockets.get(ws)!)}); }
  });
  ws.on('close',()=>{const actor=sockets.get(ws);sockets.delete(ws);displaySockets.delete(ws);if(actor?.player&&store.roomById(actor.roomId))presence(actor.roomId);});
});
server.listen(port,'0.0.0.0',()=>{
  discovery=startDiscovery(port,currentIps);
  console.log(`\nCaroba RPG pronto: http://localhost:${port}/`);
  console.log(`Autorizar primeiro dispositivo GM (10 minutos): ${gmPairing?.code}`);
  for(const ip of currentIps()) console.log(`Na rede: http://${ip}:${port}/`);
  console.log(`Dados: ${dataDir}\n`);
});
for(const signal of ['SIGINT','SIGTERM'] as const)process.once(signal,()=>{discovery?.close();server.close();setTimeout(()=>process.exit(0),300).unref();});
