'use client';

import { stripMarkdown } from '@/lib/strip-markdown';
import { MindaLogo } from '@/components/minda-logo';

interface Message {
  id: string;
  content: string;
  role: 'user' | 'assistant';
  created_at: string;
}

export default function MessageBubble({
  message,
  isStreaming = false,
}: {
  message: Message;
  isStreaming?: boolean;
}) {
  const isUser = message.role === 'user';
  const displayContent = isUser ? message.content : stripMarkdown(message.content);
  const formattedTime = new Date(message.created_at).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (isUser) {
    return (
      <div className="flex flex-col items-end gap-1.5">
        <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl bg-[#2b2a27] border border-white/[0.06] px-4 py-3 text-[#f2f0eb]">
          <p className="text-[15px] leading-[1.6] break-words whitespace-pre-wrap">
            {displayContent}
          </p>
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
        <p className="text-[15px] leading-[1.72] text-[#eceae4] break-words whitespace-pre-wrap max-w-[68ch]">
          {displayContent}
          {isStreaming && (
            <span
              aria-hidden="true"
              className="inline-block w-[6px] h-[16px] ml-0.5 align-middle bg-[#c96d46] animate-pulse rounded-[1px]"
            />
          )}
        </p>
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
}
