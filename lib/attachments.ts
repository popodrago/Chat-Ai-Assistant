export type AttachmentKind = 'image' | 'document' | 'text';

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: AttachmentKind;
  /** Base64 payload (without data URL prefix) for image/document; UTF-8 text for text files */
  data: string;
  /** Optional local object/data URL for thumbnail preview on images */
  previewUrl?: string;
}

export interface ApiAttachmentPayload {
  name: string;
  mimeType: string;
  kind: AttachmentKind;
  data: string;
}

export const MAX_ATTACHMENTS = 4;
export const MAX_BINARY_BYTES = 3 * 1024 * 1024; // 3 MB raw (~4 MB base64, safely under Vercel's 4.5 MB limit)
export const MAX_TEXT_BYTES = 200 * 1024; // 200 KB for text/code files

export const IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'xml',
  'html',
  'htm',
  'css',
  'scss',
  'js',
  'mjs',
  'cjs',
  'jsx',
  'ts',
  'tsx',
  'py',
  'java',
  'c',
  'h',
  'cpp',
  'hpp',
  'cs',
  'go',
  'rs',
  'rb',
  'php',
  'sql',
  'sh',
  'bash',
  'zsh',
  'yaml',
  'yml',
  'toml',
  'ini',
  'env',
  'log',
]);

export const FILE_ACCEPT_ATTRIBUTE =
  '.pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.md,.csv,.tsv,.json,.xml,.html,.css,.js,.jsx,.ts,.tsx,.py,.java,.c,.cpp,.cs,.go,.rs,.rb,.php,.sql,.sh,.yaml,.yml,.toml,.log,application/pdf,image/png,image/jpeg,image/webp,image/gif,text/plain,text/csv,text/markdown,application/json';

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getExtension(filename: string): string {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsText(file, 'utf-8');
  });
}

export async function processSelectedFile(file: File): Promise<ChatAttachment> {
  const ext = getExtension(file.name);
  const mime = (file.type || '').toLowerCase();
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (IMAGE_MIME_TYPES.has(mime) || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) {
    if (file.size > MAX_BINARY_BYTES) {
      throw new Error(`"${file.name}" exceeds the 3 MB image limit.`);
    }
    const resolvedMime = IMAGE_MIME_TYPES.has(mime)
      ? mime
      : ext === 'jpg'
        ? 'image/jpeg'
        : `image/${ext}`;
    const base64 = await readFileAsBase64(file);
    return {
      id,
      name: file.name,
      mimeType: resolvedMime,
      size: file.size,
      kind: 'image',
      data: base64,
      previewUrl: `data:${resolvedMime};base64,${base64}`,
    };
  }

  if (mime === 'application/pdf' || ext === 'pdf') {
    if (file.size > MAX_BINARY_BYTES) {
      throw new Error(`"${file.name}" exceeds the 3 MB PDF limit.`);
    }
    const base64 = await readFileAsBase64(file);
    return {
      id,
      name: file.name,
      mimeType: 'application/pdf',
      size: file.size,
      kind: 'document',
      data: base64,
    };
  }

  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/xml' ||
    TEXT_EXTENSIONS.has(ext)
  ) {
    if (file.size > MAX_TEXT_BYTES) {
      throw new Error(`"${file.name}" exceeds the 200 KB text/code file limit.`);
    }
    const text = await readFileAsText(file);
    return {
      id,
      name: file.name,
      mimeType: mime || 'text/plain',
      size: file.size,
      kind: 'text',
      data: text,
    };
  }

  throw new Error(
    `"${file.name}" isn't supported. Upload a PDF, image (PNG/JPG/WebP/GIF), or text/code file.`
  );
}

export function serializeAttachmentsForApi(
  attachments: ChatAttachment[]
): ApiAttachmentPayload[] {
  return attachments.map(({ name, mimeType, kind, data }) => ({
    name,
    mimeType,
    kind,
    data,
  }));
}

/**
 * Formats attached file names into a compact prefix stored inside the existing
 * Firestore message `content` field so no schema/rules change is required.
 */
export function formatMessageWithAttachmentNames(
  text: string,
  attachments: Pick<ChatAttachment, 'name'>[]
): string {
  const trimmed = text.trim();
  if (attachments.length === 0) return trimmed;
  const names = attachments.map((a) => a.name.replace(/[\[\]\n]/g, '')).join(', ');
  const prefix = `[Attached: ${names}]`;
  return trimmed ? `${prefix}\n${trimmed}` : prefix;
}

export function parseAttachmentPrefix(content: string): {
  fileNames: string[];
  body: string;
} {
  const match = content.match(/^\[Attached:\s*([^\]]+)\](?:\n([\s\S]*))?$/);
  if (!match) {
    return { fileNames: [], body: content };
  }
  const fileNames = match[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return { fileNames, body: match[2] ?? '' };
}
