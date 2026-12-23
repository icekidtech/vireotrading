import { WEB_SOCKET_OPEN, type SocketLike } from '../../src/market-data/live/live.types.js';

/** A WebSocket that records what is sent and lets a test play the provider's side. */
export class FakeSocket implements SocketLike {
  readyState = 0;
  onopen: SocketLike['onopen'] = null;
  onmessage: SocketLike['onmessage'] = null;
  onclose: SocketLike['onclose'] = null;
  onerror: SocketLike['onerror'] = null;
  sent: unknown[] = [];
  closed = false;

  constructor(readonly url: string) {}

  send(data: string) {
    this.sent.push(JSON.parse(data));
  }

  close() {
    this.closed = true;
    this.readyState = 3;
  }

  // ---- the provider's side ----
  open() {
    this.readyState = WEB_SOCKET_OPEN;
    this.onopen?.({});
  }

  receive(message: unknown) {
    this.onmessage?.({ data: typeof message === 'string' ? message : JSON.stringify(message) });
  }

  drop() {
    this.readyState = 3;
    this.onclose?.({ code: 1006 });
  }
}

/** A factory that remembers every socket it made. */
export function socketFactory() {
  const sockets: FakeSocket[] = [];
  const make = (url: string) => {
    const socket = new FakeSocket(url);
    sockets.push(socket);
    return socket;
  };
  return { make, sockets, last: () => sockets.at(-1)! };
}
