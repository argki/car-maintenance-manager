import { serveStatic } from '@hono/node-server/serve-static';
import { Hono, type Context } from 'hono';
import { streamSSE } from 'hono/streaming';
import { SseBroker } from './sse.js';
import { LocalMaintenanceStore, StoreError } from './store.js';

export interface CreateAppOptions {
  dataFilePath?: string;
  staticRoot?: string;
  serveClient?: boolean;
}

function requireNonEmptyString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new StoreError(`${label}は必須です。`, 400);
  }
  return value.trim();
}

async function readJsonBody(c: Context): Promise<Record<string, unknown>> {
  try {
    const body = await c.req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new StoreError('リクエストボディは JSON オブジェクトである必要があります。', 400);
    }
    return body as Record<string, unknown>;
  } catch (err) {
    if (err instanceof StoreError) throw err;
    throw new StoreError('JSON の解析に失敗しました。', 400);
  }
}

export function createApp(options: CreateAppOptions = {}): {
  app: Hono;
  store: LocalMaintenanceStore;
  sse: SseBroker;
} {
  const dataFilePath =
    options.dataFilePath ?? process.env.DATA_FILE ?? '/app/data/maintenance.json';
  const staticRoot = options.staticRoot ?? './dist/client';
  const serveClient = options.serveClient ?? true;

  const store = new LocalMaintenanceStore(dataFilePath);
  const sse = new SseBroker();
  const app = new Hono();

  const notifyChange = (c: Context) => {
    const clientId = c.req.header('X-Client-Id') ?? null;
    sse.broadcast({
      type: 'store-updated',
      clientId,
      updatedAt: new Date().toISOString(),
    });
  };

  app.onError((err, c) => {
    if (err instanceof StoreError) {
      return c.json({ error: err.message }, err.statusCode);
    }
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    return c.json({ error: message }, 500);
  });

  app.get('/api/health', (c) => {
    c.header('Access-Control-Allow-Origin', '*');
    return c.json({ ok: true });
  });

  app.get('/api/store', async (c) => {
    const data = await store.read();
    return c.json(data);
  });

  app.get('/api/events', (c) => {
    return streamSSE(c, async (stream) => {
      await stream.writeSSE({
        event: 'connected',
        data: JSON.stringify({ ok: true, connectedAt: new Date().toISOString() }),
      });

      const unsubscribe = sse.subscribe((chunk) => {
        void stream.write(chunk);
      });

      const heartbeat = setInterval(() => {
        void stream.write(': ping\n\n');
      }, 25_000);

      stream.onAbort(() => {
        clearInterval(heartbeat);
        unsubscribe();
      });

      // ストリームが開いている間待機する
      await new Promise<void>((resolve) => {
        stream.onAbort(() => resolve());
      });
    });
  });

  // --- Vehicles ---
  app.post('/api/vehicles', async (c) => {
    const body = await readJsonBody(c);
    const vehicle = await store.addVehicle({
      name: requireNonEmptyString(body.name, '車両名'),
      makeModel: requireNonEmptyString(body.makeModel, 'メーカー・車種'),
      modelCode: typeof body.modelCode === 'string' ? body.modelCode : undefined,
      typeDesignationNumber: requireNonEmptyString(body.typeDesignationNumber, '型式指定番号'),
      classificationNumber: requireNonEmptyString(body.classificationNumber, '類別区分番号'),
      chassisNumber: requireNonEmptyString(body.chassisNumber, '車台番号'),
      firstRegistrationDate:
        typeof body.firstRegistrationDate === 'string' ? body.firstRegistrationDate : undefined,
      firstRegistrationYearMonth:
        typeof body.firstRegistrationYearMonth === 'string'
          ? body.firstRegistrationYearMonth
          : undefined,
      plateNumber: typeof body.plateNumber === 'string' ? body.plateNumber : undefined,
      currentOdometerKm:
        typeof body.currentOdometerKm === 'number' ? body.currentOdometerKm : undefined,
      odometerUpdatedAt:
        typeof body.odometerUpdatedAt === 'string' ? body.odometerUpdatedAt : undefined,
      inspectionDueDate:
        typeof body.inspectionDueDate === 'string' ? body.inspectionDueDate : undefined,
      customFields: Array.isArray(body.customFields)
        ? (body.customFields as Parameters<LocalMaintenanceStore['addVehicle']>[0]['customFields'])
        : undefined,
      notes: typeof body.notes === 'string' ? body.notes : undefined,
      applyMaintenancePresets:
        typeof body.applyMaintenancePresets === 'boolean' ? body.applyMaintenancePresets : true,
      applySystemVersionPresets:
        typeof body.applySystemVersionPresets === 'boolean'
          ? body.applySystemVersionPresets
          : false,
    });
    notifyChange(c);
    return c.json(vehicle, 201);
  });

  app.patch('/api/vehicles/:id', async (c) => {
    const id = c.req.param('id');
    const body = await readJsonBody(c);
    const updated = await store.updateVehicle(
      id,
      body as Parameters<LocalMaintenanceStore['updateVehicle']>[1],
    );
    notifyChange(c);
    return c.json(updated);
  });

  app.delete('/api/vehicles/:id', async (c) => {
    const id = c.req.param('id');
    const result = await store.deleteVehicle(id);
    notifyChange(c);
    return c.json(result);
  });

  // --- Maintenance Items ---
  app.post('/api/items', async (c) => {
    const body = await readJsonBody(c);
    const item = await store.addItem({
      vehicleId: requireNonEmptyString(body.vehicleId, '車両ID'),
      name: requireNonEmptyString(body.name, '項目名'),
      category: requireNonEmptyString(body.category, 'カテゴリ') as Parameters<
        LocalMaintenanceStore['addItem']
      >[0]['category'],
      oemSpec: typeof body.oemSpec === 'string' ? body.oemSpec : '',
      installedPart: typeof body.installedPart === 'string' ? body.installedPart : '',
      plannedPart: typeof body.plannedPart === 'string' ? body.plannedPart : undefined,
      intervalMonths: typeof body.intervalMonths === 'number' ? body.intervalMonths : null,
      intervalKm: typeof body.intervalKm === 'number' ? body.intervalKm : null,
      kmTrackingMode: body.kmTrackingMode === 'active_usage' ? 'active_usage' : 'vehicle_odo',
      manualNextDueDate: typeof body.manualNextDueDate === 'string' ? body.manualNextDueDate : null,
      manualNextDueKm: typeof body.manualNextDueKm === 'number' ? body.manualNextDueKm : null,
      useFirstRegistrationAsBaseline:
        typeof body.useFirstRegistrationAsBaseline === 'boolean'
          ? body.useFirstRegistrationAsBaseline
          : true,
      archived: Boolean(body.archived),
      notes: typeof body.notes === 'string' ? body.notes : undefined,
      sortOrder: typeof body.sortOrder === 'number' ? body.sortOrder : undefined,
    });
    notifyChange(c);
    return c.json(item, 201);
  });

  app.patch('/api/items/:id', async (c) => {
    const id = c.req.param('id');
    const body = await readJsonBody(c);
    const updated = await store.updateItem(
      id,
      body as Parameters<LocalMaintenanceStore['updateItem']>[1],
    );
    notifyChange(c);
    return c.json(updated);
  });

  app.delete('/api/items/:id', async (c) => {
    const id = c.req.param('id');
    const result = await store.deleteItem(id);
    notifyChange(c);
    return c.json(result);
  });

  // --- Maintenance Records ---
  app.post('/api/records', async (c) => {
    const body = await readJsonBody(c);
    const performer = body.performer === 'shop' ? 'shop' : 'self';
    const record = await store.addRecord({
      vehicleId: typeof body.vehicleId === 'string' ? body.vehicleId : '',
      itemId: requireNonEmptyString(body.itemId, '整備項目ID'),
      performedAt: requireNonEmptyString(body.performedAt, '実施日'),
      performer,
      shopName: typeof body.shopName === 'string' ? body.shopName : undefined,
      actionType: requireNonEmptyString(body.actionType, '作業内容'),
      partUsed: typeof body.partUsed === 'string' ? body.partUsed : undefined,
      odometerKm: typeof body.odometerKm === 'number' ? body.odometerKm : null,
      partsCostYen: typeof body.partsCostYen === 'number' ? body.partsCostYen : null,
      laborCostYen: typeof body.laborCostYen === 'number' ? body.laborCostYen : null,
      costYen: typeof body.costYen === 'number' ? body.costYen : null,
      notes: typeof body.notes === 'string' ? body.notes : undefined,
      updateInstalledPart: Boolean(body.updateInstalledPart),
      updateVehicleOdometer: Boolean(body.updateVehicleOdometer),
    });
    notifyChange(c);
    return c.json(record, 201);
  });

  app.patch('/api/records/:id', async (c) => {
    const id = c.req.param('id');
    const body = await readJsonBody(c);
    const updated = await store.updateRecord(
      id,
      body as Parameters<LocalMaintenanceStore['updateRecord']>[1],
    );
    notifyChange(c);
    return c.json(updated);
  });

  app.delete('/api/records/:id', async (c) => {
    const id = c.req.param('id');
    const result = await store.deleteRecord(id);
    notifyChange(c);
    return c.json(result);
  });

  // --- Installed Equipments ---
  app.post('/api/equipments', async (c) => {
    const body = await readJsonBody(c);
    const eq = await store.addEquipment({
      ...(body as Parameters<LocalMaintenanceStore['addEquipment']>[0]),
      vehicleId: requireNonEmptyString(body.vehicleId, '車両ID'),
      category: requireNonEmptyString(body.category, '電装品カテゴリ') as Parameters<
        LocalMaintenanceStore['addEquipment']
      >[0]['category'],
      name: requireNonEmptyString(body.name, '電装品名'),
    });
    notifyChange(c);
    return c.json(eq, 201);
  });

  app.patch('/api/equipments/:id', async (c) => {
    const id = c.req.param('id');
    const body = await readJsonBody(c);
    const updated = await store.updateEquipment(
      id,
      body as Parameters<LocalMaintenanceStore['updateEquipment']>[1],
    );
    notifyChange(c);
    return c.json(updated);
  });

  app.delete('/api/equipments/:id', async (c) => {
    const id = c.req.param('id');
    const result = await store.deleteEquipment(id);
    notifyChange(c);
    return c.json(result);
  });

  // --- System Versions ---
  app.post('/api/system-versions', async (c) => {
    const body = await readJsonBody(c);
    const entry = await store.addSystemVersion({
      ...(body as Parameters<LocalMaintenanceStore['addSystemVersion']>[0]),
      vehicleId: requireNonEmptyString(body.vehicleId, '車両ID'),
      category: requireNonEmptyString(body.category, 'バージョン種別') as Parameters<
        LocalMaintenanceStore['addSystemVersion']
      >[0]['category'],
      name: requireNonEmptyString(body.name, '項目名'),
      currentVersion: typeof body.currentVersion === 'string' ? body.currentVersion : '',
    });
    notifyChange(c);
    return c.json(entry, 201);
  });

  app.patch('/api/system-versions/:id', async (c) => {
    const id = c.req.param('id');
    const body = await readJsonBody(c);
    const updated = await store.updateSystemVersion(
      id,
      body as Parameters<LocalMaintenanceStore['updateSystemVersion']>[1],
    );
    notifyChange(c);
    return c.json(updated);
  });

  app.delete('/api/system-versions/:id', async (c) => {
    const id = c.req.param('id');
    const result = await store.deleteSystemVersion(id);
    notifyChange(c);
    return c.json(result);
  });

  // --- Vehicle Customizations ---
  app.post('/api/customizations', async (c) => {
    const body = await readJsonBody(c);
    const scope =
      body.scope === 'dealer' || body.scope === 'both' || body.scope === 'cid' ? body.scope : 'cid';
    const entry = await store.addCustomization({
      vehicleId: requireNonEmptyString(body.vehicleId, '車両ID'),
      category: typeof body.category === 'string' ? body.category : 'カスタマイズ一覧',
      name: requireNonEmptyString(body.name, '項目名'),
      description: typeof body.description === 'string' ? body.description : undefined,
      availableOptions: typeof body.availableOptions === 'string' ? body.availableOptions : '',
      defaultValue: typeof body.defaultValue === 'string' ? body.defaultValue : '',
      currentValue: typeof body.currentValue === 'string' ? body.currentValue : '',
      scope,
      notes: typeof body.notes === 'string' ? body.notes : undefined,
    });
    notifyChange(c);
    return c.json(entry, 201);
  });

  app.patch('/api/customizations/:id', async (c) => {
    const id = c.req.param('id');
    const body = await readJsonBody(c);
    const updated = await store.updateCustomization(
      id,
      body as Parameters<LocalMaintenanceStore['updateCustomization']>[1],
    );
    notifyChange(c);
    return c.json(updated);
  });

  app.delete('/api/customizations/:id', async (c) => {
    const id = c.req.param('id');
    const result = await store.deleteCustomization(id);
    notifyChange(c);
    return c.json(result);
  });

  // --- Settings & Data Import/Export ---
  app.put('/api/settings', async (c) => {
    const body = await readJsonBody(c);
    const settings = await store.updateSettings(
      body as Parameters<LocalMaintenanceStore['updateSettings']>[0],
    );
    notifyChange(c);
    return c.json(settings);
  });

  app.post('/api/import-csv', async (c) => {
    const body = await readJsonBody(c);
    const vehicleId = requireNonEmptyString(body.vehicleId, '車両ID');
    const result = await store.importCsv({
      vehicleId,
      csvText: typeof body.csvText === 'string' ? body.csvText : undefined,
      bytesBase64: typeof body.bytesBase64 === 'string' ? body.bytesBase64 : undefined,
    });
    notifyChange(c);
    return c.json(result);
  });

  app.get('/api/export', async (c) => {
    const data = await store.read();
    return c.json(data, 200, {
      'Content-Disposition': 'attachment; filename="maintenance-backup.json"',
    });
  });

  app.post('/api/import', async (c) => {
    const body = await readJsonBody(c);
    const restored = await store.replaceStore(body);
    notifyChange(c);
    return c.json(restored);
  });

  if (serveClient) {
    app.use('/*', serveStatic({ root: staticRoot }));
    app.get('*', serveStatic({ path: `${staticRoot}/index.html` }));
  }

  return { app, store, sse };
}
