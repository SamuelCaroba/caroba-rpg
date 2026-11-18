import { cellKey, type FogCell, type Token, type Wall } from '@caroba/shared';

// A wall N(x,y) separates (x,y-1) and (x,y); W(x,y) separates (x-1,y) and (x,y).
export function hasLineOfSight(ax: number, ay: number, bx: number, by: number, walls: Wall[]): boolean {
  const blocked = new Set(walls.map(w => `${w.side}:${w.x},${w.y}`));
  let x = ax, y = ay;
  const dx = bx-ax, dy = by-ay, sx = Math.sign(dx), sy = Math.sign(dy);
  const nx = Math.abs(dx), ny = Math.abs(dy);
  let ix = 0, iy = 0;
  while (ix < nx || iy < ny) {
    const crossX = ix < nx && (iy === ny || (1+2*ix)*ny < (1+2*iy)*nx);
    const crossY = iy < ny && (ix === nx || (1+2*iy)*nx < (1+2*ix)*ny);
    // A ray through an exact corner is conservative: any of its four incident edges blocks it.
    const tie = !crossX && !crossY;
    if (tie) {
      const edgeX = sx > 0 ? x+1 : x, edgeY = sy > 0 ? y+1 : y;
      if (blocked.has(`W:${edgeX},${y+sy}`) || blocked.has(`N:${x+sx},${edgeY}`)) return false;
    }
    if (crossX || tie) {
      const edgeX = sx > 0 ? x+1 : x;
      if (blocked.has(`W:${edgeX},${y}`)) return false;
    }
    if (crossY || tie) {
      const edgeY = sy > 0 ? y+1 : y;
      if (blocked.has(`N:${x},${edgeY}`)) return false;
    }
    if (crossX || tie) { x += sx; ix++; }
    if (crossY || tie) { y += sy; iy++; }
  }
  return true;
}
export function visibleTokens(tokens: Token[], fog: FogCell[], walls: Wall[], playerId: string): Token[] {
  const owned = tokens.filter(t => !t.hidden && t.ownerId === playerId);
  const fogMap = new Map(fog.map(f => [cellKey(f.x,f.y),f.level]));
  return tokens.filter(t => {
    if(t.hidden)return false;
    if (t.ownerId === playerId) return true;
    const x=Math.floor(t.x),y=Math.floor(t.y),level=fogMap.get(cellKey(x,y));
    if (level === 'hidden' || level === 'partial') return false;
    return owned.some(o => hasLineOfSight(Math.floor(o.x),Math.floor(o.y),x,y,walls));
  });
}
