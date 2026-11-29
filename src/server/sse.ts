export interface SseEventPayload {
  type: 'store-updated';
  clientId: string | null;
  updatedAt: string;
}

type SseListener = (chunk: string) => void;

export class SseBroker {
  private readonly listeners = new Set<SseListener>();

  subscribe(listener: SseListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  broadcast(payload: SseEventPayload): void {
    const chunk = `event: ${payload.type}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const listener of this.listeners) {
      try {
        listener(chunk);
      } catch {
        this.listeners.delete(listener);
      }
    }
  }

  get clientCount(): number {
    return this.listeners.size;
  }
}
