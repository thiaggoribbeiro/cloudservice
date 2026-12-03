import { useState, type DragEvent, type HTMLAttributes, type ReactNode } from "react";
import { UploadIcon } from "../../components/ui/icons";
import { entriesFromDrop, type UploadEntry } from "./fileApi";

const isFileDrag = (e: DragEvent) => e.dataTransfer.types.includes("Files");

// dragleave also fires when crossing into a child element - ignore those.
const leftForReal = (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null);

// The area of the open folder: dropping anywhere uploads into it, unless the
// drop lands on a DropDiv (a folder/repository) inside it, which takes over.
export function UploadDropzone({
  onUpload,
  children,
}: {
  onUpload: (entries: UploadEntry[]) => void;
  children: ReactNode;
}) {
  const [isDragging, setIsDragging] = useState(false);

  async function handleDrop(e: DragEvent) {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    const entries = await entriesFromDrop(e.dataTransfer);
    if (entries.length > 0) onUpload(entries);
  }

  return (
    <div
      onDragOver={(e) => {
        if (!isFileDrag(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setIsDragging(true);
      }}
      onDragLeave={(e) => leftForReal(e) && setIsDragging(false)}
      // Capture phase: a folder that swallows the drop still clears this overlay.
      onDropCapture={() => setIsDragging(false)}
      onDrop={handleDrop}
      className="relative flex min-h-0 flex-1 flex-col"
    >
      <div className="flex-1 overflow-y-auto">{children}</div>
      {isDragging && (
        <div className="animate-fade pointer-events-none absolute inset-2 z-20 flex items-end justify-center rounded-2xl border-2 border-dashed border-light-primary bg-light-primary/5 p-4">
          <div className="flex items-center gap-3 rounded-xl bg-light-surface-container-lowest px-5 py-3 shadow-xl">
            <UploadIcon className="animate-pop h-6 w-6 shrink-0 text-light-primary" />
            <p className="font-body text-body-sm text-light-on-surface">
              <strong>Solte para enviar para esta pasta</strong>, ou sobre uma pasta para enviar dentro dela
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

// A div that also accepts dropped files/folders (folder tiles, folder rows,
// repository cards). Without onDropEntries it's just a plain div.
export function DropDiv({
  onDropEntries,
  className = "",
  ...rest
}: HTMLAttributes<HTMLDivElement> & { onDropEntries?: (entries: UploadEntry[]) => void }) {
  const [isOver, setIsOver] = useState(false);
  if (!onDropEntries) return <div className={className} {...rest} />;

  return (
    <div
      {...rest}
      className={`${className} ${isOver ? "!border-light-primary !bg-light-primary/10 ring-2 ring-light-primary" : ""}`}
      onDragOver={(e) => {
        if (!isFileDrag(e)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "copy";
        setIsOver(true);
      }}
      onDragLeave={(e) => leftForReal(e) && setIsOver(false)}
      onDrop={async (e) => {
        if (!isFileDrag(e)) return;
        e.preventDefault();
        e.stopPropagation();
        setIsOver(false);
        const entries = await entriesFromDrop(e.dataTransfer);
        if (entries.length > 0) onDropEntries(entries);
      }}
    />
  );
}
