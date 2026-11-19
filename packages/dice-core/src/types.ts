export const MAX_SIDES = 1_000_000_000;
export const MAX_QUANTITY = 10_000;
export const MAX_MODIFIER = 1_000_000_000;
export const CLASSIC_SIDES = [4,6,8,10,12,20,100] as const;

export type DieVisual = 'facet' | 'card';
export type DieIcon = 'none' | 'spark' | 'star' | 'bolt' | 'moon' | 'skull' | 'sun' | 'heart' | 'shield' | 'flame';
export type DiceAppearance = 'classic' | 'arcane' | 'metallic' | 'generic' | '3d';
export interface DieDefinition {
  id: string; sides: number; name: string; color: string; visual: DieVisual; icon: DieIcon;
}
export interface PresetDie {
  id: string; definitionId: string; name?: string; color?: string; visual?: DieVisual; icon?: DieIcon; appearance?: DiceAppearance; imageId?: string;
}
export interface DicePreset { id: string; name: string; dice: PresetDie[] }
export type ArsenalIcon = 'sword' | 'shield' | 'bow' | 'staff' | 'armor' | 'potion' | 'scroll' | 'spark' | 'dice' | 'none';
export interface FavoriteRoll { id: string; name: string; expression: string; createdAt: number; icon?: ArsenalIcon; terms?: DiceInput[] }
export interface RollResult {
  expression: string; sides: number; quantity: number; modifier: number; rolls: number[]; total: number;
  parts?: Omit<RollResult,'parts'>[];
}
export type RollScope = "local" | "table" | "gm";
export interface HistoryEntry extends RollResult { id: string; createdAt: number; label?: string; scope?: RollScope }
export interface DiceSettings { historyLimit: number; haptics: boolean }
export interface DiceState {
  schemaVersion: 1; definitions: DieDefinition[]; presets: DicePreset[];
  activePresetId: string; favorites: FavoriteRoll[]; history: HistoryEntry[]; settings: DiceSettings;
}
export interface DiceRepository {
  load(): Promise<DiceState | null>;
  // Read, apply the synchronous update, and commit in one transaction.
  update(apply: (current: DiceState | null) => DiceState): Promise<DiceState>;
}
export interface RandomSource { uint32(): number }
export interface DiceInput { sides: number; quantity: number; modifier: number }
