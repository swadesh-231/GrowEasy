"use client";

import * as React from "react";
import { useDropzone, type FileRejection } from "react-dropzone";
import { UploadCloud, FileWarning } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { MAX_FILE_SIZE_BYTES, MAX_FILE_SIZE_MB } from "@/lib/constants";

interface UploadDropzoneProps {
  onSelect: (file: File) => void;
  disabled?: boolean;
}

export function UploadDropzone({ onSelect, disabled }: UploadDropzoneProps) {
  const onDrop = React.useCallback(
    (accepted: File[], rejections: FileRejection[]) => {
      if (rejections.length > 0) {
        const code = rejections[0]!.errors[0]?.code;
        const message =
          code === "file-too-large"
            ? `File exceeds the ${MAX_FILE_SIZE_MB}MB limit.`
            : code === "too-many-files"
              ? "Please upload one file at a time."
              : "Only .csv files are supported.";
        toast.error("Upload failed", { description: message });
        return;
      }
      if (accepted[0]) onSelect(accepted[0]);
    },
    [onSelect],
  );

  const { getRootProps, getInputProps, isDragActive, isDragReject } = useDropzone({
    onDrop,
    accept: { "text/csv": [".csv"], "application/vnd.ms-excel": [".csv"] },
    maxSize: MAX_FILE_SIZE_BYTES,
    multiple: false,
    disabled,
  });

  return (
    <div
      {...getRootProps()}
      className={cn(
        "group relative flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-16 text-center transition-colors",
        isDragActive && !isDragReject && "border-primary bg-primary/5",
        isDragReject && "border-destructive bg-destructive/5",
        !isDragActive && "border-border hover:border-primary/60 hover:bg-muted/40",
        disabled && "pointer-events-none opacity-60",
      )}
    >
      <input {...getInputProps()} aria-label="CSV file upload" />
      <span
        className={cn(
          "mb-4 flex size-14 items-center justify-center rounded-2xl transition-colors",
          isDragReject
            ? "bg-destructive/10 text-destructive"
            : "bg-primary/10 text-primary group-hover:bg-primary/15",
        )}
      >
        {isDragReject ? (
          <FileWarning className="size-7" />
        ) : (
          <UploadCloud className="size-7" />
        )}
      </span>
      <p className="text-base font-medium">
        {isDragActive
          ? isDragReject
            ? "That file type isn't supported"
            : "Drop your CSV to preview it"
          : "Drag & drop your CSV here"}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        or <span className="font-medium text-primary">browse files</span> — no
        column setup required
      </p>
      <p className="mt-4 text-xs text-muted-foreground">
        Supported: .csv · max {MAX_FILE_SIZE_MB}MB
      </p>
    </div>
  );
}
