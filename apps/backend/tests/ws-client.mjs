const seatTokens = new Map();
export function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages = [];
    const waiters = [];

    ws.addEventListener('message', (ev) => {
      const parsed = JSON.parse(String(ev.data));
      if (parsed.type === 'room_state' && parsed.payload.seatToken) {
        const room = parsed.payload;
        seatTokens.set(`${new URL(url).origin}:${room.code}:${room[room.yourSeat].playerId}`, room.seatToken);
      }
      messages.push(parsed);
      const index = waiters.findIndex((waiter) => waiter.predicate(parsed));
      if (index >= 0) waiters.splice(index, 1)[0].resolve(parsed);
    });

    ws.addEventListener('open', () => {
      resolve({
        ws,
        send(obj) {
          if (obj?.type === 'join') {
            const code = new URL(url).pathname.split('/').at(-1);
            obj = { ...obj, seatToken: obj.seatToken ?? seatTokens.get(`${new URL(url).origin}:${code}:${obj.playerId}`) };
          }
          ws.send(JSON.stringify(obj));
        },
        waitFor(predicate, timeoutMs = 5000) {
          const existing = messages.find(predicate);
          if (existing) {
            messages.splice(messages.indexOf(existing), 1);
            return Promise.resolve(existing);
          }
          return new Promise((res, rej) => {
            const waiter = {
              predicate,
              resolve: (val) => {
                clearTimeout(timer);
                const idx = messages.indexOf(val);
                if (idx >= 0) messages.splice(idx, 1);
                res(val);
              },
            };
            const timer = setTimeout(() => {
              const idx = waiters.indexOf(waiter);
              if (idx >= 0) waiters.splice(idx, 1);
              rej(new Error(`Timeout waiting for WS message (${timeoutMs}ms)`));
            }, timeoutMs);
            waiters.push(waiter);
          });
        },
        close() {
          ws.close();
        },
      });
    });

    ws.addEventListener('error', (err) => reject(err));
  });
}

