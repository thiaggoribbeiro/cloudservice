import JSZip from "jszip";
import { Upload, type DetailedError } from "tus-js-client";
import { supabase } from "../../lib/supabaseClient";
import { getAccessToken } from "../../lib/avestaId";
import { STORAGE_BUCKET } from "../../lib/constants";
import { listFolders, createFolder, getFolderPath } from "../folders/folderApi";
import { logEvent } from "../eventLog/eventLogApi";
import type { FileRow, Folder } from "../../types/domain";

export async function listFiles(folderId: string | null): Promise<FileRow[]> {
  let query = supabase.from("files").select("*").is("deleted_at", null).order("name");
  query = folderId === null ? query.is("folder_id", null) : query.eq("folder_id", folderId);

  const { data, error } = await query;
  if (error) throw error;
  return data;
}

async function currentAccessToken(): Promise<string | null> {
  if (import.meta.env.VITE_AVESTAID_ENABLED === "true") return getAccessToken();
  return (await supabase.auth.getSession()).data.session?.access_token ?? null;
}

// Resumable (TUS) upload straight to Supabase Storage: reports byte progress,
// survives flaky connections, and isn't capped at 5 GB like a single POST.
export class UploadCancelledError extends Error {
  constructor() {
    super("Envio cancelado.");
  }
}

function uploadToStorage(
  file: File,
  storagePath: string,
  onProgress?: (loaded: number) => void,
  signal?: AbortSignal,
) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new UploadCancelledError());
    const upload = new Upload(file, {
      endpoint: `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/upload/resumable`,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY, "x-upsert": "false" },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      chunkSize: 6 * 1024 * 1024, // Supabase requires exactly 6 MB chunks
      metadata: {
        bucketName: STORAGE_BUCKET,
        objectName: storagePath,
        contentType: file.type || "application/octet-stream",
        cacheControl: "3600",
      },
      // Re-read the token on every chunk so long uploads outlive token refreshes.
      onBeforeRequest: async (req) => {
        req.setHeader("authorization", `Bearer ${await currentAccessToken()}`);
      },
      onProgress: (loaded) => onProgress?.(loaded),
      onSuccess: () => resolve(),
      onError: (err) => {
        const status = (err as DetailedError).originalResponse?.getStatus();
        if (status === 413 || /maximum allowed size|too large/i.test(err.message)) {
          reject(new Error(`"${file.name}" é maior que o tamanho máximo permitido por arquivo.`));
        } else {
          reject(new Error(`Falha ao enviar "${file.name}".`));
        }
      },
    });
    // abort(true) also tells Storage to discard the partial upload.
    signal?.addEventListener("abort", () => {
      upload.abort(true).catch(() => {});
      reject(new UploadCancelledError());
    });
    upload.start();
  });
}

export async function uploadFile(
  file: File,
  folderId: string | null,
  ownerId: string,
  onProgress?: (loaded: number) => void,
  signal?: AbortSignal,
): Promise<FileRow> {
  const fileId = crypto.randomUUID();
  const sanitizedName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const storagePath = `${ownerId}/${fileId}/${sanitizedName}`;

  await uploadToStorage(file, storagePath, onProgress, signal);

  const { data, error } = await supabase
    .from("files")
    .insert({
      id: fileId,
      owner_id: ownerId,
      folder_id: folderId,
      name: file.name,
      storage_path: storagePath,
      mime_type: file.type || null,
      size_bytes: file.size,
    })
    .select()
    .single();

  if (error) {
    await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
    throw error;
  }

  // Snapshot the folder breadcrumb at upload time (not re-derived later) so
  // the audit trail keeps saying where a file landed even if that folder
  // gets renamed or moved afterward - only navigating back to it needs the
  // current, live path.
  const folderPath = folderId ? await getFolderPath(folderId) : [];
  const folderPathLabel = folderPath.length ? folderPath.map((f) => f.name).join(" / ") : "Meus arquivos";
  logEvent("upload_arquivo", "arquivo", data.name, data.id, {
    folder_id: folderId,
    folder_path: folderPathLabel,
  });
  return data;
}

// A file plus its path relative to the upload target ("a.jpg" for a loose
// file, "Pasta/Sub/a.jpg" for one that came inside a picked/dropped folder).
export type UploadEntry = { file: File; path: string };

// Uploads loose files and whole folders alike, recreating any subfolder
// structure under targetParentId before placing each file where it belongs.
// Folders are looked up before creation so re-uploading into an existing
// structure merges rather than duplicating folders. onProgress receives the
// bytes sent so far across the whole batch.
export async function uploadEntries(
  entries: UploadEntry[],
  targetParentId: string | null,
  ownerId: string,
  onProgress?: (loadedBytes: number, current: UploadEntry, index: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  const folderCache = new Map<string, string | null>();
  folderCache.set("", targetParentId);

  async function ensureFolder(relDirPath: string): Promise<string | null> {
    if (folderCache.has(relDirPath)) return folderCache.get(relDirPath) ?? null;

    const parts = relDirPath.split("/");
    const name = parts[parts.length - 1];
    const parentPath = parts.slice(0, -1).join("/");
    const parentId = await ensureFolder(parentPath);

    const existing = await listFolders(parentId);
    const match = existing.find((f) => f.name === name);
    const folder = match ?? (await createFolder(name, parentId, ownerId));

    folderCache.set(relDirPath, folder.id);
    return folder.id;
  }

  let doneBytes = 0;
  for (const [index, entry] of entries.entries()) {
    const lastSlash = entry.path.lastIndexOf("/");
    const dir = lastSlash === -1 ? "" : entry.path.slice(0, lastSlash);
    if (signal?.aborted) throw new UploadCancelledError();
    const folderId = await ensureFolder(dir);
    onProgress?.(doneBytes, entry, index);
    await uploadFile(entry.file, folderId, ownerId, (loaded) => onProgress?.(doneBytes + loaded, entry, index), signal);
    doneBytes += entry.file.size;
  }
}

// Turns a drop into upload entries, walking into dropped folders (plain
// dataTransfer.files only yields an empty placeholder for a folder).
export async function entriesFromDrop(dataTransfer: DataTransfer): Promise<UploadEntry[]> {
  // webkitGetAsEntry must be read synchronously, before the first await.
  const roots = Array.from(dataTransfer.items)
    .map((item) => item.webkitGetAsEntry?.())
    .filter((entry): entry is FileSystemEntry => !!entry);
  if (roots.length === 0) return Array.from(dataTransfer.files, (file) => ({ file, path: file.name }));

  const out: UploadEntry[] = [];
  async function walk(entry: FileSystemEntry, prefix: string): Promise<void> {
    if (entry.isFile) {
      const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
      out.push({ file, path: prefix + file.name });
      return;
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // readEntries returns children in batches (~100); keep reading until empty.
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
      if (batch.length === 0) break;
      for (const child of batch) await walk(child, `${prefix}${entry.name}/`);
    }
  }
  for (const root of roots) await walk(root, "");
  return out;
}

export async function downloadFile(file: FileRow): Promise<void> {
  const { data, error } = await supabase.storage.from(STORAGE_BUCKET).download(file.storage_path);
  if (error) throw error;

  touchLastAccessed(file.id);
  logEvent("download_arquivo", "arquivo", file.name, file.id);

  const url = URL.createObjectURL(data);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

// Walks a folder's subtree (via the same RLS-scoped listFolders/listFiles
// calls the rest of the app uses) collecting every file with its path
// relative to the folder being downloaded, so the zip mirrors the folder
// structure instead of dumping everything flat.
async function collectFilesRecursive(
  folderId: string,
  relPath: string,
): Promise<{ file: FileRow; relPath: string }[]> {
  const [subfolders, files] = await Promise.all([listFolders(folderId), listFiles(folderId)]);
  const own = files.map((file) => ({ file, relPath: `${relPath}${file.name}` }));
  const nested = await Promise.all(
    subfolders.map((sub) => collectFilesRecursive(sub.id, `${relPath}${sub.name}/`)),
  );
  return [...own, ...nested.flat()];
}

export async function downloadFolder(folder: Folder): Promise<void> {
  const entries = await collectFilesRecursive(folder.id, "");
  if (entries.length === 0) throw new Error("Pasta vazia - nada para baixar.");

  const zip = new JSZip();
  for (const { file, relPath } of entries) {
    const { data, error } = await supabase.storage.from(STORAGE_BUCKET).download(file.storage_path);
    if (error) throw error;
    zip.file(relPath, data);
  }

  const blob = await zip.generateAsync({ type: "blob" });
  logEvent("download_pasta", "pasta", folder.name, folder.id);

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${folder.name}.zip`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export async function getPreviewUrl(file: FileRow, ttlSeconds: number): Promise<string> {
  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUrl(file.storage_path, ttlSeconds);
  if (error) throw error;

  touchLastAccessed(file.id);

  return data.signedUrl;
}

// Fire-and-forget: powers "Pagina Inicial" (most recently accessed files).
// Never blocks or fails the caller's download/preview flow.
function touchLastAccessed(fileId: string): void {
  supabase
    .from("files")
    .update({ last_accessed_at: new Date().toISOString() })
    .eq("id", fileId)
    .then(() => {});
}

export async function renameFile(id: string, name: string): Promise<void> {
  const { error } = await supabase.from("files").update({ name }).eq("id", id);
  if (error) throw error;
  logEvent("renomear_arquivo", "arquivo", name, id);
}

export async function moveFile(id: string, newFolderId: string | null): Promise<void> {
  const { data: current } = await supabase.from("files").select("name").eq("id", id).single();

  // Mantém repository_id coerente com a pasta de destino -- sem isso, mover
  // um arquivo pra dentro de um repositório deixava repository_id
  // desatualizado (ex: null, vindo de "Meus arquivos"), quebrando o cálculo
  // de cota (get_repository_usage) e a visibilidade de admin/gestor pra
  // arquivos de repositório.
  let repositoryId: string | null = null;
  if (newFolderId) {
    const { data: targetFolder } = await supabase
      .from("folders")
      .select("repository_id")
      .eq("id", newFolderId)
      .single();
    repositoryId = targetFolder?.repository_id ?? null;
  }

  const { error } = await supabase
    .from("files")
    .update({ folder_id: newFolderId, repository_id: repositoryId })
    .eq("id", id);
  if (error) throw error;
  logEvent("mover_arquivo", "arquivo", current?.name, id);
}

// Thumbnail URLs for the icon/photo views. Deliberately does NOT touch
// last_accessed_at (unlike getPreviewUrl): a photo merely scrolling into
// view isn't the person opening it, and that write would also re-stamp the
// file's updated_at/updated_by through the set_updated_by trigger.
export const THUMBNAIL_TTL_SECONDS = 3600;

export async function getThumbnailUrl(file: FileRow, width?: number): Promise<string> {
  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUrl(
      file.storage_path,
      THUMBNAIL_TTL_SECONDS,
      width ? { transform: { width, height: width, resize: "cover", quality: 70 } } : undefined,
    );
  if (error) throw error;
  return data.signedUrl;
}
