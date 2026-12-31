export const VERSION_HISTORY_SCHEMA = 'smart-electric-studio/version-history' as const;
export const VERSION_HISTORY_VERSION = '1.0.0' as const;
export const VERSION_HISTORY_STORAGE_KEY = 'studio_version_history_v1';

export interface ProductVersionSnapshot {
  id: string;
  productModel: string; // e.g., SES-SW4
  hardwareVersion: string; // e.g., 1.0
  hardwareRevision: string; // e.g., A
  firmwareVersion: string; // e.g., 1.0.0
  protocolVersion: string; // e.g., 1.0.0
  boardId: string;
  componentSummary: Array<{ id: string; name: string; type: string; quantity: number }>;
  gpioMap: Record<string, string>; // key: "GPIO4", value: "relay (light_01)"
  changeNotes: string;
  parentVersionId: string | null;
  createdAt: string;
}

export interface VersionDiffSummary {
  firmwareChanged: boolean;
  hardwareChanged: boolean;
  boardChanged: boolean;
  addedComponents: string[];
  removedComponents: string[];
  modifiedComponents: string[];
  gpioChanges: Array<{ pin: string; before: string; after: string }>;
  hasChanges: boolean;
}

export function createVersionSnapshot(params: {
  productModel: string;
  hardwareVersion: string;
  hardwareRevision: string;
  firmwareVersion: string;
  protocolVersion?: string;
  boardId: string;
  componentSummary: Array<{ id: string; name: string; type: string; quantity: number }>;
  gpioMap: Record<string, string>;
  changeNotes: string;
  parentVersionId?: string | null;
}): ProductVersionSnapshot {
  const id = `ver-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    productModel: params.productModel.trim() || 'SES-CUSTOM',
    hardwareVersion: params.hardwareVersion.trim() || '1.0',
    hardwareRevision: params.hardwareRevision.trim() || 'A',
    firmwareVersion: params.firmwareVersion.trim() || '1.0.0',
    protocolVersion: params.protocolVersion?.trim() || '1.0.0',
    boardId: params.boardId,
    componentSummary: structuredClone(params.componentSummary),
    gpioMap: structuredClone(params.gpioMap),
    changeNotes: params.changeNotes.trim() || 'Initial snapshot',
    parentVersionId: params.parentVersionId ?? null,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Duplicates an existing immutable snapshot as a new draft version so upgrading
 * never mutates or corrupts prior released configurations.
 */
export function duplicateSnapshotAsNewVersion(
  source: ProductVersionSnapshot,
  updates: {
    hardwareVersion: string;
    hardwareRevision: string;
    firmwareVersion: string;
    changeNotes: string;
  },
): ProductVersionSnapshot {
  return createVersionSnapshot({
    productModel: source.productModel,
    hardwareVersion: updates.hardwareVersion,
    hardwareRevision: updates.hardwareRevision,
    firmwareVersion: updates.firmwareVersion,
    protocolVersion: source.protocolVersion,
    boardId: source.boardId,
    componentSummary: source.componentSummary,
    gpioMap: source.gpioMap,
    changeNotes: updates.changeNotes,
    parentVersionId: source.id,
  });
}

export function diffVersionSnapshots(
  older: ProductVersionSnapshot,
  newer: ProductVersionSnapshot,
): VersionDiffSummary {
  const oldCompMap = new Map(older.componentSummary.map((c) => [c.id, c]));
  const newCompMap = new Map(newer.componentSummary.map((c) => [c.id, c]));

  const addedComponents: string[] = [];
  const removedComponents: string[] = [];
  const modifiedComponents: string[] = [];

  for (const [id, nc] of newCompMap.entries()) {
    const oc = oldCompMap.get(id);
    if (!oc) {
      addedComponents.push(`${nc.name} (${nc.type} ×${nc.quantity})`);
    } else if (oc.name !== nc.name || oc.quantity !== nc.quantity || oc.type !== nc.type) {
      modifiedComponents.push(`${oc.name} ×${oc.quantity} → ${nc.name} ×${nc.quantity}`);
    }
  }
  for (const [id, oc] of oldCompMap.entries()) {
    if (!newCompMap.has(id)) {
      removedComponents.push(`${oc.name} (${oc.type} ×${oc.quantity})`);
    }
  }

  const allPins = Array.from(new Set([...Object.keys(older.gpioMap), ...Object.keys(newer.gpioMap)])).sort();
  const gpioChanges: Array<{ pin: string; before: string; after: string }> = [];
  for (const pin of allPins) {
    const before = older.gpioMap[pin] ?? '(unassigned)';
    const after = newer.gpioMap[pin] ?? '(unassigned)';
    if (before !== after) {
      gpioChanges.push({ pin, before, after });
    }
  }

  const firmwareChanged = older.firmwareVersion !== newer.firmwareVersion;
  const hardwareChanged = older.hardwareVersion !== newer.hardwareVersion || older.hardwareRevision !== newer.hardwareRevision;
  const boardChanged = older.boardId !== newer.boardId;

  return {
    firmwareChanged,
    hardwareChanged,
    boardChanged,
    addedComponents,
    removedComponents,
    modifiedComponents,
    gpioChanges,
    hasChanges:
      firmwareChanged ||
      hardwareChanged ||
      boardChanged ||
      addedComponents.length > 0 ||
      removedComponents.length > 0 ||
      modifiedComponents.length > 0 ||
      gpioChanges.length > 0,
  };
}

export function seedInitialVersionHistory(): ProductVersionSnapshot[] {
  const v1 = createVersionSnapshot({
    productModel: 'SES-SW4',
    hardwareVersion: '1.0',
    hardwareRevision: 'A',
    firmwareVersion: '1.0.0',
    protocolVersion: '1.0.0',
    boardId: 'esp32-s3-n16r8-board',
    componentSummary: [
      { id: 'cmp-sw4-light', name: 'Room Lights', type: 'light', quantity: 4 },
      { id: 'cmp-sw4-led', name: 'Status LED', type: 'led', quantity: 1 },
    ],
    gpioMap: {
      GPIO4: 'relay (light_01)',
      GPIO5: 'relay (light_02)',
      GPIO6: 'relay (light_03)',
      GPIO7: 'relay (light_04)',
    },
    changeNotes: 'Baseline ESP32-S3 draft configuration (software validated only, bench test pending).',
  });
  return [v1];
}
