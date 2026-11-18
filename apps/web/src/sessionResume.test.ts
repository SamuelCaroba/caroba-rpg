// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { watchSessionResume } from './sessionResume';

afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();});
it('pede snapshot ao retornar sem recriar uma conexão saudável',()=>{
  vi.useFakeTimers();vi.spyOn(document,'visibilityState','get').mockReturnValue('visible');
  const socket={readyState:WebSocket.OPEN,send:vi.fn()} as unknown as WebSocket,reconnect=vi.fn();
  const check=watchSessionResume({socket:()=>socket,reconnect});
  window.dispatchEvent(new Event('pageshow'));
  expect(socket.send).toHaveBeenCalledWith('{"type":"snapshot"}');
  check.receivedSnapshot();vi.advanceTimersByTime(6000);
  expect(reconnect).not.toHaveBeenCalled();check.dispose();
});
it('reconecta uma conexão aparentemente aberta sem resposta e uma conexão fechada',()=>{
  vi.useFakeTimers();vi.spyOn(document,'visibilityState','get').mockReturnValue('visible');
  const socket={readyState:WebSocket.OPEN as number,send:vi.fn()} as unknown as WebSocket,reconnect=vi.fn();
  const check=watchSessionResume({socket:()=>socket,reconnect});
  check.resume();vi.advanceTimersByTime(5000);expect(reconnect).toHaveBeenCalledTimes(1);
  Object.defineProperty(socket,'readyState',{value:WebSocket.CLOSED});
  window.dispatchEvent(new Event('online'));expect(reconnect).toHaveBeenCalledTimes(2);check.dispose();
});
it('suspende a verificação em background e remove listeners ao desmontar',()=>{
  vi.useFakeTimers();const visible=vi.spyOn(document,'visibilityState','get').mockReturnValue('visible');
  const socket={readyState:WebSocket.OPEN,send:vi.fn()} as unknown as WebSocket,reconnect=vi.fn();
  const check=watchSessionResume({socket:()=>socket,reconnect});check.resume();
  visible.mockReturnValue('hidden');document.dispatchEvent(new Event('visibilitychange'));
  vi.advanceTimersByTime(6000);expect(reconnect).not.toHaveBeenCalled();
  check.dispose();visible.mockReturnValue('visible');window.dispatchEvent(new Event('online'));
  expect(socket.send).toHaveBeenCalledTimes(1);
});
