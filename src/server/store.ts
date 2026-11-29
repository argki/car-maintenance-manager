import fs from 'node:fs/promises';
import path from 'node:path';
import {
  createEmptyStore,
  MaintenanceStoreEngine,
  normalizeStore,
  StoreError,
  type StoreBackend,
} from '../shared/storeEngine.js';
import type { MaintenanceStore } from '../shared/types.js';

export { createEmptyStore, StoreError };

class FileStoreBackend implements StoreBackend {
  private writeQueue: Promise<unknown> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  async read(): Promise<MaintenanceStore> {
    try {
      const content = await fs.readFile(this.filePath, 'utf-8');
      return normalizeStore(JSON.parse(content));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return createEmptyStore();
      }
      throw err;
    }
  }

  private async writeAtomic(store: MaintenanceStore): Promise<MaintenanceStore> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    const payload = JSON.stringify(store, null, 2);
    await fs.writeFile(tmpPath, payload, 'utf-8');
    await fs.rename(tmpPath, this.filePath);
    return store;
  }

  async mutate<T>(fn: (store: MaintenanceStore) => T | Promise<T>): Promise<{
    store: MaintenanceStore;
    result: T;
  }> {
    const task = this.writeQueue.then(async () => {
      const store = await this.read();
      const result = await fn(store);
      store.updatedAt = new Date().toISOString();
      await this.writeAtomic(store);
      return { store, result };
    });

    this.writeQueue = task.catch(() => undefined);
    return task;
  }
}

export class LocalMaintenanceStore extends MaintenanceStoreEngine {
  constructor(filePath: string) {
    super(new FileStoreBackend(filePath));
  }
}
