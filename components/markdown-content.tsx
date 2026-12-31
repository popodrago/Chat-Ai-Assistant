'use client';

import React, { useState, isValidElement } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { Check, Copy } from 'lucide-react';

function extractText(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractText).join('');
  }
  if (isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return '';
}

function CodeBlock({
  language,
  children,
}: {
  language: string;
  children: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const rawCode = extractText(children).replace(/\n$/, '');
    try {
      await navigator.clipboard.writeText(rawCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  return (
    <div className="my-4 rounded-xl overflow-hidden bg-[#1a1917] border border-white/[0.08]">
      <div className="flex items-center justify-between px-3.5 py-2 bg-[#21201d] border-b border-white/[0.06]">
        <span className="text-[11px] font-medium tracking-wide text-[#a8a399] font-mono">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code"
          className="flex items-center gap-1.5 text-[11px] text-[#a8a399] hover:text-[#eceae4] transition-colors whitespace-nowrap"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#7ec495]" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div className="overflow-x-auto px-4 py-3.5 text-[13.5px] leading-[1.6] font-mono">
        {children}
      </div>
    </div>
  );
}

export default function MarkdownContent({
  content,
  isStreaming = false,
}: {
  content: string;
  isStreaming?: boolean;
}) {
  return (
    <div className="minda-markdown text-[15px] leading-[1.72] text-[#eceae4] max-w-[68ch] break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: true, ignoreMissing: true }]]}
        components={{
          h1: ({ children }) => (
            <h1 className="font-serif text-2xl font-medium text-[#f5f3ee] mt-6 mb-3 first:mt-0 tracking-tight">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="font-serif text-xl font-medium text-[#f5f3ee] mt-5 mb-2.5 first:mt-0 tracking-tight">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-[16px] font-semibold text-[#f3f0ea] mt-4 mb-2 first:mt-0">
              {children}
            </h3>
          ),
          h4: ({ children }) => (
            <h4 className="text-[15px] font-semibold text-[#eceae4] mt-3 mb-1.5 first:mt-0">
              {children}
            </h4>
          ),
          p: ({ children }) => <p className="mb-3.5 last:mb-0">{children}</p>,
          strong: ({ children }) => (
            <strong className="font-semibold text-[#f7f5f0]">{children}</strong>
          ),
          em: ({ children }) => <em className="italic text-[#e5e2da]">{children}</em>,
          ul: ({ children }) => (
            <ul className="list-disc pl-5 mb-3.5 space-y-1.5 marker:text-[#c96d46]">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal pl-5 mb-3.5 space-y-1.5 marker:text-[#b5b0a5] marker:tabular-nums">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="pl-0.5 leading-[1.68]">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="my-3.5 px-4 py-2.5 rounded-lg bg-[#1d1c1a] border border-white/[0.08] text-[#cbc7bd] italic">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-5 border-white/[0.08]" />,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#df8a62] underline decoration-[#df8a62]/50 underline-offset-2 hover:text-[#ebb091] hover:decoration-[#ebb091] transition-colors"
            >
              {children}
            </a>
          ),
          table: ({ children }) => (
            <div className="my-4 overflow-x-auto rounded-lg border border-white/[0.08]">
              <table className="w-full text-sm text-left border-collapse">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-[#21201d] text-[#f2f0eb] border-b border-white/[0.08]">
              {children}
            </thead>
          ),
          th: ({ children }) => (
            <th className="px-3.5 py-2.5 font-medium text-xs tracking-wide">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-3.5 py-2.5 border-t border-white/[0.06] text-[#dedad1] tabular-nums">
              {children}
            </td>
          ),
          pre: ({ children }) => {
            let language = '';
            if (isValidElement<{ className?: string }>(children)) {
              const cls = children.props.className || '';
              const match = cls.match(/language-([\w+-]+)/);
              if (match) {
                language = match[1];
              }
            }
            return <CodeBlock language={language}>{children}</CodeBlock>;
          },
          code: ({ className, children, ...props }) => {
            const isBlock =
              typeof className === 'string' &&
              (className.includes('language-') || className.includes('hljs'));
            if (isBlock) {
              return (
                <code className={`${className} block bg-transparent p-0`} {...props}>
                  {children}
                </code>
              );
            }
            return (
              <code
                className="px-1.5 py-0.5 mx-0.5 rounded bg-[#2a2926] text-[#ebb091] font-mono text-[13px] border border-white/[0.06]"
                {...props}
              >
                {children}
              </code>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
      {isStreaming && (
        <span
          aria-hidden="true"
          className="inline-block w-[6px] h-[16px] ml-0.5 align-middle bg-[#c96d46] animate-pulse rounded-[1px]"
        />
      )}
    </div>
  );
}
