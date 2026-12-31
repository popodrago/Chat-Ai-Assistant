'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  db,
  collection,
  doc,
  query,
  orderBy,
  limit,
  onSnapshot,
  writeBatch,
  serverTimestamp,
  Timestamp,
  logFirestoreError,
  OperationType,
} from '@/firebase';
import { MindaLogo } from '@/components/minda-logo';
import MessageBubble from './message-bubble';
import ChatComposer from './chat-composer';
import {
  ChatAttachment,
  formatMessageWithAttachmentNames,
  serializeAttachmentsForApi,
} from '@/lib/attachments';
import { PanelLeftOpen } from 'lucide-react';

const MESSAGE_MAX_LENGTH = 5000;
const TITLE_MAX_LENGTH = 120;
const LAST_MESSAGE_MAX_LENGTH = 160;
const MESSAGES_LIMIT = 200;
const HISTORY_CONTEXT_COUNT = 20;

interface Message {
  id: string;
  content: string;
  role: 'user' | 'assistant';
  created_at: string;
}

export interface PendingPromptPayload {
  conversationId: string;
  text: string;
  attachments: ChatAttachment[];
}

export default function ChatInterface({
  userId,
  userFirstName,
  conversationId,
  initialPrompt,
  onInitialPromptConsumed,
  sidebarOpen,
  onOpenSidebar,
}: {
  userId: string;
  userFirstName: string;
  conversationId: string;
  initialPrompt?: PendingPromptPayload | null;
  onInitialPromptConsumed?: () => void;
  sidebarOpen: boolean;
  onOpenSidebar: () => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(!initialPrompt);
  const [conversationTitle, setConversationTitle] = useState('New Conversation');
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeReply, setActiveReply] = useState<{
    id: string;
    content: string;
    created_at: string;
    streaming: boolean;
  } | null>(null);
  const [conversationMissing, setConversationMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const revealTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sentInitialPromptRef = useRef(false);
  const lastRenderedCountRef = useRef(0);
  const lastRenderedTailLengthRef = useRef(0);

  // Cancel any active stream or reveal timer on unmount / conversation switch
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      if (revealTimerRef.current) {
        clearInterval(revealTimerRef.current);
        revealTimerRef.current = null;
      }
    };
  }, [conversationId]);

  // Listen to parent conversation metadata (title)
  useEffect(() => {
    if (!userId || !conversationId) return;

    const convPath = `conversations/${conversationId}`;
    const unsubscribe = onSnapshot(
      doc(db, 'conversations', conversationId),
      (snapshot) => {
        if (snapshot.exists()) {
          setConversationMissing(false);
          const data = snapshot.data();
          if (typeof data.title === 'string' && data.title.trim()) {
            setConversationTitle(data.title.trim());
          } else {
            setConversationTitle('New Conversation');
          }
        } else {
          setConversationMissing(true);
          setConversationTitle('Conversation not found');
          setError(
            'This conversation no longer exists. Select another thread or start a new chat.'
          );
        }
      },
      (err) => {
        const details = logFirestoreError(err, OperationType.GET, convPath);
        setError(`Unable to load conversation details: ${details}`);
      }
    );

    return () => unsubscribe();
  }, [userId, conversationId]);

  // Fetch conversation message history in real-time
  useEffect(() => {
    if (!userId || !conversationId) return;

    if (!initialPrompt) {
      setLoadingMessages(true);
    }
    setMessages([]);
    setActiveReply(null);
    setError(null);
    lastRenderedCountRef.current = 0;
    lastRenderedTailLengthRef.current = 0;

    const path = `conversations/${conversationId}/messages`;
    const messagesRef = collection(db, 'conversations', conversationId, 'messages');
    const q = query(messagesRef, orderBy('createdAt', 'asc'), limit(MESSAGES_LIMIT));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const newMessages = snapshot.docs.map((msgDoc) => {
          const data = msgDoc.data();
          return {
            id: msgDoc.id,
            content: data.content,
            role: data.role,
            created_at:
              data.createdAt instanceof Timestamp
                ? data.createdAt.toDate().toISOString()
                : new Date().toISOString(),
          } as Message;
        });
        setMessages(newMessages);
        setLoadingMessages(false);
      },
      (err) => {
        setLoadingMessages(false);
        const details = logFirestoreError(err, OperationType.LIST, path);
        setError(`Unable to load messages: ${details}`);
      }
    );

    return () => unsubscribe();
  }, [userId, conversationId, initialPrompt]);

  // Clear local activeReply once Firestore snapshot delivers the exact same message ID
  useEffect(() => {
    if (!activeReply || activeReply.streaming) return;
    if (messages.some((m) => m.id === activeReply.id)) {
      setActiveReply(null);
    }
  }, [messages, activeReply]);

  const displayMessages = useMemo(() => {
    if (!activeReply || !activeReply.content) return messages;
    if (messages.some((m) => m.id === activeReply.id)) return messages;
    return [
      ...messages,
      {
        id: activeReply.id,
        role: 'assistant' as const,
        content: activeReply.content,
        created_at: activeReply.created_at,
      },
    ];
  }, [messages, activeReply]);

  // Scroll only when a new message is added or streaming text actually grows
  useEffect(() => {
    const count = displayMessages.length;
    const tailLen = count > 0 ? displayMessages[count - 1].content.length : 0;
    const grew =
      count > lastRenderedCountRef.current ||
      (activeReply?.streaming && tailLen > lastRenderedTailLengthRef.current);

    if (grew) {
      messagesEndRef.current?.scrollIntoView({
        behavior: activeReply?.streaming ? 'auto' : 'smooth',
      });
    }

    lastRenderedCountRef.current = count;
    lastRenderedTailLengthRef.current = tailLen;
  }, [displayMessages, activeReply?.streaming]);

  const stopRevealTimer = () => {
    if (revealTimerRef.current) {
      clearInterval(revealTimerRef.current);
      revealTimerRef.current = null;
    }
  };

  const sendMessage = useCallback(
    async (
      rawText: string,
      selectedAttachments: ChatAttachment[],
      forceFirstMessage = false
    ) => {
      const userMessage = rawText.trim().slice(0, MESSAGE_MAX_LENGTH);
      if (
        (!userMessage && selectedAttachments.length === 0) ||
        !conversationId ||
        loading ||
        conversationMissing
      ) {
        return;
      }

      const persistedUserContent = formatMessageWithAttachmentNames(
        userMessage,
        selectedAttachments
      ).slice(0, MESSAGE_MAX_LENGTH);
      const apiAttachments = serializeAttachmentsForApi(selectedAttachments);

      const priorHistory = messages.slice(-HISTORY_CONTEXT_COUNT).map((msg) => ({
        role: msg.role,
        content: msg.content,
      }));
      const isFirstMessage = forceFirstMessage || messages.length === 0;
      const path = `conversations/${conversationId}/messages`;

      setInput('');
      setAttachments([]);
      setError(null);
      setActiveReply(null);
      setLoading(true);

      try {
        // 1. Atomically save user message and update conversation metadata
        const batch = writeBatch(db);
        const userMessageRef = doc(collection(db, 'conversations', conversationId, 'messages'));
        batch.set(userMessageRef, {
          conversationId,
          userId,
          content: persistedUserContent,
          role: 'user',
          createdAt: serverTimestamp(),
        });

        const titleSource =
          userMessage ||
          (selectedAttachments.length > 0
            ? selectedAttachments[0].name
            : 'New Conversation');

        const conversationUpdate: {
          lastMessage: string;
          updatedAt: ReturnType<typeof serverTimestamp>;
          title?: string;
        } = {
          lastMessage: persistedUserContent.slice(0, LAST_MESSAGE_MAX_LENGTH),
          updatedAt: serverTimestamp(),
        };
        if (isFirstMessage) {
          conversationUpdate.title = titleSource.slice(0, TITLE_MAX_LENGTH);
        }

        batch.update(doc(db, 'conversations', conversationId), conversationUpdate);
        await batch.commit();
      } catch (err) {
        setLoading(false);
        const details = logFirestoreError(err, OperationType.WRITE, path);
        setError(`Failed to save message: ${details}`);
        return;
      }

      // 2. Stream rich Markdown AI response with a smooth live typing cadence
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      // Pre-allocate the exact Firestore document ID so streaming and persisted nodes share one stable React key
      const aiMessageRef = doc(collection(db, 'conversations', conversationId, 'messages'));
      const replyId = aiMessageRef.id;
      const replyCreatedAt = new Date().toISOString();

      let fullText = '';
      let displayedLength = 0;
      let streamDone = false;
      let streamError: string | null = null;

      const waitForRevealDrain = () =>
        new Promise<void>((resolve) => {
          stopRevealTimer();
          revealTimerRef.current = setInterval(() => {
            if (controller.signal.aborted) {
              stopRevealTimer();
              resolve();
              return;
            }

            const remaining = fullText.length - displayedLength;
            if (remaining > 0) {
              const step =
                remaining > 220 ? 18 : remaining > 90 ? 10 : remaining > 30 ? 5 : 3;
              displayedLength = Math.min(fullText.length, displayedLength + step);
              setActiveReply({
                id: replyId,
                content: fullText.slice(0, displayedLength),
                created_at: replyCreatedAt,
                streaming: true,
              });
            } else if (streamDone) {
              stopRevealTimer();
              resolve();
            }
          }, 35);
        });

      const drainPromise = waitForRevealDrain();

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: userMessage,
            history: priorHistory,
            attachments: apiAttachments,
          }),
          signal: controller.signal,
        });

        const contentType = res.headers.get('content-type') || '';
        let handledByRetry = false;

        if (!res.ok) {
          const isTransientGateway =
            res.status === 502 || res.status === 503 || res.status === 504;

          if (isTransientGateway && !controller.signal.aborted) {
            await new Promise((resolve) => setTimeout(resolve, 700));
            if (controller.signal.aborted) return;

            const retryRes = await fetch('/api/chat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                message: userMessage,
                history: priorHistory,
                attachments: apiAttachments,
                stream: false,
              }),
              signal: controller.signal,
            });
            const retryType = retryRes.headers.get('content-type') || '';
            const retryData = retryType.includes('application/json')
              ? await retryRes.json()
              : null;

            if (retryRes.ok && typeof retryData?.reply === 'string' && retryData.reply.trim()) {
              fullText = retryData.reply;
              handledByRetry = true;
            } else {
              streamDone = true;
              streamError =
                retryData?.error ||
                `Failed to generate AI response (HTTP ${retryRes.status}).`;
              await drainPromise;
              setError(streamError);
              return;
            }
          } else {
            streamDone = true;
            const data = contentType.includes('application/json') ? await res.json() : null;
            if ((res.status === 404 || res.status === 405) && !data) {
              streamError =
                'Minda chat requires a server runtime for POST /api/chat (HTTP ' +
                res.status +
                '). Deploy to Vercel or use the published app.';
            } else {
              streamError =
                data?.error || `Failed to generate AI response (HTTP ${res.status}).`;
            }
            await drainPromise;
            setError(streamError);
            return;
          }
        }

        const processSseChunk = (rawBlock: string) => {
          const lines = rawBlock.split('\n');
          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            const rawJson = line.slice(5).trim();
            if (!rawJson) continue;

            try {
              const payload = JSON.parse(rawJson);
              if (typeof payload.text === 'string' && payload.text.length > 0) {
                fullText += payload.text;
              } else if (typeof payload.error === 'string' && payload.error) {
                streamError = payload.error;
              }
            } catch {
              // Ignore malformed partial chunk
            }
          }
        };

        if (!handledByRetry && contentType.includes('text/event-stream') && res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let sseBuffer = '';

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;

            sseBuffer = (sseBuffer + decoder.decode(value, { stream: true })).replace(
              /\r\n/g,
              '\n'
            );
            const parts = sseBuffer.split('\n\n');
            sseBuffer = parts.pop() || '';

            for (const part of parts) {
              processSseChunk(part);
            }
          }

          const trailing = (sseBuffer + decoder.decode()).replace(/\r\n/g, '\n').trim();
          if (trailing) {
            processSseChunk(trailing);
          }
        } else if (!handledByRetry) {
          const data = contentType.includes('application/json') ? await res.json() : null;
          if (typeof data?.reply === 'string') {
            fullText = data.reply;
          }
        }

        if (!fullText.trim() && !streamError && !controller.signal.aborted) {
          const fallbackRes = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: userMessage,
              history: priorHistory,
              attachments: apiAttachments,
              stream: false,
            }),
            signal: controller.signal,
          });
          const fallbackType = fallbackRes.headers.get('content-type') || '';
          const fallbackData = fallbackType.includes('application/json')
            ? await fallbackRes.json()
            : null;
          if (!fallbackRes.ok) {
            streamError =
              fallbackData?.error ||
              `Failed to generate AI response (HTTP ${fallbackRes.status}).`;
          } else if (typeof fallbackData?.reply === 'string' && fallbackData.reply.trim()) {
            fullText = fallbackData.reply;
          } else {
            streamError = 'No response was returned by Minda. Please try again.';
          }
        }

        streamDone = true;
        await drainPromise;

        if (controller.signal.aborted) {
          return;
        }

        if (streamError) {
          setError(streamError);
        }

        const finalMarkdown = fullText.trim();

        if (finalMarkdown) {
          // Keep full Markdown visible smoothly; truncate only the Firestore copy if over the rule cap
          const firestoreReply = finalMarkdown.slice(0, MESSAGE_MAX_LENGTH);

          setActiveReply({
            id: replyId,
            content: firestoreReply,
            created_at: replyCreatedAt,
            streaming: false,
          });
          setLoading(false);

          try {
            const replyBatch = writeBatch(db);
            replyBatch.set(aiMessageRef, {
              conversationId,
              userId,
              content: firestoreReply,
              role: 'assistant',
              createdAt: serverTimestamp(),
            });
            replyBatch.update(doc(db, 'conversations', conversationId), {
              lastMessage: firestoreReply
                .replace(/```[\s\S]*?```/g, '[code]')
                .replace(/[#*_`>]/g, '')
                .trim()
                .slice(0, LAST_MESSAGE_MAX_LENGTH),
              updatedAt: serverTimestamp(),
            });
            await replyBatch.commit();
          } catch (err) {
            const details = logFirestoreError(err, OperationType.WRITE, path);
            setError(`Failed to save AI reply: ${details}`);
          }
        }
      } catch (err) {
        streamDone = true;
        stopRevealTimer();
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setError(err instanceof Error ? err.message : 'Failed to reach Minda.');
      } finally {
        if (!controller.signal.aborted) {
          setActiveReply((prev) =>
            prev && prev.streaming ? { ...prev, streaming: false } : prev
          );
          setLoading(false);
        }
      }
    },
    [conversationId, conversationMissing, loading, messages, userId]
  );

  // Auto-send prompt + attachments passed from the empty landing composer
  useEffect(() => {
    if (!initialPrompt || sentInitialPromptRef.current) return;
    sentInitialPromptRef.current = true;
    onInitialPromptConsumed?.();
    sendMessage(initialPrompt.text, initialPrompt.attachments, true);
  }, [initialPrompt, onInitialPromptConsumed, sendMessage]);

  const handleSubmit = () => {
    sendMessage(input, attachments);
  };

  const showEmptyLanding =
    !loadingMessages && displayMessages.length === 0 && !loading && !initialPrompt;
  const greetingText = userFirstName ? `Back at it, ${userFirstName}` : 'How can I help today?';

  return (
    <div className="flex flex-col h-full bg-[#141413] text-[#eceae4] relative">
      {/* Subtle single-row top header */}
      <header className="h-14 px-4 sm:px-6 flex items-center justify-between gap-4 border-b border-white/[0.06] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {!sidebarOpen && (
            <button
              type="button"
              onClick={onOpenSidebar}
              aria-label="Open sidebar"
              title="Open sidebar"
              className="p-1.5 rounded-lg text-[#9a968c] hover:text-[#eceae4] hover:bg-[#262522] transition-colors shrink-0"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          )}
          {!showEmptyLanding && (
            <h1 className="text-sm font-medium text-[#d8d4ca] truncate">
              {conversationTitle}
            </h1>
          )}
        </div>
        <span className="text-xs text-[#7d7970] whitespace-nowrap shrink-0 font-serif">
          Minda
        </span>
      </header>

      {showEmptyLanding ? (
        <div className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 pb-16">
          <div className="w-full max-w-2xl flex flex-col items-center">
            <div className="flex items-center justify-center gap-3.5 mb-7 text-center">
              <MindaLogo size={38} title="Minda" className="shrink-0" />
              <h1 className="font-serif text-[clamp(1.75rem,3.4vw,2.45rem)] font-normal tracking-tight text-[#eceae4] text-balance leading-tight">
                {greetingText}
              </h1>
            </div>

            {error && (
              <p className="w-full text-sm text-[#e37d6d] mb-3 px-1">{error}</p>
            )}

            <ChatComposer
              value={input}
              onChange={setInput}
              attachments={attachments}
              onAttachmentsChange={setAttachments}
              onSubmit={handleSubmit}
              disabled={loading || loadingMessages || conversationMissing}
              loading={loading}
              autoFocus
            />
          </div>
        </div>
      ) : (
        <>
          {/* Messages Lane */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-8">
            <div className="max-w-3xl mx-auto space-y-7">
              {loadingMessages ? (
                <div className="space-y-6 pt-4">
                  <div className="h-12 w-2/3 ml-auto rounded-2xl bg-white/[0.04] animate-pulse" />
                  <div className="h-20 w-4/5 rounded-2xl bg-white/[0.03] animate-pulse" />
                </div>
              ) : (
                <>
                  {displayMessages.map((message) => (
                    <MessageBubble
                      key={message.id}
                      message={message}
                      isStreaming={Boolean(
                        activeReply &&
                          activeReply.id === message.id &&
                          activeReply.streaming
                      )}
                    />
                  ))}

                  {loading && !activeReply?.content && (
                    <div className="flex items-center gap-3.5 justify-start">
                      <MindaLogo size={20} className="shrink-0" />
                      <div className="flex items-center gap-1.5 py-2">
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-[#c96d46] animate-bounce"
                          style={{ animationDelay: '0ms' }}
                        />
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-[#c96d46] animate-bounce"
                          style={{ animationDelay: '150ms' }}
                        />
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-[#c96d46] animate-bounce"
                          style={{ animationDelay: '300ms' }}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
              <div ref={messagesEndRef} />
            </div>
          </div>

          {/* Docked bottom composer */}
          <div className="px-4 sm:px-6 pb-4 pt-2 bg-[#141413] shrink-0">
            <div className="max-w-3xl mx-auto">
              {error && (
                <p className="text-xs text-[#e37d6d] mb-2 px-1 leading-relaxed">
                  {error}
                </p>
              )}
              <ChatComposer
                value={input}
                onChange={setInput}
                attachments={attachments}
                onAttachmentsChange={setAttachments}
                onSubmit={handleSubmit}
                disabled={loading || loadingMessages || conversationMissing}
                loading={loading}
              />
              <p className="text-[11px] text-[#736f66] text-center mt-2.5">
                Minda can make mistakes. Double-check important info.
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
