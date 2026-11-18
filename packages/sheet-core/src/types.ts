export type FieldType='shortText'|'longText'|'number'|'checkbox'|'counter'|'resource'|'bar'|'select'|'list'|'title'|'separator'|'roll'|'calculated';
export type FieldVisibility='owner'|'gm'|'all';
export type FieldValue=string|number|boolean|boolean[]|string[]|{current:number;max:number};
export interface FieldConfig {min?:number;max?:number;count?:number;options?:string[];expression?:string}
export interface SheetField {id:string;name:string;type:FieldType;visibility:FieldVisibility;editable:boolean;config:FieldConfig}
export interface SheetSection {id:string;name:string;collapsed:boolean;fields:SheetField[]}
interface TemplateBase {id:string;campaignId:string;name:string;version:number}
export interface StructuredTemplate extends TemplateBase {kind:'structured';sections:SheetSection[]}
export interface TextTemplate extends TemplateBase {kind:'freeText';sections:SheetSection[]}
export type SheetTemplate=StructuredTemplate|TextTemplate;
export interface CharacterSheet {id:string;campaignId:string;templateId:string;templateVersion:number;name:string;ownerId:string|null;kind:'structured'|'freeText';values:Record<string,FieldValue>;text?:string;version:number}
export interface TextCharacterSheet extends CharacterSheet {kind:'freeText';text:string}
export interface SheetView extends CharacterSheet {template:SheetTemplate;tokenId:string|null}
export interface SheetRepository {load():Promise<{templates:SheetTemplate[];sheets:CharacterSheet[]}>;save(data:{templates:SheetTemplate[];sheets:CharacterSheet[]}):Promise<void>}
