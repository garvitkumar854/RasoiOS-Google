import fs from 'node:fs';
import path from 'node:path';
import { BACKUP_BUCKET, getSupabaseAdminClient, isServerless } from './supabase.js';

/**
 * Persistence layer.
 *
 * RasoiOS keeps ALL application data in one JSON document ("state"). Where that
 * document lives depends on the environment:
 *   - Supabase  : table `rasoios_app_state`, row id = 'primary'   (production)
 *   - Local file: data/rasoios-dev-store.json                      (your PC, no Supabase)
 *   - Memory    : tests only
 *
 * Writes use compare-and-swap on a `version` number so that two serverless
 * instances can never silently overwrite each other's changes.
 */

export const STATE_ROW_ID = 'primary';

export interface RemoteState<T> {
  state: T;
  version: number;
}

export type SaveResult = { ok: true; version: number } | { ok: false; conflict: true };

export interface StateBackend<T> {
  readonly name: string;
  /** Cheap check - returns the stored version, or null when nothing is stored yet. */
  readVersion(): Promise<number | null>;
  load(): Promise<RemoteState<T> | null>;
  /** Writes `state` only if the stored version still equals `expectedVersion` (0 = nothing stored yet). */
  save(state: T, expectedVersion: number): Promise<SaveResult>;
}

export interface BlobStore {
  readonly name: string;
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
}

// ---------------------------------------------------------------- Supabase

export class SupabaseStateBackend<T> implements StateBackend<T> {
  readonly name = 'supabase';

  private client() {
    const admin = getSupabaseAdminClient();
    if (!admin) throw new Error('Supabase is not configured');
    return admin;
  }

  async readVersion(): Promise<number | null> {
    const { data, error } = await this.client()
      .from('rasoios_app_state')
      .select('version')
      .eq('id', STATE_ROW_ID)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? Number(data.version) : null;
  }

  async load(): Promise<RemoteState<T> | null> {
    const { data, error } = await this.client()
      .from('rasoios_app_state')
      .select('state_json, version')
      .eq('id', STATE_ROW_ID)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    return { state: data.state_json as T, version: Number(data.version) };
  }

  async save(state: T, expectedVersion: number): Promise<SaveResult> {
    const { data, error } = await this.client().rpc('rasoios_save_state', {
      p_id: STATE_ROW_ID,
      p_expected_version: expectedVersion,
      p_state: state,
    });
    if (error) throw new Error(error.message);
    const newVersion = Number(data);
    if (newVersion < 0) return { ok: false, conflict: true };
    return { ok: true, version: newVersion };
  }
}

export class SupabaseBlobStore implements BlobStore {
  readonly name = 'supabase-storage';

  async put(key: string, data: Buffer): Promise<void> {
    const admin = getSupabaseAdminClient();
    if (!admin) throw new Error('Supabase is not configured');
    const { error } = await admin.storage.from(BACKUP_BUCKET).upload(key, data, {
      contentType: 'application/zip',
      upsert: true,
    });
    if (error) throw new Error(`Backup upload failed: ${error.message}`);
  }

  async get(key: string): Promise<Buffer | null> {
    const admin = getSupabaseAdminClient();
    if (!admin) throw new Error('Supabase is not configured');
    const { data, error } = await admin.storage.from(BACKUP_BUCKET).download(key);
    if (error || !data) return null;
    return Buffer.from(await data.arrayBuffer());
  }
}

// ------------------------------------------------------------- Local files

const DATA_DIR = isServerless() ? '/tmp/rasoios-data' : path.resolve(process.cwd(), 'data');

export class FileStateBackend<T> implements StateBackend<T> {
  readonly name = 'local-file';
  private file = path.join(DATA_DIR, 'rasoios-dev-store.json');
  private cache: RemoteState<T> | null = null;

  constructor() {
    try {
      if (fs.existsSync(this.file)) {
        const parsed = JSON.parse(fs.readFileSync(this.file, 'utf-8')) as { state?: T; version?: number } & Record<string, unknown>;
        // Older builds stored the bare state object (no wrapper).
        this.cache = parsed.state && parsed.version !== undefined
          ? { state: parsed.state, version: Number(parsed.version) }
          : { state: parsed as unknown as T, version: 1 };
      }
    } catch {
      this.cache = null; // corrupted file -> start fresh
    }
  }

  async readVersion(): Promise<number | null> {
    return this.cache ? this.cache.version : null;
  }

  async load(): Promise<RemoteState<T> | null> {
    return this.cache ? { state: structuredClone(this.cache.state), version: this.cache.version } : null;
  }

  async save(state: T, expectedVersion: number): Promise<SaveResult> {
    const current = this.cache ? this.cache.version : 0;
    if (current !== expectedVersion) return { ok: false, conflict: true };
    const version = current + 1;
    this.cache = { state: structuredClone(state), version };
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.cache), 'utf-8');
    } catch {
      // read-only filesystem: keep working from memory
    }
    return { ok: true, version };
  }
}

export class FileBlobStore implements BlobStore {
  readonly name = 'local-file';
  private dir = path.join(DATA_DIR, 'backups');

  async put(key: string, data: Buffer): Promise<void> {
    const target = path.join(this.dir, key);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  }

  async get(key: string): Promise<Buffer | null> {
    const target = path.join(this.dir, key);
    return fs.existsSync(target) ? fs.readFileSync(target) : null;
  }
}

// ------------------------------------------------------------------ Memory

export class MemoryStateBackend<T> implements StateBackend<T> {
  readonly name = 'memory';
  private current: RemoteState<T> | null = null;

  async readVersion() {
    return this.current ? this.current.version : null;
  }
  async load() {
    return this.current ? { state: structuredClone(this.current.state), version: this.current.version } : null;
  }
  async save(state: T, expectedVersion: number): Promise<SaveResult> {
    const current = this.current ? this.current.version : 0;
    if (current !== expectedVersion) return { ok: false, conflict: true };
    this.current = { state: structuredClone(state), version: current + 1 };
    return { ok: true, version: current + 1 };
  }
}

export class MemoryBlobStore implements BlobStore {
  readonly name = 'memory';
  private blobs = new Map<string, Buffer>();
  async put(key: string, data: Buffer) {
    this.blobs.set(key, Buffer.from(data));
  }
  async get(key: string) {
    return this.blobs.get(key) ?? null;
  }
}
