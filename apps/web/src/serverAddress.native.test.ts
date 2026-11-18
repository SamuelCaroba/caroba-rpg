// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core',()=>({Capacitor:{isNativePlatform:()=>true}}));
import { assetUrl, saveLanAddress, serverFetch, serverOrigin, serverUrl } from './serverAddress';
import { localSessionSocket } from './session';

afterEach(()=>{localStorage.clear();vi.unstubAllGlobals();});

it('no APK envia APIs e uploads ao PC, mantendo os presets no bundle local',async()=>{
  saveLanAddress('192.168.1.100:4174');
  expect(serverOrigin()).toBe('http://192.168.1.100:4174');
  expect(serverUrl('/api/join')).toBe('http://192.168.1.100:4174/api/join');
  expect(assetUrl('/uploads/token.png')).toBe('http://192.168.1.100:4174/uploads/token.png');
  expect(assetUrl('/presets/maps/01_floresta_acampamento.png')).toBe('/presets/maps/01_floresta_acampamento.png');
  const request=vi.fn(async()=>new Response('{}'));
  vi.stubGlobal('fetch',request);
  await serverFetch('/api/info');
  expect(request).toHaveBeenCalledWith('http://192.168.1.100:4174/api/info',undefined);
  const socket=vi.fn();
  vi.stubGlobal('WebSocket',socket);
  localSessionSocket(serverOrigin());
  expect(String(socket.mock.calls[0][0])).toBe('ws://192.168.1.100:4174/ws');
});
