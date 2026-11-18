// @vitest-environment jsdom
import React, { act } from 'react';
import { webcrypto } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { initialDiceState, type DiceState } from '@caroba/dice-core';

const storage=vi.hoisted(()=>({load:vi.fn(),update:vi.fn(),loadImage:vi.fn()}));
vi.mock('./storage',()=>({IndexedDbDiceRepository:class{
  load=storage.load;update=storage.update;loadImage=storage.loadImage;
}}));
afterEach(()=>{document.body.innerHTML='';vi.unstubAllGlobals();vi.resetModules();vi.clearAllMocks();});

it('mostra o cabeçalho durante a leitura e restaura a ordem salva sem gravar dados temporários',async()=>{
  (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  vi.stubGlobal('crypto',webcrypto);
  const saved=initialDiceState();
  saved.presets[0].dice.reverse();
  let finish!:(value:DiceState)=>void;
  storage.load.mockReturnValue(new Promise<DiceState>(resolve=>{finish=resolve;}));
  const host=document.createElement('div');host.id='root';document.body.append(host);
  await act(async()=>{await import('./main');});
  expect(host.textContent).toContain('CAROBA DICE');
  expect(host.textContent).not.toContain('Carregando seus dados');
  expect(host.querySelector('[aria-busy="true"]')).toBeTruthy();
  expect(host.querySelector('[role="button"]')).toBeNull();
  expect(storage.load).toHaveBeenCalledTimes(1);
  expect(storage.update).not.toHaveBeenCalled();
  await act(async()=>{finish(saved);});
  expect(host.querySelector('[aria-busy="true"]')).toBeNull();
  expect(host.querySelector('[role="button"]')?.getAttribute('aria-label')).toContain('d100');
  expect(storage.update).not.toHaveBeenCalled();
  expect(host.querySelectorAll('nav.bottom-nav')).toHaveLength(1);
});
