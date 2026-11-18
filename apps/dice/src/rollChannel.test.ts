import { describe, expect, it, vi } from 'vitest';
import { dispatchRoll } from './rollChannel';

describe('destino das rolagens',()=>{
  it('rolagem Só eu não é enviada à sala',()=>{
    const local=vi.fn(),shared=vi.fn();
    dispatchRoll('local',true,local,shared);
    expect(local).toHaveBeenCalledOnce();expect(shared).not.toHaveBeenCalled();
  });
  it('rolagem para a mesa usa o canal compartilhado',()=>{
    const local=vi.fn(),shared=vi.fn();
    dispatchRoll('table',true,local,shared);
    expect(shared).toHaveBeenCalledOnce();expect(local).not.toHaveBeenCalled();
  });
  it('não envia rolagem privada quando a sala está desconectada',()=>{
    const shared=vi.fn();
    expect(()=>dispatchRoll('gm',false,vi.fn(),shared)).toThrow('desconectada');
    expect(shared).not.toHaveBeenCalled();
  });
});
