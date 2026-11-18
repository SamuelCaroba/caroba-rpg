import type { SessionRoll } from '@caroba/shared';
import type { Actor } from './game.js';

export function canReceiveRoll(roll:SessionRoll,recipient:Actor):boolean {
  return recipient.roomId===roll.roomId&&(roll.scope==='table'||recipient.role==='master'||recipient.player?.id===roll.playerId);
}
