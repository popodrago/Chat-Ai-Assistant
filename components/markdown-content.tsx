'use client';

import React, { useState, isValidElement, memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { Check, Copy } from 'lucide-react';

// Hoisted outside component so the unified processor isn't rebuilt on every streamed render
const REMARK_PLUGINS = [remarkGfm];
const REHYPE_PLUGINS = [
  [rehypeHighlight, { detect: false, ignoreMissing: true }] as [
    typeof rehypeHighlight,
    { detect: boolean; ignoreMissing: boolean },
  ],
];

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
      <pre className="m-0 overflow-x-auto px-4 py-3.5 font-mono text-[13.5px] leading-[1.65] text-[#e6e3dc] whitespace-pre [tab-size:2] [&_code]:block [&_code]:whitespace-pre [&_code]:bg-transparent [&_code]:p-0 [&_code]:m-0 [&_code]:border-0 [&_code]:rounded-none [&_code]:text-inherit [&_code]:text-[13.5px]">
        {children}
      </pre>
    </div>
  );
}

const MARKDOWN_COMPONENTS = {
  h1: ({ children }: { children?: React.ReactNode }) => (
    <h1 className="font-serif text-2xl font-medium text-[#f5f3ee] mt-6 mb-3 first:mt-0 tracking-tight">
      {children}
    </h1>
  ),
  h2: ({ children }: { children?: React.ReactNode }) => (
    <h2 className="font-serif text-xl font-medium text-[#f5f3ee] mt-5 mb-2.5 first:mt-0 tracking-tight">
      {children}
    </h2>
  ),
  h3: ({ children }: { children?: React.ReactNode }) => (
    <h3 className="text-[16px] font-semibold text-[#f3f0ea] mt-4 mb-2 first:mt-0">
      {children}
    </h3>
  ),
  h4: ({ children }: { children?: React.ReactNode }) => (
    <h4 className="text-[15px] font-semibold text-[#eceae4] mt-3 mb-1.5 first:mt-0">
      {children}
    </h4>
  ),
  p: ({ children }: { children?: React.ReactNode }) => (
    <p className="mb-3.5 last:mb-0">{children}</p>
  ),
  strong: ({ children }: { children?: React.ReactNode }) => (
    <strong className="font-semibold text-[#f7f5f0]">{children}</strong>
  ),
  em: ({ children }: { children?: React.ReactNode }) => (
    <em className="italic text-[#e5e2da]">{children}</em>
  ),
  ul: ({ children }: { children?: React.ReactNode }) => (
    <ul className="list-disc pl-5 mb-3.5 space-y-1.5 marker:text-[#c96d46]">
      {children}
    </ul>
  ),
  ol: ({ children }: { children?: React.ReactNode }) => (
    <ol className="list-decimal pl-5 mb-3.5 space-y-1.5 marker:text-[#b5b0a5] marker:tabular-nums">
      {children}
    </ol>
  ),
  li: ({ children }: { children?: React.ReactNode }) => (
    <li className="pl-0.5 leading-[1.68]">{children}</li>
  ),
  blockquote: ({ children }: { children?: React.ReactNode }) => (
    <blockquote className="my-3.5 px-4 py-2.5 rounded-lg bg-[#1d1c1a] border border-white/[0.08] text-[#cbc7bd] italic">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-5 border-white/[0.08]" />,
  a: ({ href, children }: { href?: string; children?: React.ReactNode }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[#df8a62] underline decoration-[#df8a62]/50 underline-offset-2 hover:text-[#ebb091] hover:decoration-[#ebb091] transition-colors"
    >
      {children}
    </a>
  ),
  table: ({ children }: { children?: React.ReactNode }) => (
    <div className="my-4 overflow-x-auto rounded-lg border border-white/[0.08]">
      <table className="w-full text-sm text-left border-collapse">{children}</table>
    </div>
  ),
  thead: ({ children }: { children?: React.ReactNode }) => (
    <thead className="bg-[#21201d] text-[#f2f0eb] border-b border-white/[0.08]">
      {children}
    </thead>
  ),
  th: ({ children }: { children?: React.ReactNode }) => (
    <th className="px-3.5 py-2.5 font-medium text-xs tracking-wide">{children}</th>
  ),
  td: ({ children }: { children?: React.ReactNode }) => (
    <td className="px-3.5 py-2.5 border-t border-white/[0.06] text-[#dedad1] tabular-nums">
      {children}
    </td>
  ),
  pre: ({ children }: { children?: React.ReactNode }) => {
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
  code: ({
    className,
    children,
    ...props
  }: React.HTMLAttributes<HTMLElement>) => {
    const isBlock =
      typeof className === 'string' &&
      (className.includes('language-') || className.includes('hljs'));
    if (isBlock) {
      return (
        <code className={`${className} block whitespace-pre bg-transparent p-0`} {...props}>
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
};

function MarkdownContent({
  content,
  isStreaming = false,
}: {
  content: string;
  isStreaming?: boolean;
}) {
  return (
    <div className="minda-markdown text-[15px] leading-[1.72] text-[#eceae4] max-w-[68ch] break-words">
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        rehypePlugins={REHYPE_PLUGINS}
        components={MARKDOWN_COMPONENTS}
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

export default memo(MarkdownContent);
