'use client';

import React, { useRef, useState, useEffect } from 'react';
import { ArrowUp, FileText, Paperclip, X } from 'lucide-react';
import {
  ChatAttachment,
  FILE_ACCEPT_ATTRIBUTE,
  MAX_ATTACHMENTS,
  formatFileSize,
  processSelectedFile,
} from '@/lib/attachments';

const MESSAGE_MAX_LENGTH = 5000;

interface ChatComposerProps {
  value: string;
  onChange: (value: string) => void;
  attachments: ChatAttachment[];
  onAttachmentsChange: React.Dispatch<React.SetStateAction<ChatAttachment[]>>;
  onSubmit: () => void;
  disabled?: boolean;
  loading?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
}

export default function ChatComposer({
  value,
  onChange,
  attachments,
  onAttachmentsChange,
  onSubmit,
  disabled = false,
  loading = false,
  autoFocus = false,
  placeholder = 'How can I help you today?',
}: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 192)}px`;
  }, [value]);

  const addFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setUploadError(null);
    const remainingSlots = MAX_ATTACHMENTS - attachments.length;
    if (remainingSlots <= 0) {
      setUploadError(`You can attach up to ${MAX_ATTACHMENTS} files per message.`);
      return;
    }

    const toProcess = files.slice(0, remainingSlots);
    const errors: string[] = [];
    const processed: ChatAttachment[] = [];

    for (const file of toProcess) {
      try {
        processed.push(await processSelectedFile(file));
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Could not attach "${file.name}".`);
      }
    }

    if (files.length > remainingSlots) {
      errors.push(`Only ${MAX_ATTACHMENTS} files can be attached per message.`);
    }

    if (processed.length > 0) {
      onAttachmentsChange((prev) => [...prev, ...processed]);
    }
    if (errors.length > 0) {
      setUploadError(errors[0]);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      addFiles(e.target.files);
    }
    // Reset input so picking the same file again triggers onChange
    e.target.value = '';
  };

  const handleRemoveAttachment = (id: string) => {
    setUploadError(null);
    onAttachmentsChange((prev) => prev.filter((item) => item.id !== id));
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const pastedFiles: File[] = [];
    for (const item of items) {
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) pastedFiles.push(file);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      addFiles(pastedFiles);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!disabled) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (!disabled && e.dataTransfer?.files?.length) {
      addFiles(e.dataTransfer.files);
    }
  };

  const canSend = !disabled && !loading && (Boolean(value.trim()) || attachments.length > 0);

  return (
    <div className="w-full space-y-1.5">
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`w-full rounded-2xl bg-[#262522] border transition-colors shadow-[0_12px_36px_rgba(0,0,0,0.34)] ${
          isDragging
            ? 'border-[#c96d46] bg-[#2c2a26]'
            : 'border-white/[0.1] focus-within:border-[#c96d46]/55'
        }`}
      >
        {/* Attached files preview row */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 px-3.5 pt-3.5 pb-1">
            {attachments.map((file) => (
              <div
                key={file.id}
                className="flex items-center gap-2 pl-2 pr-1.5 py-1.5 rounded-xl bg-[#1b1a18] border border-white/[0.08] max-w-[240px]"
              >
                {file.kind === 'image' && file.previewUrl ? (
                  <img
                    src={file.previewUrl}
                    alt={file.name}
                    className="w-7 h-7 rounded-md object-cover shrink-0"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-md bg-[#2a2926] flex items-center justify-center shrink-0">
                    <FileText className="w-3.5 h-3.5 text-[#c96d46]" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-[#eceae4] truncate leading-tight">
                    {file.name}
                  </p>
                  <p className="text-[10px] text-[#8a867c] tabular-nums leading-tight mt-0.5">
                    {formatFileSize(file.size)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveAttachment(file.id)}
                  aria-label={`Remove ${file.name}`}
                  className="p-1 rounded-md text-[#8a867c] hover:text-[#eceae4] hover:bg-white/[0.06] shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onPaste={handlePaste}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (canSend) onSubmit();
            }
          }}
          placeholder={
            isDragging ? 'Drop files to analyze with Minda...' : placeholder
          }
          maxLength={MESSAGE_MAX_LENGTH}
          disabled={disabled}
          autoFocus={autoFocus}
          className="w-full resize-none bg-transparent px-4 pt-4 pb-2 text-[15px] leading-relaxed text-[#eceae4] placeholder:text-[#8c887e] focus:outline-none disabled:opacity-50 max-h-48 overflow-y-auto"
        />

        <div className="flex items-center justify-between px-3 pb-3 pt-1">
          <div className="flex items-center gap-2 min-w-0">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={FILE_ACCEPT_ATTRIBUTE}
              onChange={handleFileInputChange}
              className="hidden"
              tabIndex={-1}
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled || attachments.length >= MAX_ATTACHMENTS}
              aria-label="Upload document or image"
              title="Attach PDF, image, or text/code file"
              className="h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-xs text-[#b5b0a5] hover:text-[#eceae4] hover:bg-white/[0.06] transition-colors disabled:opacity-40 whitespace-nowrap"
            >
              <Paperclip className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Attach</span>
            </button>
            <span className="hidden md:inline text-xs text-[#736f66] truncate">
              PDF, images, text &amp; code
            </span>
          </div>

          <button
            type="button"
            onClick={onSubmit}
            disabled={!canSend}
            aria-label="Send message"
            className="w-8 h-8 rounded-lg bg-[#c96d46] hover:bg-[#b85f3b] text-[#fffaf6] flex items-center justify-center transition-colors disabled:bg-[#3a3834] disabled:text-[#7a766d] disabled:cursor-not-allowed shrink-0"
          >
            {loading ? (
              <span className="w-3.5 h-3.5 border-2 border-[#fffaf6]/40 border-t-[#fffaf6] rounded-full animate-spin" />
            ) : (
              <ArrowUp className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {uploadError && (
        <p className="text-xs text-[#e37d6d] px-1 leading-relaxed">{uploadError}</p>
      )}
    </div>
  );
}
