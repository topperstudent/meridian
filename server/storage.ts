import fs from 'node:fs';
import path from 'node:path';

export interface LockResult {
  acquired: boolean;
  conflictKey?: string;
}

export interface DurableStorageAdapter {
  readonly mode: 'upstash-redis' | 'atomic-file' | 'memory';
  readonly isShared: boolean;
  getJson<T>(key: string): Promise<T | null>;
  setJson<T>(key: string, value: T): Promise<void>;
  getJsonSync?<T>(key: string): T | null;
  setJsonSync?<T>(key: string, value: T): void;
  acquireLocks(keys: string[], ownerId: string, ttlMs: number): Promise<LockResult>;
  releaseLocks(keys: string[], ownerId: string): Promise<void>;
}

function sanitizeFileKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 100);
}

export function atomicWriteFileSync(targetPath: string, content: string): void {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, targetPath);
}

export class MemoryStorageAdapter implements DurableStorageAdapter {
  public readonly mode = 'memory' as const;
  public readonly isShared: boolean;
  private readonly data = new Map<string, string>();
  private readonly locks = new Map<string, { ownerId: string; expiresAt: number }>();

  constructor(options: { isShared?: boolean } = {}) {
    this.isShared = Boolean(options.isShared);
  }

  public getJsonSync<T>(key: string): T | null {
    const raw = this.data.get(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  public setJsonSync<T>(key: string, value: T): void {
    this.data.set(key, JSON.stringify(value));
  }

  public async getJson<T>(key: string): Promise<T | null> {
    return this.getJsonSync<T>(key);
  }

  public async setJson<T>(key: string, value: T): Promise<void> {
    this.setJsonSync(key, value);
  }

  public async acquireLocks(keys: string[], ownerId: string, ttlMs: number): Promise<LockResult> {
    const now = Date.now();
    for (const [k, v] of this.locks.entries()) {
      if (now > v.expiresAt) {
        this.locks.delete(k);
      }
    }
    for (const key of keys) {
      const existing = this.locks.get(key);
      if (existing && existing.ownerId !== ownerId && now <= existing.expiresAt) {
        return { acquired: false, conflictKey: key };
      }
    }
    const expiresAt = now + ttlMs;
    for (const key of keys) {
      this.locks.set(key, { ownerId, expiresAt });
    }
    return { acquired: true };
  }

  public async releaseLocks(keys: string[], ownerId: string): Promise<void> {
    for (const key of keys) {
      const existing = this.locks.get(key);
      if (existing && existing.ownerId === ownerId) {
        this.locks.delete(key);
      }
    }
  }
}

export class AtomicFileStorageAdapter implements DurableStorageAdapter {
  public readonly mode = 'atomic-file' as const;
  public readonly isShared = false;
  private readonly baseDir: string;
  private readonly locks = new Map<string, { ownerId: string; expiresAt: number }>();

  constructor(baseDir: string) {
    this.baseDir = baseDir;
  }

  private resolveKeyPath(key: string): string {
    if (key.endsWith('.json') && path.isAbsolute(key)) {
      return key;
    }
    return path.join(this.baseDir, `${sanitizeFileKey(key)}.json`);
  }

  public getJsonSync<T>(key: string): T | null {
    try {
      const filePath = this.resolveKeyPath(key);
      if (!fs.existsSync(filePath)) return null;
      return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
    } catch {
      return null;
    }
  }

  public setJsonSync<T>(key: string, value: T): void {
    try {
      const filePath = this.resolveKeyPath(key);
      atomicWriteFileSync(filePath, JSON.stringify(value));
    } catch {
      // Ignore write failures on ephemeral/read-only runtimes
    }
  }

  public async getJson<T>(key: string): Promise<T | null> {
    return this.getJsonSync<T>(key);
  }

  public async setJson<T>(key: string, value: T): Promise<void> {
    this.setJsonSync(key, value);
  }

  public async acquireLocks(keys: string[], ownerId: string, ttlMs: number): Promise<LockResult> {
    const now = Date.now();
    for (const [k, v] of this.locks.entries()) {
      if (now > v.expiresAt) this.locks.delete(k);
    }
    for (const key of keys) {
      const existing = this.locks.get(key);
      if (existing && existing.ownerId !== ownerId && now <= existing.expiresAt) {
        return { acquired: false, conflictKey: key };
      }
    }
    const expiresAt = now + ttlMs;
    for (const key of keys) {
      this.locks.set(key, { ownerId, expiresAt });
    }
    return { acquired: true };
  }

  public async releaseLocks(keys: string[], ownerId: string): Promise<void> {
    for (const key of keys) {
      const existing = this.locks.get(key);
      if (existing && existing.ownerId === ownerId) {
        this.locks.delete(key);
      }
    }
  }
}

export type RestFetcher = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

export interface UpstashRedisConfig {
  url: string;
  token: string;
  prefix?: string;
  fetchFn?: RestFetcher;
}

const LUA_ACQUIRE_LOCKS = `
for i, k in ipairs(KEYS) do
  local cur = redis.call("GET", k)
  if cur and cur ~= ARGV[1] then
    return k
  end
end
for i, k in ipairs(KEYS) do
  redis.call("SET", k, ARGV[1], "PX", tonumber(ARGV[2]))
end
return "OK"
`.trim();

const LUA_RELEASE_LOCKS = `
local released = 0
for i, k in ipairs(KEYS) do
  local cur = redis.call("GET", k)
  if cur == ARGV[1] then
    redis.call("DEL", k)
    released = released + 1
  end
end
return released
`.trim();

export class UpstashRedisStorageAdapter implements DurableStorageAdapter {
  public readonly mode = 'upstash-redis' as const;
  public readonly isShared = true;
  private readonly url: string;
  private readonly token: string;
  private readonly prefix: string;
  private readonly fetchFn: RestFetcher;

  constructor(config: UpstashRedisConfig) {
    this.url = config.url.replace(/\/+$/, '');
    this.token = config.token;
    this.prefix = (config.prefix || 'meridian').replace(/:+$/, '');
    this.fetchFn =
      config.fetchFn ??
      (async (url, init) => {
        const res = await fetch(url, {
          ...init,
          signal: AbortSignal.timeout(5000),
        });
        return {
          ok: res.ok,
          status: res.status,
          json: async () => res.json(),
        };
      });
  }

  private namespaced(key: string): string {
    return `${this.prefix}:${key}`;
  }

  private async execCommand<T = unknown>(commandParts: Array<string | number>): Promise<T> {
    const res = await this.fetchFn(this.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commandParts),
    });
    if (!res.ok) {
      throw new Error(`Redis REST error: HTTP ${res.status}`);
    }
    const body = (await res.json()) as { result?: T; error?: string };
    if (body.error) {
      throw new Error(`Redis command error: ${body.error}`);
    }
    return body.result as T;
  }

  public async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.execCommand<string | null>(['GET', this.namespaced(key)]);
    if (typeof raw !== 'string' || raw.length === 0) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  public async setJson<T>(key: string, value: T): Promise<void> {
    await this.execCommand(['SET', this.namespaced(key), JSON.stringify(value)]);
  }

  public async acquireLocks(keys: string[], ownerId: string, ttlMs: number): Promise<LockResult> {
    if (keys.length === 0) return { acquired: true };
    const fullKeys = keys.map((k) => this.namespaced(`lock:${k}`));
    const result = await this.execCommand<string>([
      'EVAL',
      LUA_ACQUIRE_LOCKS,
      fullKeys.length,
      ...fullKeys,
      ownerId,
      Math.max(1000, Math.round(ttlMs)),
    ]);
    if (result === 'OK') {
      return { acquired: true };
    }
    const stripped =
      typeof result === 'string' && result.startsWith(`${this.prefix}:lock:`)
        ? result.slice(`${this.prefix}:lock:`.length)
        : result;
    return { acquired: false, conflictKey: stripped };
  }

  public async releaseLocks(keys: string[], ownerId: string): Promise<void> {
    if (keys.length === 0) return;
    const fullKeys = keys.map((k) => this.namespaced(`lock:${k}`));
    await this.execCommand([
      'EVAL',
      LUA_RELEASE_LOCKS,
      fullKeys.length,
      ...fullKeys,
      ownerId,
    ]);
  }
}

export function createDurableStorageFromEnv(options: {
  dataDir?: string;
  redisUrl?: string;
  redisToken?: string;
  prefix?: string;
  fetchFn?: RestFetcher;
}): DurableStorageAdapter {
  const url = (options.redisUrl ?? process.env.UPSTASH_REDIS_REST_URL ?? '').trim();
  const token = (options.redisToken ?? process.env.UPSTASH_REDIS_REST_TOKEN ?? '').trim();
  if (url && token) {
    return new UpstashRedisStorageAdapter({
      url,
      token,
      prefix: options.prefix ?? process.env.REDIS_KEY_PREFIX ?? 'meridian',
      fetchFn: options.fetchFn,
    });
  }
  if (options.dataDir && options.dataDir.trim().length > 0) {
    return new AtomicFileStorageAdapter(options.dataDir);
  }
  return new MemoryStorageAdapter();
}
