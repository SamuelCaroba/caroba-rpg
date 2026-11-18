import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ModeControl } from './ModeControl';

describe('controle do modo da mesa',()=>{
  it('GM altera Livre/Combate diretamente na aba Grid',()=>{
    const html=renderToStaticMarkup(<ModeControl area="grid" isMaster mode="free" onChange={()=>{}}/>);
    expect(html).toContain('<select');expect(html).toContain('Modo da mesa');expect(html).toContain('Combate');
  });
  it('GM fora do Grid e jogadores exibem o modo sem controle de alteração',()=>{
    expect(renderToStaticMarkup(<ModeControl area="gm" isMaster mode="free" onChange={()=>{}}/>)).not.toContain('<select');
    expect(renderToStaticMarkup(<ModeControl area="gm" isMaster={false} mode="combat" onChange={()=>{}}/>)).not.toContain('<select');
  });
});
