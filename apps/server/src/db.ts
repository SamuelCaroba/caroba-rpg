import Database from 'better-sqlite3';
import { randomBytes, randomInt, randomUUID, createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { clampRect, containsCell, containsRect, sceneBounds, type Campaign, type Character, type FogCell, type GridArea, type MapData, type MapText, type Player, type Room, type RoomDisplaySettings, type RoomRollResult, type Scene, type SessionRoll, type Terrain, type Token, type TokenForm, type TokenCondition, type Wall } from '@caroba/shared';

export const hash = (value: string) => createHash('sha256').update(value).digest('hex');
export class Store {
  db: Database.Database;
  constructor(file: string) {
    mkdirSync(dirname(file), { recursive: true });
    this.db = new Database(file);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS campaigns (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES campaigns(id), code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0, mode TEXT NOT NULL DEFAULT 'free', active INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, room_id TEXT NOT NULL REFERENCES rooms(id), name TEXT NOT NULL, session_hash TEXT NOT NULL UNIQUE);
      CREATE TABLE IF NOT EXISTS maps (room_id TEXT PRIMARY KEY REFERENCES rooms(id), image TEXT, image_x REAL NOT NULL DEFAULT 0, image_y REAL NOT NULL DEFAULT 0, image_scale REAL NOT NULL DEFAULT 1);
      CREATE TABLE IF NOT EXISTS scenes (id TEXT PRIMARY KEY,room_id TEXT NOT NULL REFERENCES rooms(id),name TEXT NOT NULL,position INTEGER NOT NULL,size TEXT NOT NULL DEFAULT 'infinite',custom_width INTEGER NOT NULL DEFAULT 24,custom_height INTEGER NOT NULL DEFAULT 18,background_color TEXT NOT NULL DEFAULT '#14212b');
      CREATE TABLE IF NOT EXISTS scene_maps (scene_id TEXT PRIMARY KEY REFERENCES scenes(id) ON DELETE CASCADE,image TEXT,image_x REAL NOT NULL DEFAULT 0,image_y REAL NOT NULL DEFAULT 0,image_scale REAL NOT NULL DEFAULT 1);
      CREATE TABLE IF NOT EXISTS map_assets (image TEXT PRIMARY KEY,pixel_width INTEGER,pixel_height INTEGER);
      CREATE INDEX IF NOT EXISTS scenes_room_idx ON scenes(room_id,position);
      CREATE TABLE IF NOT EXISTS tokens (id TEXT PRIMARY KEY, room_id TEXT NOT NULL REFERENCES rooms(id), name TEXT NOT NULL, image TEXT, color TEXT NOT NULL, size INTEGER NOT NULL, hp INTEGER NOT NULL, max_hp INTEGER NOT NULL, mana INTEGER NOT NULL, status TEXT NOT NULL, owner_id TEXT REFERENCES players(id), x INTEGER NOT NULL, y INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS characters (id TEXT PRIMARY KEY, room_id TEXT NOT NULL REFERENCES rooms(id), token_id TEXT NOT NULL UNIQUE REFERENCES tokens(id) ON DELETE CASCADE, abilities TEXT NOT NULL DEFAULT '[]');
      CREATE TABLE IF NOT EXISTS walls (id TEXT PRIMARY KEY, room_id TEXT NOT NULL REFERENCES rooms(id), scene_id TEXT NOT NULL REFERENCES scenes(id), x INTEGER NOT NULL, y INTEGER NOT NULL, side TEXT NOT NULL, UNIQUE(scene_id,x,y,side));
      CREATE TABLE IF NOT EXISTS terrain (room_id TEXT NOT NULL REFERENCES rooms(id), scene_id TEXT NOT NULL REFERENCES scenes(id), x INTEGER NOT NULL, y INTEGER NOT NULL, color TEXT NOT NULL, PRIMARY KEY(scene_id,x,y));
      CREATE TABLE IF NOT EXISTS grid_areas (id TEXT PRIMARY KEY,room_id TEXT NOT NULL REFERENCES rooms(id),effect TEXT NOT NULL,shape TEXT NOT NULL,x REAL NOT NULL,y REAL NOT NULL,width REAL NOT NULL DEFAULT 0,height REAL NOT NULL DEFAULT 0,radius REAL NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS grid_areas_room_idx ON grid_areas(room_id);
      CREATE TABLE IF NOT EXISTS fog (room_id TEXT NOT NULL REFERENCES rooms(id), scene_id TEXT NOT NULL REFERENCES scenes(id), x INTEGER NOT NULL, y INTEGER NOT NULL, level TEXT NOT NULL, PRIMARY KEY(scene_id,x,y));
      CREATE TABLE IF NOT EXISTS map_texts (id TEXT PRIMARY KEY, room_id TEXT NOT NULL REFERENCES rooms(id), x INTEGER NOT NULL, y INTEGER NOT NULL, text TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS session_rolls (id TEXT PRIMARY KEY, room_id TEXT NOT NULL REFERENCES rooms(id), player_id TEXT, by_name TEXT NOT NULL, scope TEXT NOT NULL, result TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sheet_templates (id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES campaigns(id), name TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0, document TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS sheet_template_campaign_idx ON sheet_templates(campaign_id);
      CREATE TABLE IF NOT EXISTS character_sheets (id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES campaigns(id), template_id TEXT NOT NULL REFERENCES sheet_templates(id), template_version INTEGER NOT NULL, name TEXT NOT NULL, owner_id TEXT REFERENCES players(id), vals TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS character_sheet_campaign_idx ON character_sheets(campaign_id);
      CREATE TABLE IF NOT EXISTS token_sheet_links (token_id TEXT PRIMARY KEY REFERENCES tokens(id) ON DELETE CASCADE, sheet_id TEXT NOT NULL UNIQUE REFERENCES character_sheets(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS reference_files (id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES campaigns(id), name TEXT NOT NULL, category TEXT NOT NULL, mime_type TEXT NOT NULL, visibility TEXT NOT NULL, storage_name TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, hash TEXT NOT NULL, size INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS reference_folders (id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES campaigns(id), name TEXT NOT NULL, UNIQUE(campaign_id,name));
      CREATE INDEX IF NOT EXISTS reference_file_campaign_idx ON reference_files(campaign_id);
      CREATE TABLE IF NOT EXISTS quick_references (id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES campaigns(id), name TEXT NOT NULL, file_id TEXT NOT NULL REFERENCES reference_files(id) ON DELETE CASCADE, page INTEGER, position INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS quick_reference_campaign_idx ON quick_references(campaign_id,position);
      CREATE TABLE IF NOT EXISTS room_displays (room_id TEXT PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE, mode TEXT NOT NULL DEFAULT 'grid', reference_file_id TEXT REFERENCES reference_files(id) ON DELETE SET NULL, page INTEGER, show_last_roll INTEGER NOT NULL DEFAULT 1, token_hash TEXT);
      CREATE INDEX IF NOT EXISTS session_roll_room_idx ON session_rolls(room_id,created_at DESC);
      CREATE INDEX IF NOT EXISTS token_room_idx ON tokens(room_id);
      CREATE INDEX IF NOT EXISTS player_room_idx ON players(room_id);
    `);
    const roomColumns=this.db.pragma('table_info(rooms)') as {name:string}[];
    if(!roomColumns.some(c=>c.name==='mode'))this.db.exec("ALTER TABLE rooms ADD COLUMN mode TEXT NOT NULL DEFAULT 'combat'");
    if(!roomColumns.some(c=>c.name==='active'))this.db.exec("ALTER TABLE rooms ADD COLUMN active INTEGER NOT NULL DEFAULT 1");
    if(!roomColumns.some(c=>c.name==='gm_scene_id'))this.db.exec('ALTER TABLE rooms ADD COLUMN gm_scene_id TEXT');
    const sceneColumns=this.db.pragma('table_info(scenes)') as {name:string}[];
    if(!sceneColumns.some(c=>c.name==='size'))this.db.exec("ALTER TABLE scenes ADD COLUMN size TEXT NOT NULL DEFAULT 'infinite'");
    if(!sceneColumns.some(c=>c.name==='custom_width'))this.db.exec('ALTER TABLE scenes ADD COLUMN custom_width INTEGER NOT NULL DEFAULT 24');
    if(!sceneColumns.some(c=>c.name==='custom_height'))this.db.exec('ALTER TABLE scenes ADD COLUMN custom_height INTEGER NOT NULL DEFAULT 18');
    if(!sceneColumns.some(c=>c.name==='background_color'))this.db.exec("ALTER TABLE scenes ADD COLUMN background_color TEXT NOT NULL DEFAULT '#14212b'");
    const mapAssetColumns=this.db.pragma('table_info(map_assets)') as {name:string}[];
    if(!mapAssetColumns.some(c=>c.name==='pixel_width'))this.db.exec('ALTER TABLE map_assets ADD COLUMN pixel_width INTEGER');
    if(!mapAssetColumns.some(c=>c.name==='pixel_height'))this.db.exec('ALTER TABLE map_assets ADD COLUMN pixel_height INTEGER');
    const playerColumns=this.db.pragma('table_info(players)') as {name:string}[];
    if(!playerColumns.some(c=>c.name==='scene_id'))this.db.exec('ALTER TABLE players ADD COLUMN scene_id TEXT');
    const rollColumns=this.db.pragma('table_info(session_rolls)') as {name:string}[];
    if(!rollColumns.some(c=>c.name==='label'))this.db.exec('ALTER TABLE session_rolls ADD COLUMN label TEXT');
    const tokenColumns=this.db.pragma('table_info(tokens)') as {name:string}[];
    if(!tokenColumns.some(c=>c.name==='forms'))this.db.exec("ALTER TABLE tokens ADD COLUMN forms TEXT NOT NULL DEFAULT '[]'");
    if(!tokenColumns.some(c=>c.name==='active_form_id'))this.db.exec('ALTER TABLE tokens ADD COLUMN active_form_id TEXT');
    if(!tokenColumns.some(c=>c.name==='conditions'))this.db.exec("ALTER TABLE tokens ADD COLUMN conditions TEXT NOT NULL DEFAULT '[]'");
    for(const table of ['tokens','grid_areas','map_texts']){
      const columns=this.db.pragma(`table_info(${table})`) as {name:string}[];
      if(!columns.some(column=>column.name==='scene_id'))this.db.exec(`ALTER TABLE ${table} ADD COLUMN scene_id TEXT`);
      this.db.exec(`CREATE INDEX IF NOT EXISTS ${table}_scene_idx ON ${table}(scene_id)`);
    }
    const referenceColumns=this.db.pragma('table_info(reference_files)') as {name:string}[];
    if(!referenceColumns.some(c=>c.name==='folder_id'))this.db.exec('ALTER TABLE reference_files ADD COLUMN folder_id TEXT REFERENCES reference_folders(id) ON DELETE SET NULL');
    const areaColumns=this.db.pragma('table_info(grid_areas)') as {name:string}[];
    if(!areaColumns.some(c=>c.name==='erased_cells'))this.db.exec("ALTER TABLE grid_areas ADD COLUMN erased_cells TEXT NOT NULL DEFAULT '[]'");
    this.db.transaction(()=>{
      const rooms=this.db.prepare('SELECT id,gm_scene_id AS gmSceneId FROM rooms').all() as Array<{id:string;gmSceneId:string|null}>;
      for(const room of rooms){
        let scene=this.db.prepare('SELECT id FROM scenes WHERE room_id=? ORDER BY position LIMIT 1').get(room.id) as {id:string}|undefined;
        if(!scene){scene={id:randomUUID()};this.db.prepare('INSERT INTO scenes(id,room_id,name,position) VALUES(?,?,?,0)').run(scene.id,room.id,'Cena inicial');}
        if(!room.gmSceneId||!this.db.prepare('SELECT 1 FROM scenes WHERE id=? AND room_id=?').get(room.gmSceneId,room.id))this.db.prepare('UPDATE rooms SET gm_scene_id=? WHERE id=?').run(scene.id,room.id);
        this.db.prepare('UPDATE players SET scene_id=? WHERE room_id=? AND scene_id IS NULL').run(scene.id,room.id);
        for(const table of ['tokens','grid_areas','map_texts'])this.db.prepare(`UPDATE ${table} SET scene_id=? WHERE room_id=? AND scene_id IS NULL`).run(scene.id,room.id);
        if(!this.db.prepare('SELECT 1 FROM scene_maps WHERE scene_id=?').get(scene.id))this.db.prepare('INSERT INTO scene_maps(scene_id,image,image_x,image_y,image_scale) SELECT ?,image,image_x,image_y,image_scale FROM maps WHERE room_id=?').run(scene.id,room.id);
        if(!this.db.prepare('SELECT 1 FROM scene_maps WHERE scene_id=?').get(scene.id))this.db.prepare('INSERT INTO scene_maps(scene_id) VALUES(?)').run(scene.id);
      }
      this.db.prepare('INSERT OR IGNORE INTO map_assets(image) SELECT DISTINCT image FROM scene_maps WHERE image IS NOT NULL').run();
    })();
    this.db.transaction(()=>{
      const schemas={
        walls:'CREATE TABLE walls (id TEXT PRIMARY KEY,room_id TEXT NOT NULL REFERENCES rooms(id),scene_id TEXT NOT NULL REFERENCES scenes(id),x INTEGER NOT NULL,y INTEGER NOT NULL,side TEXT NOT NULL,UNIQUE(scene_id,x,y,side))',
        terrain:'CREATE TABLE terrain (room_id TEXT NOT NULL REFERENCES rooms(id),scene_id TEXT NOT NULL REFERENCES scenes(id),x INTEGER NOT NULL,y INTEGER NOT NULL,color TEXT NOT NULL,PRIMARY KEY(scene_id,x,y))',
        fog:'CREATE TABLE fog (room_id TEXT NOT NULL REFERENCES rooms(id),scene_id TEXT NOT NULL REFERENCES scenes(id),x INTEGER NOT NULL,y INTEGER NOT NULL,level TEXT NOT NULL,PRIMARY KEY(scene_id,x,y))'
      };
      for(const [table,sql] of Object.entries(schemas)){
        const columns=this.db.pragma(`table_info(${table})`) as {name:string}[];
        if(columns.some(column=>column.name==='scene_id'))continue;
        this.db.exec(`ALTER TABLE ${table} RENAME TO ${table}_legacy`);
        this.db.exec(sql);
        const fields=table==='walls'?'id,room_id,x,y,side':table==='terrain'?'room_id,x,y,color':'room_id,x,y,level';
        const values=table==='walls'?'legacy.id,legacy.room_id,rooms.gm_scene_id,legacy.x,legacy.y,legacy.side':table==='terrain'?'legacy.room_id,rooms.gm_scene_id,legacy.x,legacy.y,legacy.color':'legacy.room_id,rooms.gm_scene_id,legacy.x,legacy.y,legacy.level';
        this.db.exec(`INSERT INTO ${table}(${fields.replace('room_id,','room_id,scene_id,')}) SELECT ${values} FROM ${table}_legacy legacy JOIN rooms ON rooms.id=legacy.room_id`);
        this.db.exec(`DROP TABLE ${table}_legacy`);
      }
    })();
  }
  masterKey() {
    let key = (this.db.prepare("SELECT value FROM settings WHERE key='master_key'").get() as {value:string}|undefined)?.value;
    if (!key) { key = randomBytes(32).toString('base64url'); this.db.prepare("INSERT INTO settings(key,value) VALUES('master_key',?)").run(key); }
    return key;
  }
  campaigns(): Campaign[] { return this.db.prepare('SELECT id,name,created_at AS createdAt FROM campaigns ORDER BY created_at DESC').all() as Campaign[]; }
  campaign(id:string):Campaign|undefined {return this.db.prepare('SELECT id,name,created_at AS createdAt FROM campaigns WHERE id=?').get(id) as Campaign|undefined;}
  createCampaign(name: string) {
    const id = randomUUID(), createdAt = Date.now();
    this.db.prepare('INSERT INTO campaigns(id,name,created_at) VALUES(?,?,?)').run(id,name,createdAt);
    return {id,name,createdAt};
  }
  private roomRow(row:(Omit<Room,'active'> & {active:number})|undefined):Room|undefined {return row&&{...row,active:!!row.active};}
  rooms(): Room[] { return (this.db.prepare('SELECT id,campaign_id AS campaignId,code,name,revision,mode,active FROM rooms ORDER BY rowid DESC').all() as Array<Omit<Room,'active'> & {active:number}>).map(row=>this.roomRow(row)!); }
  room(code: string): Room | undefined { return this.roomRow(this.db.prepare('SELECT id,campaign_id AS campaignId,code,name,revision,mode,active FROM rooms WHERE code=? AND active=1').get(code.toUpperCase()) as Omit<Room,'active'> & {active:number}|undefined); }
  roomById(id: string): Room | undefined { return this.roomRow(this.db.prepare('SELECT id,campaign_id AS campaignId,code,name,revision,mode,active FROM rooms WHERE id=? AND active=1').get(id) as Omit<Room,'active'> & {active:number}|undefined); }
  scenes(roomId:string):Scene[]{return this.db.prepare('SELECT id,room_id AS roomId,name,position,size,custom_width AS customWidth,custom_height AS customHeight,background_color AS backgroundColor FROM scenes WHERE room_id=? ORDER BY position,rowid').all(roomId) as Scene[];}
  scene(roomId:string,sceneId:string):Scene|undefined{return this.db.prepare('SELECT id,room_id AS roomId,name,position,size,custom_width AS customWidth,custom_height AS customHeight,background_color AS backgroundColor FROM scenes WHERE id=? AND room_id=?').get(sceneId,roomId) as Scene|undefined;}
  gmScene(roomId:string):Scene{const row=this.db.prepare('SELECT gm_scene_id AS id FROM rooms WHERE id=?').get(roomId) as {id:string|null}|undefined;const scene=row?.id?this.scene(roomId,row.id):undefined;return scene??this.scenes(roomId)[0];}
  playerScene(playerId:string):Scene{const player=this.db.prepare('SELECT room_id AS roomId,scene_id AS sceneId FROM players WHERE id=?').get(playerId) as {roomId:string;sceneId:string|null}|undefined;if(!player)throw Error('Jogador inexistente');return player.sceneId?this.scene(player.roomId,player.sceneId)??this.scenes(player.roomId)[0]:this.scenes(player.roomId)[0];}
  displayScene(roomId:string):Scene{const player=this.players(roomId)[0];return player?this.playerScene(player.id):this.scenes(roomId)[0];}
  createScene(roomId:string,name:string,size:Scene['size']='medium',image:string|null=null,customWidth=24,customHeight=18,backgroundColor='#14212b'):Scene{if(this.scenes(roomId).length>=100)throw Error('Máximo de 100 cenas');const id=randomUUID(),position=this.scenes(roomId).length;this.db.transaction(()=>{this.db.prepare('INSERT INTO scenes(id,room_id,name,position,size,custom_width,custom_height,background_color) VALUES(?,?,?,?,?,?,?,?)').run(id,roomId,name,position,size,customWidth,customHeight,backgroundColor);this.db.prepare('INSERT INTO scene_maps(scene_id,image) VALUES(?,?)').run(id,image);})();return this.scene(roomId,id)!;}
  setSceneSize(roomId:string,sceneId:string,size:Scene['size'],customWidth?:number,customHeight?:number):void{if(!this.scene(roomId,sceneId))throw Error('Cena fora da sala');this.db.prepare('UPDATE scenes SET size=?,custom_width=COALESCE(?,custom_width),custom_height=COALESCE(?,custom_height) WHERE id=?').run(size,customWidth??null,customHeight??null,sceneId);}
  setSceneBackground(roomId:string,sceneId:string,color:string):void{if(!this.scene(roomId,sceneId))throw Error('Cena fora da sala');this.db.prepare('UPDATE scenes SET background_color=? WHERE id=?').run(color,sceneId);}
  resizeScene(roomId:string,sceneId:string,size:Scene['size'],reposition=false,customWidth?:number,customHeight?:number):void{
    const scene=this.scene(roomId,sceneId);if(!scene)throw Error('Cena fora da sala');
    const map=this.map(roomId,sceneId);
    if(size==='image'&&(!map.image||!map.pixelWidth||!map.pixelHeight))throw Error('Adicione uma imagem antes de ajustar o tamanho');
    const bounds=sceneBounds({...scene,size,customWidth:customWidth??scene.customWidth,customHeight:customHeight??scene.customHeight},map);
    if(!bounds){this.setSceneSize(roomId,sceneId,size,customWidth,customHeight);return;}
    const tokens=this.tokens(roomId,sceneId),terrain=this.terrain(roomId,sceneId),fog=this.fog(roomId,sceneId),walls=this.walls(roomId,sceneId),texts=this.texts(roomId,sceneId),areas=this.areas(roomId,sceneId);
    if(tokens.some(token=>token.size>bounds.width||token.size>bounds.height))throw Error('Há token maior que o novo tamanho da cena');
    const areaInside=(area:GridArea)=>area.shape==='rect'?containsRect(bounds,area.x,area.y,area.width,area.height):containsRect(bounds,area.x-area.radius,area.y-area.radius,area.radius*2,area.radius*2);
    const outside=tokens.filter(t=>!containsRect(bounds,t.x,t.y,t.size,t.size)).length+
      [...terrain,...fog,...walls,...texts].filter(item=>!containsCell(bounds,item.x,item.y)).length+areas.filter(area=>!areaInside(area)).length;
    if(outside&&!reposition)throw Error(`${outside} elemento(s) fora do novo limite. Cancele ou escolha reposicionar.`);
    const left=Math.ceil(bounds.left),top=Math.ceil(bounds.top),right=Math.floor(bounds.right)-1,bottom=Math.floor(bounds.bottom)-1;
    if(reposition&&(right<left||bottom<top))throw Error('Imagem pequena demais para reposicionar elementos');
    const allocate=(items:Array<{x:number;y:number}>,key:(item:{x:number;y:number})=>string=()=>'' )=>{
      const used=new Set<string>();
      return items.map(item=>{
        const base={x:Math.max(left,Math.min(right,Math.round(item.x))),y:Math.max(top,Math.min(bottom,Math.round(item.y)))};
        const candidates=[base];for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++)if(x!==base.x||y!==base.y)candidates.push({x,y});
        candidates.sort((a,b)=>(Math.abs(a.x-item.x)+Math.abs(a.y-item.y))-(Math.abs(b.x-item.x)+Math.abs(b.y-item.y)));
        const chosen=candidates.find(cell=>!used.has(`${cell.x},${cell.y},${key(item)}`));
        if(!chosen)throw Error('Cena pequena demais para preservar todos os elementos');
        used.add(`${chosen.x},${chosen.y},${key(item)}`);return chosen;
      });
    };
    this.db.transaction(()=>{
      if(reposition){
        for(const token of tokens){const p=clampRect(bounds,token.x,token.y,token.size,token.size);if(p.x!==token.x||p.y!==token.y)this.db.prepare('UPDATE tokens SET x=?,y=?,version=version+1 WHERE id=?').run(p.x,p.y,token.id);}
        const moveCells=(table:'terrain'|'fog',items:Array<{x:number;y:number;color?:string;level?:string}>)=>{
          const positions=allocate(items);this.db.prepare(`DELETE FROM ${table} WHERE room_id=? AND scene_id=?`).run(roomId,sceneId);
          const insert=this.db.prepare(table==='terrain'?'INSERT INTO terrain(room_id,scene_id,x,y,color) VALUES(?,?,?,?,?)':'INSERT INTO fog(room_id,scene_id,x,y,level) VALUES(?,?,?,?,?)');
          items.forEach((item,index)=>insert.run(roomId,sceneId,positions[index].x,positions[index].y,item.color??item.level));
        };
        moveCells('terrain',terrain);moveCells('fog',fog);
        const wallPositions=allocate(walls,wall=>String((wall as Wall).side));this.db.prepare('DELETE FROM walls WHERE room_id=? AND scene_id=?').run(roomId,sceneId);
        walls.forEach((wall,index)=>this.db.prepare('INSERT INTO walls(id,room_id,scene_id,x,y,side) VALUES(?,?,?,?,?,?)').run(wall.id,roomId,sceneId,wallPositions[index].x,wallPositions[index].y,wall.side));
        for(const item of texts){const x=Math.max(left,Math.min(right,item.x)),y=Math.max(top,Math.min(bottom,item.y));this.db.prepare('UPDATE map_texts SET x=?,y=? WHERE id=?').run(x,y,item.id);}
        for(const area of areas){
          if(area.shape==='rect'){const width=Math.min(area.width,bounds.width),height=Math.min(area.height,bounds.height),p=clampRect(bounds,area.x,area.y,width,height);this.db.prepare('UPDATE grid_areas SET x=?,y=?,width=?,height=? WHERE id=?').run(p.x,p.y,width,height,area.id);}
          else{const radius=Math.min(area.radius,bounds.width/2,bounds.height/2),x=Math.max(bounds.left+radius,Math.min(bounds.right-radius,area.x)),y=Math.max(bounds.top+radius,Math.min(bounds.bottom-radius,area.y));this.db.prepare('UPDATE grid_areas SET x=?,y=?,radius=? WHERE id=?').run(x,y,radius,area.id);}
        }
      }
      this.setSceneSize(roomId,sceneId,size,customWidth,customHeight);
      this.fitSceneMap(roomId,sceneId);
    })();
  }
  renameScene(roomId:string,sceneId:string,name:string):void{if(!this.scene(roomId,sceneId))throw Error('Cena fora da sala');this.db.prepare('UPDATE scenes SET name=? WHERE id=?').run(name,sceneId);}
  openScene(roomId:string,sceneId:string):void{if(!this.scene(roomId,sceneId))throw Error('Cena fora da sala');this.db.prepare('UPDATE rooms SET gm_scene_id=? WHERE id=?').run(sceneId,roomId);}
  sendPlayersToScene(roomId:string,sceneId:string,playerIds:string[]):void{
    const destination=this.scene(roomId,sceneId);if(!destination)throw Error('Cena fora da sala');
    const players=this.players(roomId),allowed=new Set(players.map(player=>player.id));
    if(playerIds.some(id=>!allowed.has(id)))throw Error('Jogador fora da sala');
    const bounds=sceneBounds(destination,this.map(roomId,sceneId));
    this.db.transaction(()=>{for(const id of playerIds){for(const token of this.db.prepare('SELECT id,x,y,size FROM tokens WHERE room_id=? AND owner_id=?').all(roomId,id) as Array<{id:string;x:number;y:number;size:number}>){if(bounds&&(token.size>bounds.width||token.size>bounds.height))throw Error('Token maior que a cena de destino');const point=clampRect(bounds,token.x,token.y,token.size,token.size);this.db.prepare('UPDATE tokens SET scene_id=?,x=?,y=?,version=version+1 WHERE id=?').run(sceneId,point.x,point.y,token.id);}this.db.prepare('UPDATE players SET scene_id=? WHERE id=? AND room_id=?').run(sceneId,id,roomId);}})();
  }
  deleteScene(roomId:string,sceneId:string):void{
    if(!this.scene(roomId,sceneId))throw Error('Cena fora da sala');
    const replacement=this.scenes(roomId).find(scene=>scene.id!==sceneId);if(!replacement)throw Error('A última cena não pode ser excluída');
    const replacementBounds=sceneBounds(replacement,this.map(roomId,replacement.id));
    this.db.transaction(()=>{
      for(const table of ['walls','terrain','grid_areas','fog','map_texts'])this.db.prepare(`DELETE FROM ${table} WHERE room_id=? AND scene_id=?`).run(roomId,sceneId);
      this.db.prepare('DELETE FROM tokens WHERE room_id=? AND scene_id=? AND owner_id IS NULL').run(roomId,sceneId);
      for(const token of this.tokens(roomId,sceneId)){if(replacementBounds&&(token.size>replacementBounds.width||token.size>replacementBounds.height))throw Error('Token maior que a cena de destino');const point=clampRect(replacementBounds,token.x,token.y,token.size,token.size);this.db.prepare('UPDATE tokens SET scene_id=?,x=?,y=?,version=version+1 WHERE id=?').run(replacement.id,point.x,point.y,token.id);}
      this.db.prepare('UPDATE players SET scene_id=? WHERE room_id=? AND scene_id=?').run(replacement.id,roomId,sceneId);
      this.db.prepare('UPDATE rooms SET gm_scene_id=? WHERE id=? AND gm_scene_id=?').run(replacement.id,roomId,sceneId);
      this.db.prepare('DELETE FROM scenes WHERE id=?').run(sceneId);
    })();
  }
  createRoom(campaignId: string, name: string) {
    if (!this.db.prepare('SELECT 1 FROM campaigns WHERE id=?').get(campaignId)) throw Error('Campanha inexistente');
    const first=randomInt(1000,10000);
    let code='';
    for(let offset=0;offset<9000;offset++){
      const candidate=String(1000+(first-1000+offset)%9000);
      if(!this.db.prepare('SELECT 1 FROM rooms WHERE code=?').get(candidate)){code=candidate;break;}
    }
    if(!code)throw Error('Não há códigos de sala disponíveis');
    const id = randomUUID();
    this.db.prepare('INSERT INTO rooms(id,campaign_id,code,name,mode) VALUES(?,?,?,?,?)').run(id,campaignId,code,name,'free');
    this.db.prepare('INSERT INTO maps(room_id) VALUES(?)').run(id);
    const scene=this.createScene(id,'Cena inicial');this.openScene(id,scene.id);
    return this.room(code)!;
  }
  setMode(roomId:string,mode:Room['mode']) {
    this.db.prepare('UPDATE rooms SET mode=?,revision=revision+1 WHERE id=? AND active=1').run(mode,roomId);
    return this.roomById(roomId);
  }
  endRoom(roomId:string) {return this.db.prepare("UPDATE rooms SET active=0,code=code||'-'||id WHERE id=? AND active=1").run(roomId).changes>0;}
  deleteEndedRooms(campaignId:string, roomId?:string):number {
    return this.db.transaction(()=>{
      const rows=this.db.prepare('SELECT id FROM rooms WHERE campaign_id=? AND active=0 AND (? IS NULL OR id=?)').all(campaignId,roomId??null,roomId??null) as {id:string}[];
      for(const {id} of rows){
        this.db.prepare('UPDATE character_sheets SET owner_id=NULL WHERE owner_id IN (SELECT id FROM players WHERE room_id=?)').run(id);
        for(const table of ['characters','walls','terrain','grid_areas','fog','map_texts','session_rolls'])this.db.prepare(`DELETE FROM ${table} WHERE room_id=?`).run(id);
        this.db.prepare('DELETE FROM tokens WHERE room_id=?').run(id);
        this.db.prepare('DELETE FROM players WHERE room_id=?').run(id);
        this.db.prepare('DELETE FROM scene_maps WHERE scene_id IN (SELECT id FROM scenes WHERE room_id=?)').run(id);
        this.db.prepare('DELETE FROM scenes WHERE room_id=?').run(id);
        this.db.prepare('DELETE FROM maps WHERE room_id=?').run(id);
        this.db.prepare('DELETE FROM room_displays WHERE room_id=?').run(id);
        this.db.prepare('DELETE FROM rooms WHERE id=? AND campaign_id=? AND active=0').run(id,campaignId);
      }
      return rows.length;
    })();
  }
  ensurePlayerToken(player:Player):boolean {
    return this.db.transaction(()=>{
      if(this.db.prepare('SELECT 1 FROM tokens WHERE room_id=? AND owner_id=? LIMIT 1').get(player.roomId,player.id))return false;
      const sceneId=player.sceneId??this.scenes(player.roomId)[0].id;
      const occupied=this.tokens(player.roomId,sceneId);
      const bounds=sceneBounds(this.scene(player.roomId,sceneId)!,this.map(player.roomId,sceneId));
      let position:{x:number;y:number}|undefined;
      for(let index=0;index<10_000;index++) {
        const x=2+(index%8)*2,y=2+Math.floor(index/8)*2;
        if(containsRect(bounds,x,y,1,1)&&!occupied.some(token=>x<token.x+token.size&&x+1>token.x&&y<token.y+token.size&&y+1>token.y)) {position={x,y};break;}
      }
      if(!position)throw Error('Não há espaço para criar o personagem');
      const tokenId=randomUUID();
      this.db.prepare('INSERT INTO tokens(id,room_id,scene_id,name,image,color,size,hp,max_hp,mana,status,owner_id,x,y) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(tokenId,player.roomId,sceneId,player.name,null,'#c27a65',1,10,10,0,'',player.id,position.x,position.y);
      this.db.prepare('INSERT INTO characters(id,room_id,token_id) VALUES(?,?,?)').run(randomUUID(),player.roomId,tokenId);
      this.revision(player.roomId);
      return true;
    })();
  }
  join(code: string, name: string, priorToken?: string) {
    return this.db.transaction(()=>{
      const room = this.room(code); if (!room) throw Error('Sala inexistente');
      if (priorToken) {
        const prior = this.playerByToken(priorToken);
        if (prior?.roomId === room.id) {
          this.ensurePlayerToken(prior);
          return {room:this.roomById(room.id)!,player:prior,sessionToken:priorToken};
        }
      }
      const player: Player = {id:randomUUID(),roomId:room.id,name,sceneId:this.scenes(room.id)[0].id};
      const sessionToken = randomBytes(32).toString('base64url');
      this.db.prepare('INSERT INTO players(id,room_id,name,session_hash,scene_id) VALUES(?,?,?,?,?)').run(player.id,room.id,name,hash(sessionToken),player.sceneId);
      this.ensurePlayerToken(player);
      return {room:this.roomById(room.id)!,player,sessionToken};
    })();
  }
  playerByToken(token: string): Player | undefined {
    return this.db.prepare('SELECT id,room_id AS roomId,name,scene_id AS sceneId FROM players WHERE session_hash=?').get(hash(token)) as Player|undefined;
  }
  players(roomId: string): Player[] { return this.db.prepare('SELECT id,room_id AS roomId,name,scene_id AS sceneId FROM players WHERE room_id=? ORDER BY rowid').all(roomId) as Player[]; }
  characters(roomId: string): Character[] { return (this.db.prepare('SELECT id,room_id AS roomId,token_id AS tokenId,abilities FROM characters WHERE room_id=?').all(roomId) as Array<Omit<Character,'abilities'> & {abilities:string}>).map(c=>({...c,abilities:JSON.parse(c.abilities)})); }
  private tokenRow(row:(Omit<Token,'hidden'|'forms'|'activeFormId'|'conditions'> & {hidden:number;forms:string;activeFormId:string|null;conditions:string})|undefined):Token|undefined{return row&&{...row,hidden:!!row.hidden,forms:JSON.parse(row.forms) as TokenForm[],conditions:JSON.parse(row.conditions) as TokenCondition[]};}
  tokens(roomId: string,sceneId=this.gmScene(roomId).id): Token[] { return (this.db.prepare('SELECT id,room_id AS roomId,scene_id AS sceneId,name,image,color,size,hp,max_hp AS maxHp,mana,status,owner_id AS ownerId,x,y,hidden,version,forms,active_form_id AS activeFormId,conditions FROM tokens WHERE room_id=? AND scene_id=?').all(roomId,sceneId) as Array<Omit<Token,'hidden'|'forms'|'activeFormId'|'conditions'> & {hidden:number;forms:string;activeFormId:string|null;conditions:string}>).map(t=>this.tokenRow(t)!); }
  token(id: string): Token | undefined { return this.tokenRow(this.db.prepare('SELECT id,room_id AS roomId,scene_id AS sceneId,name,image,color,size,hp,max_hp AS maxHp,mana,status,owner_id AS ownerId,x,y,hidden,version,forms,active_form_id AS activeFormId,conditions FROM tokens WHERE id=?').get(id) as Omit<Token,'hidden'|'forms'|'activeFormId'|'conditions'> & {hidden:number;forms:string;activeFormId:string|null;conditions:string}|undefined); }
  areas(roomId:string,sceneId=this.gmScene(roomId).id):GridArea[]{const rows=this.db.prepare('SELECT id,room_id AS roomId,effect,shape,x,y,width,height,radius,erased_cells AS erasedCells FROM grid_areas WHERE room_id=? AND scene_id=? ORDER BY rowid').all(roomId,sceneId) as Array<{id:string;roomId:string;effect:GridArea['effect'];shape:'circle'|'rect';x:number;y:number;width:number;height:number;radius:number;erasedCells:string}>;return rows.map(({id,roomId,effect,shape,x,y,width,height,radius,erasedCells})=>shape==='circle'?{id,roomId,effect,shape,x,y,radius,erasedCells:JSON.parse(erasedCells) as Array<{x:number;y:number}>}:{id,roomId,effect,shape,x,y,width,height,erasedCells:JSON.parse(erasedCells) as Array<{x:number;y:number}>});}
  walls(roomId: string,sceneId=this.gmScene(roomId).id): Wall[] { return this.db.prepare('SELECT id,room_id AS roomId,x,y,side FROM walls WHERE room_id=? AND scene_id=?').all(roomId,sceneId) as Wall[]; }
  terrain(roomId: string,sceneId=this.gmScene(roomId).id): Terrain[] { return this.db.prepare('SELECT x,y,color FROM terrain WHERE room_id=? AND scene_id=?').all(roomId,sceneId) as Terrain[]; }
  fog(roomId: string,sceneId=this.gmScene(roomId).id): FogCell[] { return this.db.prepare('SELECT x,y,level FROM fog WHERE room_id=? AND scene_id=?').all(roomId,sceneId) as FogCell[]; }
  texts(roomId: string,sceneId=this.gmScene(roomId).id): MapText[] { return this.db.prepare('SELECT id,room_id AS roomId,x,y,text FROM map_texts WHERE room_id=? AND scene_id=?').all(roomId,sceneId) as MapText[]; }
  map(roomId: string,sceneId=this.gmScene(roomId).id): MapData {if(!this.scene(roomId,sceneId))throw Error('Cena fora da sala');const row = this.db.prepare('SELECT m.image,m.image_x AS imageX,m.image_y AS imageY,m.image_scale AS imageScale,a.pixel_width AS pixelWidth,a.pixel_height AS pixelHeight FROM scene_maps m LEFT JOIN map_assets a ON a.image=m.image WHERE m.scene_id=?').get(sceneId) as MapData|undefined; return row ?? {image:null,imageX:0,imageY:0,imageScale:1}; }
  fitSceneMap(roomId:string,sceneId:string):void{
    const scene=this.scene(roomId,sceneId),map=this.map(roomId,sceneId);
    if(!scene||!map.image||!map.pixelWidth||!map.pixelHeight||scene.size==='infinite'||scene.size==='image')return;
    const bounds=sceneBounds(scene,map);if(!bounds)return;
    const scale=Math.min(20,Math.max(.05,Math.max(bounds.width*64/map.pixelWidth,bounds.height*64/map.pixelHeight)));
    const imageX=bounds.left+(bounds.width-map.pixelWidth/64*scale)/2;
    const imageY=bounds.top+(bounds.height-map.pixelHeight/64*scale)/2;
    this.db.prepare('UPDATE scene_maps SET image_x=?,image_y=?,image_scale=? WHERE scene_id=?').run(imageX,imageY,scale,sceneId);
  }
  roomDisplay(roomId:string):RoomDisplaySettings {
    const row=this.db.prepare('SELECT mode,reference_file_id AS referenceFileId,page,show_last_roll AS showLastRoll FROM room_displays WHERE room_id=?').get(roomId) as ({mode:RoomDisplaySettings['mode'];referenceFileId:string|null;page:number|null;showLastRoll:number}|undefined);
    return row?{...row,showLastRoll:!!row.showLastRoll}:{mode:'grid',referenceFileId:null,page:null,showLastRoll:true};
  }
  updateRoomDisplay(roomId:string,settings:RoomDisplaySettings){
    this.db.prepare(`INSERT INTO room_displays(room_id,mode,reference_file_id,page,show_last_roll) VALUES(?,?,?,?,?)
      ON CONFLICT(room_id) DO UPDATE SET mode=excluded.mode,reference_file_id=excluded.reference_file_id,page=excluded.page,show_last_roll=excluded.show_last_roll`)
      .run(roomId,settings.mode,settings.referenceFileId,settings.page,settings.showLastRoll?1:0);
  }
  setRoomDisplayTokenHash(roomId:string,tokenHash:string){
    this.db.prepare("INSERT INTO room_displays(room_id,token_hash) VALUES(?,?) ON CONFLICT(room_id) DO UPDATE SET token_hash=excluded.token_hash").run(roomId,tokenHash);
  }
  roomDisplayTokenHash(roomId:string):string|null {
    return (this.db.prepare('SELECT token_hash AS tokenHash FROM room_displays WHERE room_id=?').get(roomId) as {tokenHash:string|null}|undefined)?.tokenHash??null;
  }
  addSessionRoll(roomId:string,playerId:string|null,by:string,scope:'table'|'gm',result:RoomRollResult,label?:string):SessionRoll {
    const roll={id:randomUUID(),roomId,playerId,by,...(label?{label}:{}),scope,result,createdAt:Date.now()};
    this.db.prepare('INSERT INTO session_rolls(id,room_id,player_id,by_name,scope,result,created_at,label) VALUES(?,?,?,?,?,?,?,?)').run(roll.id,roomId,playerId,by,scope,JSON.stringify(result),roll.createdAt,label||null);
    this.db.prepare('DELETE FROM session_rolls WHERE room_id=? AND id NOT IN (SELECT id FROM session_rolls WHERE room_id=? ORDER BY created_at DESC,rowid DESC LIMIT 200)').run(roomId,roomId);
    return roll;
  }
  sessionRolls(roomId:string,role:'master'|'player',playerId:string|null):SessionRoll[] {
    const rows=this.db.prepare("SELECT id,room_id AS roomId,player_id AS playerId,by_name AS by,label,scope,result,created_at AS createdAt FROM session_rolls WHERE room_id=? AND (?='master' OR scope='table' OR player_id=?) ORDER BY created_at DESC,rowid DESC LIMIT 50").all(roomId,role,playerId) as Array<Omit<SessionRoll,'result'> & {result:string}>;
    return rows.map(({label,...row})=>({...row,...(label?{label}:{}),result:JSON.parse(row.result) as RoomRollResult}));
  }
  latestPublicRoll(roomId:string):Pick<SessionRoll,'by'|'label'|'result'|'createdAt'>|null {
    const row=this.db.prepare("SELECT by_name AS by,label,result,created_at AS createdAt FROM session_rolls WHERE room_id=? AND scope='table' ORDER BY created_at DESC,rowid DESC LIMIT 1").get(roomId) as {by:string;label:string|null;result:string;createdAt:number}|undefined;
    return row?{by:row.by,...(row.label?{label:row.label}:{}),result:JSON.parse(row.result) as RoomRollResult,createdAt:row.createdAt}:null;
  }
  revision(roomId: string) { this.db.prepare('UPDATE rooms SET revision=revision+1 WHERE id=?').run(roomId); return this.roomById(roomId)!.revision; }
  close() { this.db.close(); }
}
