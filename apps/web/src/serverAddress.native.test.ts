// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core',()=>({Capacitor:{isNativePlatform:()=>true}}));
import { assetUrl, fetchMapImage, saveLanAddress, serverFetch, serverOrigin, serverUrl } from './serverAddress';
import { localSessionSocket } from './session';

afterEach(()=>{localStorage.clear();vi.unstubAllGlobals();});

it('no APK usa o servidor do PC para APIs, uploads e mapas',async()=>{
  saveLanAddress('192.168.1.100:4174');
  expect(serverOrigin()).toBe('http://192.168.1.100:4174');
  expect(serverUrl('/api/join')).toBe('http://192.168.1.100:4174/api/join');
  expect(assetUrl('/uploads/token.png')).toBe('http://192.168.1.100:4174/uploads/token.png');
  const preset='/presets/maps/01_floresta_acampamento.png';
  const protectedMap='/api/map/01234567-89ab-cdef-0123-456789abcdef/fedcba98-7654-3210-fedc-ba9876543210/0123456789abcdef0123.png';
  expect(assetUrl(preset)).toBe(`http://192.168.1.100:4174${preset}`);
  const request=vi.fn(async()=>new Response('{}'));
  vi.stubGlobal('fetch',request);
  await serverFetch('/api/info');
  expect(request).toHaveBeenCalledWith('http://192.168.1.100:4174/api/info',undefined);
  const headers=new Headers({'X-Caroba-Room':'1234','X-Caroba-Session':'sessão'});
  await fetchMapImage(preset,headers);
  expect(request).toHaveBeenLastCalledWith(`http://192.168.1.100:4174${preset}`,undefined);
  await fetchMapImage(protectedMap,headers);
  expect(request).toHaveBeenLastCalledWith(`http://192.168.1.100:4174${protectedMap}`,{headers});
  const socket=vi.fn();
  vi.stubGlobal('WebSocket',socket);
  localSessionSocket(serverOrigin());
  expect(String(socket.mock.calls[0][0])).toBe('ws://192.168.1.100:4174/ws');
});
