import { useEffect, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "../../components/ui/Toast";
import { UploadIcon } from "../../components/ui/icons";
import { uploadEntries, UploadCancelledError, type UploadEntry } from "./fileApi";

type Progress = {
  totalBytes: number;
  loadedBytes: number;
  fileCount: number;
  currentFile: number;
  currentName: string;
  startedAt: number;
};

// Module-level store: one panel for every upload in the app, whichever
// button or drop started it. Batches run one after another.
let state: Progress | null = null;
let doneBytes = 0;
let doneFiles = 0;
let queue: Promise<unknown> = Promise.resolve();
let pending = 0;
// One controller for everything sending or queued; "Cancelar" stops it all.
let controller = new AbortController();
const listeners = new Set<() => void>();

function set(next: Progress | null) {
  state = next;
  listeners.forEach((l) => l());
}

function enqueue(entries: UploadEntry[], folderId: string | null, ownerId: string): Promise<void> {
  const batchBytes = entries.reduce((sum, e) => sum + e.file.size, 0);
  pending++;
  set({
    totalBytes: (state?.totalBytes ?? 0) + batchBytes,
    loadedBytes: state?.loadedBytes ?? 0,
    fileCount: (state?.fileCount ?? 0) + entries.length,
    currentFile: state?.currentFile ?? 1,
    currentName: state?.currentName ?? entries[0]?.file.name ?? "",
    startedAt: state?.startedAt ?? Date.now(),
  });

  const run = async () => {
    try {
      await uploadEntries(entries, folderId, ownerId, (loaded, entry, index) => {
        if (state) {
          set({ ...state, loadedBytes: doneBytes + loaded, currentFile: doneFiles + index + 1, currentName: entry.file.name });
        }
      }, controller.signal);
    } finally {
      doneBytes += batchBytes;
      doneFiles += entries.length;
      if (--pending === 0) {
        doneBytes = 0;
        doneFiles = 0;
        controller = new AbortController();
        set(null);
      }
    }
  };
  const result = queue.then(run);
  queue = result.catch(() => {});
  return result;
}

export function useUploader(ownerId: string) {
  const queryClient = useQueryClient();
  const showToast = useToast();

  return async (entries: UploadEntry[], folderId: string | null) => {
    if (entries.length === 0) return;
    try {
      await enqueue(entries, folderId, ownerId);
      showToast("success", entries.length === 1 ? "Arquivo enviado." : `${entries.length} arquivos enviados.`);
    } catch (error) {
      if (error instanceof UploadCancelledError) {
        showToast("error", "Envio cancelado. Os arquivos já concluídos foram mantidos.");
      } else {
        showToast("error", error instanceof Error ? error.message : "Não foi possível enviar o arquivo.");
      }
    }
    for (const key of ["folderChildren", "files", "storageUsage", "repositoryUsage", "folderLastModified"]) {
      queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
}

function formatRemaining(seconds: number) {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} s restantes`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min restantes`;
  const h = Math.floor(seconds / 3600);
  return `${h} h ${Math.round((seconds % 3600) / 60)} min restantes`;
}

function formatBytes(bytes: number) {
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (bytes >= 1024 && i < units.length - 1) {
    bytes /= 1024;
    i++;
  }
  return `${bytes.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function UploadProgressPanel() {
  const progress = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );

  // Closing the tab mid-upload would drop the transfer - ask first.
  useEffect(() => {
    if (!progress) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [progress]);

  if (!progress) return null;

  const { totalBytes, loadedBytes, fileCount, currentFile, currentName, startedAt } = progress;
  const percent = totalBytes ? Math.min(100, Math.floor((loadedBytes / totalBytes) * 100)) : 0;
  const elapsed = (Date.now() - startedAt) / 1000;
  const speed = loadedBytes / Math.max(elapsed, 0.001);
  const remaining =
    elapsed > 1.5 && speed > 0 ? formatRemaining((totalBytes - loadedBytes) / speed) : "Calculando tempo…";

  return (
    <div
      role="status"
      aria-live="polite"
      className="animate-rise fixed inset-x-4 bottom-20 z-[90] rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest p-4 shadow-xl sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-96"
    >
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-light-primary/10">
          <UploadIcon className="h-5 w-5 animate-bounce text-light-primary" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-body text-body-sm font-semibold text-light-on-surface">
            Enviando {fileCount > 1 ? `${currentFile} de ${fileCount} arquivos` : "arquivo"}
          </p>
          <p className="truncate font-body text-body-sm text-light-on-surface-variant" title={currentName}>
            {currentName}
          </p>
        </div>
        <span className="font-headline text-headline-sm tabular-nums text-light-primary">{percent}%</span>
      </div>

      <div
        className="mt-3 h-2 overflow-hidden rounded-full bg-light-outline-variant/40"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="relative h-full overflow-hidden rounded-full bg-light-primary transition-[width] duration-300 ease-out"
          style={{ width: `${percent}%` }}
        >
          <div className="upload-shimmer absolute inset-0" />
        </div>
      </div>

      <div className="mt-2 flex justify-between font-body text-body-sm text-light-on-surface-variant tabular-nums">
        <span>
          {formatBytes(loadedBytes)} de {formatBytes(totalBytes)}
        </span>
        <span>{remaining}</span>
      </div>

      <div className="mt-3 flex justify-end">
        <button type="button" onClick={() => controller.abort()} className="btn-ghost">
          Cancelar
        </button>
      </div>
    </div>
  );
}
