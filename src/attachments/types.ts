/** Where a device keeps attachment bytes (per device; never part of the database or backups). */
export interface BlobStore {
  has(id: string): Promise<boolean>;
  get(id: string): Promise<Uint8Array | null>;
  put(id: string, bytes: Uint8Array): Promise<void>;
  delete(id: string): Promise<void>;
  /** Ids of all stored files. */
  list(): Promise<string[]>;
  /** Stores a file the user just picked (copied, not read into memory where the platform allows). Resolves with its size in bytes. */
  putPicked(id: string, picked: PickedFile): Promise<number>;
}

/** A file chosen in a picker (or taken with the camera), before it's stored. */
export interface PickedFile {
  /** Native: a file:// or content:// URI. Web: an object URL (see `blob`). */
  uri: string;
  name: string;
  mime: string;
  size: number;
  /** Web only: the picked file itself. */
  blob?: Blob;
}
