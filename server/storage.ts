/**
 * Audio storage: Vercel Blob (private) when BLOB_READ_WRITE_TOKEN or BLOB_STORE_ID
 * (OIDC auth, injected by newer Vercel store connections) is set,
 * otherwise the local `data/` folder (development only — Vercel's disk is ephemeral).
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { del, get, put } from '@vercel/blob';
import { config } from './config.js';

export class StorageError extends Error {}

const useBlob = () => Boolean(config.blobToken || config.blobStoreId);
/** Pass the token only when present; otherwise @vercel/blob resolves OIDC + BLOB_STORE_ID itself. */
const blobToken = () => config.blobToken || undefined;

function assertWritable() {
  if (!useBlob() && config.isVercel) {
    throw new StorageError(
      'Audio storage is not configured: neither BLOB_READ_WRITE_TOKEN nor BLOB_STORE_ID is set in this deployment. Connect a Blob store in Vercel → Storage, then redeploy.',
    );
  }
}

const localPath = (key: string) => path.resolve(config.dataDir, key);

export async function saveFile(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
  assertWritable();
  if (useBlob()) {
    await put(key, Buffer.from(bytes), {
      access: config.blobAccess,
      contentType,
      addRandomSuffix: false,
      allowOverwrite: true,
      token: blobToken(),
    });
    return;
  }
  const file = localPath(key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes);
}

/** Returns the file bytes, or null when it does not exist. */
export async function readFileBytes(key: string): Promise<Uint8Array | null> {
  if (useBlob()) {
    const result = await get(key, { access: config.blobAccess, token: blobToken() });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    return new Uint8Array(await new Response(result.stream).arrayBuffer());
  }
  try {
    return new Uint8Array(await readFile(localPath(key)));
  } catch {
    return null;
  }
}

export async function deleteFile(key: string): Promise<void> {
  if (useBlob()) {
    await del(key, { token: blobToken() });
    return;
  }
  await rm(localPath(key), { force: true });
}

export const audioKey = (filename: string) => `audio_outputs/${filename}`;
export const previewKey = (model: string, voiceId: string) =>
  `previews/${model}_${voiceId.replace(/[^A-Za-z0-9_-]/g, '')}.wav`;
