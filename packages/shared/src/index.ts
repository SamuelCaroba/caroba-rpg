import { z } from 'zod';
import type { RollResult } from '@caroba/dice-core';
import type { SheetView } from '@caroba/sheet-core';

export type FogLevel = 'visible' | 'partial' | 'hidden';
export type Role = 'master' | 'player';
export type GridMode = 'free' | 'combat';
export interface Campaign { id: string; name: string; createdAt: number }
export interface Room { id: string; campaignId: string; code: string; name: string; revision: number; mode: GridMode; active: boolean }
export type SceneSize='small'|'medium'|'large'|'custom'|'image'|'infinite';
export interface Scene { id:string; roomId:string; name:string; position:number; size:SceneSize; customWidth?:number; customHeight?:number; backgroundColor?:string }
export interface Player { id: string; roomId: string; name: string; sceneId?:string }
export interface Character { id: string; roomId: string; tokenId: string; abilities: string[] }
export interface Token {
  id: string; roomId: string; sceneId?:string; name: string; image: string | null; color: string;
  size: number; hp: number; maxHp: number; mana: number; status: string;
  ownerId: string | null; x: number; y: number; hidden: boolean; version: number;
  forms?: TokenForm[]; activeFormId?: string | null; conditions?: TokenCondition[];
}
export interface TokenForm { id:string; name:string; image:string|null; color:string }
export interface TokenCondition { id:string; name:string; note:string; active:boolean }
export interface Wall { id: string; roomId: string; x: number; y: number; side: 'N' | 'W' }
export interface Terrain { x: number; y: number; color: string }
export type AreaEffect='fire'|'water'|'mist'|'difficult';
export type GridShape={shape:'circle';x:number;y:number;radius:number}|{shape:'rect';x:number;y:number;width:number;height:number};
export type GridArea=GridShape & {id:string;roomId:string;effect:AreaEffect;erasedCells?:Array<{x:number;y:number}>};
export interface FogCell { x: number; y: number; level: FogLevel }
export interface MapText { id: string; roomId: string; x: number; y: number; text: string }
export interface MapData { image: string | null; imageX: number; imageY: number; imageScale: number; pixelWidth?:number; pixelHeight?:number }
export interface SessionRoll { id:string; roomId:string; playerId:string|null; by:string; label?:string; scope:'table'|'gm'; result:RollResult; createdAt:number }
export interface PublicDisplayRoll { by:string; label?:string; result:RollResult; createdAt:number }
export interface RoomDisplaySettings { mode:'grid'|'neutral'|'reference'; referenceFileId:string|null; page:number|null; showLastRoll:boolean }
export interface PublicDisplayGrid {
  sceneSize:SceneSize;
  sceneCustomWidth?:number;sceneCustomHeight?:number;sceneBackgroundColor?:string;
  map:{hasImage:boolean;imageX:number;imageY:number;imageScale:number;imageKey:string;pixelWidth?:number;pixelHeight?:number};
  tokens:Array<Pick<Token,'id'|'name'|'image'|'color'|'size'|'x'|'y'>>;
  walls:Array<Pick<Wall,'x'|'y'|'side'>>;
  terrain:Terrain[]; effects:GridArea[]; fog:FogCell[]; texts:Array<Pick<MapText,'x'|'y'|'text'>>;
}
export type PublicDisplayReference = Pick<ReferenceFile,'id'|'name'|'mimeType'|'version'|'hash'>;
export type PublicDisplayContent = {type:'neutral'}|{type:'grid';grid:PublicDisplayGrid}|{type:'reference';file:PublicDisplayReference;page:number|null};
export interface PublicDisplaySnapshot {
  room:{code:string;name:string;mode:GridMode}; campaignName:string;
  content:PublicDisplayContent; showLastRoll:boolean; lastPublicRoll:PublicDisplayRoll|null;
}
export type ReferenceMime='application/pdf'|'image/png'|'image/jpeg'|'image/webp'|'text/markdown';
export type ReferenceVisibility='all'|'gm';
export interface ReferenceFolder { id:string; campaignId:string; name:string }
export interface ReferenceFile { id:string; campaignId:string; name:string; category:string; folderId?:string|null; mimeType:ReferenceMime; visibility:ReferenceVisibility; version:number; hash:string; size:number; createdAt:number; updatedAt:number }
export interface QuickReference { id:string; campaignId:string; name:string; fileId:string; page:number|null; position:number }
export interface ReferenceCatalog { files:ReferenceFile[]; quicks:QuickReference[]; folders?:ReferenceFolder[] }
export type RoomRollResult=RollResult;
export interface Snapshot {
  room: Room; me: { role: Role; playerId: string | null; name: string };
  scene:Scene; scenes?:Scene[];
  players: Player[]; characters: Character[]; tokens: Token[]; walls: Wall[]; terrain: Terrain[];
  effects:GridArea[]; fog: FogCell[]; texts: MapText[]; map: MapData; sessionRolls:SessionRoll[]; sheets:SheetView[];
}
const cell = z.number().int().min(-100000).max(100000);
const world = z.number().finite().min(-100000).max(100000);
const id = z.string().uuid();
export const RoomDisplaySelection=z.discriminatedUnion('mode',[
  z.object({mode:z.literal('grid'),showLastRoll:z.boolean()}),
  z.object({mode:z.literal('neutral'),showLastRoll:z.boolean()}),
  z.object({mode:z.literal('reference'),referenceFileId:id,page:z.number().int().min(1).max(10000).nullable(),showLastRoll:z.boolean()})
]);
export type RoomDisplaySelection=z.infer<typeof RoomDisplaySelection>;
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const gridShape=z.discriminatedUnion('shape',[
  z.object({shape:z.literal('circle'),x:world,y:world,radius:z.number().finite().min(0.05).max(20)}),
  z.object({shape:z.literal('rect'),x:world,y:world,width:z.number().finite().min(0.05).max(40),height:z.number().finite().min(0.05).max(40)})
]);
export const GridShapeSchema=gridShape;
const sheetValue=z.union([z.string().max(10000),z.number().finite().min(-1_000_000_000).max(1_000_000_000),z.boolean(),z.array(z.boolean()).max(100),z.array(z.string().max(200)).max(100),z.object({current:z.number().finite(),max:z.number().finite()})]);
export const ClientAction = z.discriminatedUnion('type', [
  z.object({type:z.literal('createScene'),name:z.string().trim().min(1).max(60),size:z.enum(['small','medium','large','custom','image','infinite']).optional(),customWidth:z.number().int().min(4).max(200).optional(),customHeight:z.number().int().min(4).max(200).optional(),backgroundColor:color.optional(),preset:z.string().optional()}),
  z.object({type:z.literal('setSceneSize'),sceneId:id,size:z.enum(['small','medium','large','custom','image','infinite']),customWidth:z.number().int().min(4).max(200).optional(),customHeight:z.number().int().min(4).max(200).optional(),reposition:z.boolean().optional()}),
  z.object({type:z.literal('setSceneBackground'),sceneId:id,color}),
  z.object({type:z.literal('renameScene'),sceneId:id,name:z.string().trim().min(1).max(60)}),
  z.object({type:z.literal('deleteScene'),sceneId:id}),
  z.object({type:z.literal('openScene'),sceneId:id}),
  z.object({type:z.literal('sendPlayersToScene'),sceneId:id,playerIds:z.union([z.literal('all'),z.array(id).min(1).max(100)])}),
  z.object({ type: z.literal('moveToken'), tokenId: id, x: world, y: world, expectedVersion: z.number().int().nonnegative() }),
  z.object({ type: z.literal('createToken'), name: z.string().trim().min(1).max(60), x: world, y: world, color, size: z.number().int().min(1).max(4), ownerId: id.nullable(), image: z.string().max(300).nullable().optional() }),
  z.object({ type: z.literal('createTokens'), name:z.string().trim().min(1).max(60), quantity:z.number().int().min(1).max(30), x:world, y:world, color,size:z.number().int().min(1).max(4),ownerId:id.nullable(),image:z.string().max(300).nullable(),hidden:z.boolean() }),
  z.object({ type:z.literal('moveTokenGroup'),members:z.array(z.object({tokenId:id,expectedVersion:z.number().int().nonnegative()})).min(2).max(50),dx:world,dy:world }),
  z.object({ type:z.literal('addTokenForm'),tokenId:id,name:z.string().trim().min(1).max(60),image:z.string().max(300).nullable(),color }),
  z.object({ type:z.literal('updateTokenForm'),tokenId:id,formId:id,name:z.string().trim().min(1).max(60),image:z.string().max(300).nullable(),color }),
  z.object({ type:z.literal('removeTokenForm'),tokenId:id,formId:id }),
  z.object({ type:z.literal('switchTokenForm'),tokenId:id,formId:id.nullable() }),
  z.object({ type:z.literal('setOwnTokenSize'),tokenId:id,size:z.number().int().min(1).max(4) }),
  z.object({ type:z.literal('addTokenCondition'),tokenId:id,name:z.string().trim().min(1).max(60),note:z.string().max(200) }),
  z.object({ type:z.literal('removeTokenCondition'),tokenId:id,conditionId:id }),
  z.object({ type:z.literal('setTokenConditionActive'),tokenId:id,conditionId:id,active:z.boolean() }),
  z.object({ type: z.literal('setGridMode'), mode: z.enum(['free','combat']) }),
  z.object({ type: z.literal('updateToken'), tokenId: id, patch: z.object({ name: z.string().trim().min(1).max(60), color, size: z.number().int().min(1).max(4), hp: z.number().int().min(-9999).max(99999), maxHp: z.number().int().min(1).max(99999), mana: z.number().int().min(0).max(99999), status: z.string().max(200), ownerId: id.nullable(), hidden: z.boolean(), image: z.string().max(300).nullable() }).partial() }),
  z.object({ type: z.literal('deleteToken'), tokenId: id }),
  z.object({ type: z.literal('deleteTokens'), tokenIds:z.array(id).min(2).max(50) }),
  z.object({ type: z.literal('duplicateToken'), tokenId: id }),
  z.object({ type: z.literal('setAbilities'), tokenId: id, abilities: z.array(z.string().trim().min(1).max(60)).max(20) }),
  z.object({ type: z.literal('paintTerrain'), cells: z.array(z.object({ x: cell, y: cell })).min(1).max(250), color }),
  z.object({ type:z.literal('addGridArea'),effect:z.enum(['fire','water','mist','difficult']),geometry:gridShape }),
  z.object({ type:z.literal('applyArea'),layer:z.enum(['terrain','fog']),operation:z.enum(['erase','paint']),geometry:gridShape,level:z.enum(['visible','partial','hidden']).optional() }),
  z.object({ type: z.literal('paintFog'), cells: z.array(z.object({ x: cell, y: cell })).min(1).max(250), level: z.enum(['visible', 'partial', 'hidden']) }),
  z.object({ type: z.literal('setWall'), x: cell, y: cell, side: z.enum(['N', 'W']), present: z.boolean() }),
  z.object({ type: z.literal('addText'), x: cell, y: cell, text: z.string().trim().min(1).max(120) }),
  z.object({ type: z.literal('deleteText'), id }),
  z.object({ type: z.literal('setMap'), image: z.string().max(300).nullable(), imageX: z.number().min(-100000).max(100000), imageY: z.number().min(-100000).max(100000), imageScale: z.number().min(0.05).max(20),reposition:z.boolean().optional(),fitToScene:z.boolean().optional() }),
  z.object({ type: z.literal('clearMap') }),
  z.object({ type: z.literal('ping'), x: cell, y: cell }),
  z.object({ type:z.literal('shareRoll'), requestId:id, scope:z.enum(['table','gm']), label:z.string().trim().max(80).optional(), terms:z.array(z.object({sides:z.number().int().min(1).max(1_000_000_000),quantity:z.number().int().min(1).max(1000),modifier:z.number().int().min(-1_000_000_000).max(1_000_000_000)})).min(1).max(16).refine(terms=>terms.reduce((sum,term)=>sum+term.quantity,0)<=1000) }),
  z.object({type:z.literal('setSheetValue'),sheetId:id,fieldId:id,value:sheetValue,expectedVersion:z.number().int().nonnegative()}),
  z.object({type:z.literal('setSheetText'),sheetId:id,text:z.string().max(100000),expectedVersion:z.number().int().nonnegative()}),
  z.object({ type: z.literal('snapshot') })
]);
export type ClientAction = z.infer<typeof ClientAction>;
export type ServerEvent =
  | { type: 'snapshot'; data: Snapshot }
  | { type: 'displaySnapshot'; data: PublicDisplaySnapshot }
  | { type: 'tokenMoved'; tokenId: string; x: number; y: number; version: number; revision: number }
  | { type: 'gridModeChanged'; mode: GridMode }
  | { type: 'presence'; players: Player[] }
  | { type: 'roomClosed' }
  | { type: 'ping'; x: number; y: number; by: string }
  | { type:'rollRejected'; requestId:string; message:string }
  | { type:'rollShared'; requestId:string; roll:SessionRoll }
  | { type:'referenceChanged'; campaignId:string }
  | { type: 'error'; message: string; code?: string };
const nearestCell=(value:number)=>Math.sign(value)*Math.floor(Math.abs(value)+0.5);
export const worldPositionToCell = (position: {x:number;y:number}) => ({x:nearestCell(position.x),y:nearestCell(position.y)});
export const cellToWorldPosition = (cell: {x:number;y:number}) => ({x:cell.x,y:cell.y});
export const snapToGrid = (position: {x:number;y:number}) => cellToWorldPosition(worldPositionToCell(position));
export const snap = (n: number) => Math.round(n);
export const cellKey = (x: number, y: number) => `${x},${y}`;
export { shapeFromDrag, shapeBounds, containsPoint, cellsInShape, areasOverlap, tokensInArea, groupPositions, visibleAreaFragments, tokenVisual } from './gridGeometry';
export { SCENE_DIMENSIONS, SCENE_SIZE_LABELS, MAP_PRESETS, presetUrl, sceneBounds, containsCell, containsRect, clampRect } from './scene';
export type { SceneBounds } from './scene';
