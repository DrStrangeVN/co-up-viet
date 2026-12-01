import { DatabaseSync } from 'node:sqlite';

export class Socket {
  readyState = 1;
  messages: any[] = [];
  private attachment: any = { playerId: '', seat: 'spectator', name: 'Khách' };
  serializeAttachment(value: any) { this.attachment = structuredClone(value); }
  deserializeAttachment() { return structuredClone(this.attachment); }
  send(value: string) { this.messages.push(JSON.parse(value)); }
  close() { this.readyState = 3; }
  get state() { return this.messages.filter((msg) => msg.type === 'room_state').at(-1)?.payload; }
}

export function runtime() {
  const db = new DatabaseSync(':memory:');
  let pending = Promise.resolve();
  let alarm: number | null = null;
  const sockets: Socket[] = [];
  const ctx = {
    blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T> {
      const next = pending.then(callback);
      pending = next.then(() => {}, () => {});
      return next;
    },
    getWebSockets: () => sockets,
    storage: {
      sql: {
        exec(query: string, ...bindings: any[]) {
          if (!bindings.length && query.trim().includes(';')) {
            db.exec(query);
            return { toArray: () => [], rowsWritten: 0 };
          }
          const statement = db.prepare(query);
          if (statement.columns().length) return { toArray: () => statement.all(...bindings), rowsWritten: 0 };
          const result = statement.run(...bindings);
          return { toArray: () => [], rowsWritten: Number(result.changes) };
        },
      },
      transactionSync<T>(callback: () => T): T {
        db.exec('BEGIN');
        try { const result = callback(); db.exec('COMMIT'); return result; }
        catch (error) { db.exec('ROLLBACK'); throw error; }
      },
      setAlarm: async (value: number) => { alarm = value; },
      deleteAlarm: async () => { alarm = null; },
    },
  };
  return { ctx: ctx as any, db, sockets, ready: () => pending, get alarm() { return alarm; } };
}
