type Listener = (data: string) => void;

class TerminalDataBus {
  private listeners = new Map<string, Listener>();
  private buffers = new Map<string, string[]>();
  private initialized = false;

  public init(): void {
    if (this.initialized) return;
    this.initialized = true;
    window.liteterm.terminal.onData(({ sessionId, data }) => {
      const listener = this.listeners.get(sessionId);
      if (listener) {
        listener(data);
      } else {
        const buf = this.buffers.get(sessionId) || [];
        buf.push(data);
        if (buf.length > 500) buf.shift();
        this.buffers.set(sessionId, buf);
      }
    });
  }

  public subscribe(sessionId: string, listener: Listener): () => void {
    this.init();
    this.listeners.set(sessionId, listener);
    const pending = this.buffers.get(sessionId);
    if (pending && pending.length > 0) {
      this.buffers.delete(sessionId);
      for (const chunk of pending) {
        listener(chunk);
      }
    }
    return () => {
      if (this.listeners.get(sessionId) === listener) {
        this.listeners.delete(sessionId);
      }
    };
  }

  public clear(sessionId: string): void {
    this.listeners.delete(sessionId);
    this.buffers.delete(sessionId);
  }
}

export const terminalBus = new TerminalDataBus();
