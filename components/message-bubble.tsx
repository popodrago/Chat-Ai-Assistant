'use client';

import { memo } from 'react';
import { FileText } from 'lucide-react';
import { MindaLogo } from '@/components/minda-logo';
import MarkdownContent from '@/components/markdown-content';
import { parseAttachmentPrefix } from '@/lib/attachments';

interface Message {
  id: string;
  content: string;
  role: 'user' | 'assistant';
  created_at: string;
}

const MessageBubble = memo(function MessageBubble({
  message,
  isStreaming = false,
}: {
  message: Message;
  isStreaming?: boolean;
}) {
  const isUser = message.role === 'user';
  const formattedTime = new Date(message.created_at).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (isUser) {
    const { fileNames, body } = parseAttachmentPrefix(message.content);
    return (
      <div className="flex flex-col items-end gap-1.5">
        <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl bg-[#2b2a27] border border-white/[0.06] px-4 py-3 text-[#f2f0eb] space-y-2">
          {fileNames.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#c9c4b8]">
              {fileNames.map((name, idx) => (
                <span key={`${name}-${idx}`} className="inline-flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[#c96d46] shrink-0" />
                  <span className="truncate max-w-[200px]">{name}</span>
                  {idx < fileNames.length - 1 && (
                    <span aria-hidden="true" className="text-[#7c786f]">
                      ·
                    </span>
                  )}
                </span>
              ))}
            </div>
          )}
          {body && (
            <p className="text-[15px] leading-[1.6] break-words whitespace-pre-wrap">
              {body}
            </p>
          )}
        </div>
        <span className="text-[11px] text-[#7c786f] tabular-nums px-1">
          {formattedTime}
        </span>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-3.5 justify-start">
      <div className="mt-1 shrink-0">
        <MindaLogo size={20} />
      </div>
      <div className="flex-1 min-w-0">
        <MarkdownContent content={message.content} isStreaming={isStreaming} />
        <p
          className={`text-[11px] text-[#7c786f] tabular-nums mt-2 h-4 transition-opacity duration-200 ${
            isStreaming ? 'opacity-0 pointer-events-none select-none' : 'opacity-100'
          }`}
          aria-hidden={isStreaming}
        >
          Minda · {formattedTime}
        </p>
      </div>
    </div>
  );
});

export default MessageBubble;
