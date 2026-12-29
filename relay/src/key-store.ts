import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export interface AccessKeyRecord {
  id: string;
  key: string;
  label: string;
  enabled: boolean;
  maxRooms: number;
  maxConnections: number;
  trafficLimitBytes: number; // 0 = unlimited
  bytesIn: number;
  bytesOut: number;
  messagesCount: number;
  createdAt: number;
  lastUsedAt: number | null;
}

export interface AccessKeyView extends AccessKeyRecord {
  activeRooms: number;
  activeConnections: number;
  totalBytes: number;
}

interface PersistedState {
  version: number;
  keys: AccessKeyRecord[];
}

export class KeyStore {
  private readonly filePath: string;
  private recordsById = new Map<string, AccessKeyRecord>();
  private recordsByKey = new Map<string, AccessKeyRecord>();
  private dirty = false;
  private saveTimer: NodeJS.Timeout;

  constructor(options: { filePath: string; seedKeys?: string[] }) {
    this.filePath = options.filePath;
    this.load();

    // Seed any keys from RELAY_ACCESS_KEYS env if not already present
    for (const rawKey of options.seedKeys ?? []) {
      const trimmed = rawKey.trim();
      if (!trimmed || this.recordsByKey.has(trimmed)) continue;
      const rec: AccessKeyRecord = {
        id: crypto.randomUUID(),
        key: trimmed,
        label: trimmed.startsWith("owner_") ? "Owner (env)" : "Seeded Key (env)",
        enabled: true,
        maxRooms: 5,
        maxConnections: 10,
        trafficLimitBytes: 0,
        bytesIn: 0,
        bytesOut: 0,
        messagesCount: 0,
        createdAt: Date.now(),
        lastUsedAt: null,
      };
      this.recordsById.set(rec.id, rec);
      this.recordsByKey.set(rec.key, rec);
      this.dirty = true;
    }

    if (this.dirty) {
      this.flushSync();
    }

    // Periodically flush traffic stats to disk every 10s if dirty
    this.saveTimer = setInterval(() => {
      if (this.dirty) {
        this.flushSync();
      }
    }, 10_000);
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as PersistedState;
      if (!Array.isArray(parsed.keys)) return;
      for (const rec of parsed.keys) {
        if (!rec.id || !rec.key) continue;
        this.recordsById.set(rec.id, rec);
        this.recordsByKey.set(rec.key, rec);
      }
    } catch (err) {
      console.error("[relay] Failed to load key store:", err instanceof Error ? err.message : String(err));
    }
  }

  flushSync(): void {
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const tmpPath = `${this.filePath}.tmp`;
      const payload: PersistedState = {
        version: 1,
        keys: Array.from(this.recordsById.values()),
      };
      fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), { mode: 0o600 });
      fs.renameSync(tmpPath, this.filePath);
      this.dirty = false;
    } catch (err) {
      console.error("[relay] Failed to persist key store:", err instanceof Error ? err.message : String(err));
    }
  }

  close(): void {
    clearInterval(this.saveTimer);
    if (this.dirty) {
      this.flushSync();
    }
  }

  size(): number {
    return this.recordsById.size;
  }

  findByKey(candidate: string): AccessKeyRecord | null {
    if (!candidate) return null;
    const candidateBuf = Buffer.from(candidate, "utf8");
    for (const [storedKey, rec] of this.recordsByKey.entries()) {
      const storedBuf = Buffer.from(storedKey, "utf8");
      if (storedBuf.length === candidateBuf.length && crypto.timingSafeEqual(storedBuf, candidateBuf)) {
        return rec;
      }
    }
    return null;
  }

  findById(id: string): AccessKeyRecord | null {
    return this.recordsById.get(id) ?? null;
  }

  listAll(): AccessKeyRecord[] {
    return Array.from(this.recordsById.values()).sort((a, b) => b.createdAt - a.createdAt);
  }

  create(input: {
    label?: string;
    maxRooms?: number;
    maxConnections?: number;
    trafficLimitMB?: number;
    customKey?: string;
  }): AccessKeyRecord {
    const key =
      input.customKey && input.customKey.trim().length >= 8
        ? input.customKey.trim()
        : `rk_${crypto.randomBytes(14).toString("hex")}`;

    if (this.recordsByKey.has(key)) {
      throw new Error("Key already exists");
    }

    const rec: AccessKeyRecord = {
      id: crypto.randomUUID(),
      key,
      label: (input.label || "Unnamed").trim().slice(0, 64),
      enabled: true,
      maxRooms: clampInt(input.maxRooms ?? 2, 1, 100),
      maxConnections: clampInt(input.maxConnections ?? 6, 1, 200),
      trafficLimitBytes:
        input.trafficLimitMB && input.trafficLimitMB > 0
          ? Math.round(input.trafficLimitMB * 1024 * 1024)
          : 0,
      bytesIn: 0,
      bytesOut: 0,
      messagesCount: 0,
      createdAt: Date.now(),
      lastUsedAt: null,
    };

    this.recordsById.set(rec.id, rec);
    this.recordsByKey.set(rec.key, rec);
    this.flushSync();
    return rec;
  }

  update(
    id: string,
    patch: {
      label?: string;
      enabled?: boolean;
      maxRooms?: number;
      maxConnections?: number;
      trafficLimitMB?: number;
      resetTraffic?: boolean;
    }
  ): AccessKeyRecord | null {
    const rec = this.recordsById.get(id);
    if (!rec) return null;

    if (typeof patch.label === "string") {
      rec.label = patch.label.trim().slice(0, 64) || rec.label;
    }
    if (typeof patch.enabled === "boolean") {
      rec.enabled = patch.enabled;
    }
    if (typeof patch.maxRooms === "number") {
      rec.maxRooms = clampInt(patch.maxRooms, 1, 100);
    }
    if (typeof patch.maxConnections === "number") {
      rec.maxConnections = clampInt(patch.maxConnections, 1, 200);
    }
    if (typeof patch.trafficLimitMB === "number") {
      rec.trafficLimitBytes =
        patch.trafficLimitMB > 0 ? Math.round(patch.trafficLimitMB * 1024 * 1024) : 0;
    }
    if (patch.resetTraffic) {
      rec.bytesIn = 0;
      rec.bytesOut = 0;
      rec.messagesCount = 0;
    }

    this.flushSync();
    return rec;
  }

  remove(id: string): AccessKeyRecord | null {
    const rec = this.recordsById.get(id);
    if (!rec) return null;
    this.recordsById.delete(id);
    this.recordsByKey.delete(rec.key);
    this.flushSync();
    return rec;
  }

  recordTraffic(keyId: string, bytesIn: number, bytesOut: number): void {
    const rec = this.recordsById.get(keyId);
    if (!rec) return;
    rec.bytesIn += bytesIn;
    rec.bytesOut += bytesOut;
    rec.messagesCount += 1;
    rec.lastUsedAt = Date.now();
    this.dirty = true;
  }

  touch(keyId: string): void {
    const rec = this.recordsById.get(keyId);
    if (!rec) return;
    rec.lastUsedAt = Date.now();
    this.dirty = true;
  }

  isOverTrafficLimit(rec: AccessKeyRecord): boolean {
    if (rec.trafficLimitBytes <= 0) return false;
    return rec.bytesIn + rec.bytesOut >= rec.trafficLimitBytes;
  }
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.floor(value)));
}
