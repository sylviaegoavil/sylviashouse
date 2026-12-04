"use client";

import React, { useCallback, useRef, useState } from "react";
import { Upload, FileText, X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface FileUploaderProps {
  accept: string; // e.g. ".txt" or ".xlsx"
  onFileSelect: (file: File) => void;
  label?: string;
  selectedFile?: File | null;
  onClear?: () => void;
  /** Secondary line under the label (defaults to the accepted format). */
  hint?: string;
}

export function FileUploader({
  accept,
  onFileSelect,
  label,
  selectedFile,
  onClear,
  hint,
}: FileUploaderProps) {
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(true);
    },
    []
  );

  const handleDragLeave = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
    },
    []
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);

      const files = e.dataTransfer.files;
      if (files.length > 0) {
        const file = files[0];
        const ext = "." + file.name.split(".").pop()?.toLowerCase();
        if (accept.split(",").some((a) => a.trim() === ext)) {
          onFileSelect(file);
        }
      }
    },
    [accept, onFileSelect]
  );

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (files && files.length > 0) {
        onFileSelect(files[0]);
      }
    },
    [onFileSelect]
  );

  const tile = (
    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#FCE9DF] text-[#C24E33]">
      {selectedFile ? <FileText className="h-6 w-6" /> : <Upload className="h-6 w-6" />}
    </span>
  );

  if (selectedFile) {
    return (
      <div className="flex items-center gap-4 rounded-2xl border-[1.5px] border-dashed border-[#D9583C] bg-[#FDF1EA] p-[22px]">
        {tile}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="truncate text-[15px] font-semibold text-[#34201A]">{selectedFile.name}</p>
          <p className="text-[13px] text-[#6E5A50]">
            {(selectedFile.size / 1024).toFixed(1)} KB
          </p>
        </div>
        {onClear && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onClear}
            aria-label="Quitar archivo"
            className="text-[#B4472F] hover:bg-[#FCE9DF] hover:text-[#A9412A]"
          >
            <X className="h-4 w-4" />
            Quitar
          </Button>
        )}
      </div>
    );
  }

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onClick={() => inputRef.current?.click()}
      className={`flex cursor-pointer items-center gap-4 rounded-2xl border-[1.5px] border-dashed p-[22px] text-left transition-colors ${
        isDragging
          ? "border-[#D9583C] bg-[#FDF1EA]"
          : "border-[#DCCABE] bg-white hover:border-[#D9583C] hover:bg-[#FFF8F3]"
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        onChange={handleInputChange}
        className="hidden"
      />
      {tile}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-[15px] font-semibold text-[#34201A]">
          {label || "Arrastra un archivo aqui o haz clic para seleccionar"}
        </p>
        <p className="text-[13px] text-[#6E5A50]">
          {hint || `Formato aceptado: ${accept}`}
        </p>
      </div>
    </div>
  );
}
