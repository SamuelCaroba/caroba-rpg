// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { normalizeLanAddress, saveLanAddress, savedLanAddress, serverUrl } from './serverAddress';

afterEach(()=>localStorage.clear());

it('salva o IP privado do PC sem fixar um endereço no aplicativo',()=>{
  expect(saveLanAddress('192.168.1.100:4174')).toBe('http://192.168.1.100:4174');
  expect(savedLanAddress()).toBe('http://192.168.1.100:4174');
  expect(serverUrl('/api/info')).toBe('/api/info'); // versão web mantém a mesma origem
  expect(normalizeLanAddress('10.0.2.2')).toBe('http://10.0.2.2:4174');
});

it('recusa URL externa, credenciais e caminhos',()=>{
  for(const address of ['https://192.168.1.100:4174','8.8.8.8:4174','http://user:pass@192.168.1.100:4174','192.168.1.100:4174/api','192.168.1.100:99999'])expect(()=>normalizeLanAddress(address)).toThrow();
});
