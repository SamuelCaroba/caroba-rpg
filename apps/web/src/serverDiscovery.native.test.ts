// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
const {discover,register}=vi.hoisted(()=>({discover:vi.fn(),register:vi.fn()}));
vi.mock('@capacitor/core',()=>({Capacitor:{isNativePlatform:()=>true},registerPlugin:register}));
import { discoverServers } from './serverDiscovery';
afterEach(()=>{vi.clearAllMocks();localStorage.clear();vi.unstubAllGlobals();});

it('lista apenas Carobas ativos em IP privado e não concede credencial GM',async()=>{
  register.mockReturnValue({discover});
  discover.mockResolvedValue({servers:[
    {id:'a',name:'PC A',origin:'http://192.168.1.2:4174'},
    {id:'a',name:'PC A',origin:'http://192.168.1.2:4174'},
    {id:'b',name:'PC B',origin:'http://192.168.1.3:4174'},
    {id:'c',name:'Outro programa',origin:'http://192.168.1.4:4174'},
    {id:'d',name:'Externo',origin:'http://8.8.8.8:4174'},
    {id:'e',name:'Fechado',origin:'http://192.168.1.5:4174'}
  ]});
  localStorage.setItem('caroba-master-key','credencial-existente');
  const request=vi.fn(async(url:string,options:RequestInit)=>{
    expect(options.headers).toBeUndefined(); // não enviar credenciais ao descobrir PCs
    if(url.includes('1.5'))throw Error('offline');
    return {ok:true,json:async()=>url.includes('1.4')?{app:'outro'}:{app:'caroba-rpg'}} as Response;
  });vi.stubGlobal('fetch',request);
  expect(await discoverServers()).toEqual([
    {id:'a',name:'PC A',origin:'http://192.168.1.2:4174'},
    {id:'b',name:'PC B',origin:'http://192.168.1.3:4174'}
  ]);
  expect(request).toHaveBeenCalledTimes(4);
  expect(localStorage.getItem('caroba-master-key')).toBe('credencial-existente');
  expect(localStorage.getItem('caroba-lan-server')).toBeNull();
});

it('tenta também o servidor salvo se o Wi-Fi bloquear anúncios',async()=>{
  register.mockReturnValue({discover});discover.mockResolvedValue({servers:[]});
  localStorage.setItem('caroba-lan-server','http://192.168.1.9:4174');
  vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({app:'caroba-rpg',name:'Meu PC',id:'pc'})})));
  expect(await discoverServers()).toEqual([{id:'pc',name:'Meu PC',origin:'http://192.168.1.9:4174'}]);
});
