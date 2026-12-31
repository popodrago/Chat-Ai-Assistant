'use client';

import { useState, useEffect, useRef } from 'react';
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
import { Button } from '@/components/ui/button';
import { stripMarkdown } from '@/lib/strip-markdown';
import MessageBubble from './message-bubble';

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

export default function ChatInterface({
  userId,
  conversationId,
}: {
  userId: string;
  conversationId: string;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [conversationTitle, setConversationTitle] = useState('AI Assistant');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [conversationMissing, setConversationMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const revealTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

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
            setConversationTitle('AI Assistant');
          }
        } else {
          setConversationMissing(true);
          setConversationTitle('Conversation not found');
          setError('This conversation no longer exists. Select another thread or start a new chat.');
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

    setLoadingMessages(true);
    setMessages([]);
    setStreamingContent('');
    setError(null);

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
  }, [userId, conversationId]);

  // Scroll down smoothly as messages and streamed words appear
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingContent, loading]);

  const stopRevealTimer = () => {
    if (revealTimerRef.current) {
      clearInterval(revealTimerRef.current);
      revealTimerRef.current = null;
    }
  };

  const handleSendMessage = async () => {
    if (!input.trim() || !conversationId || loading || conversationMissing) return;

    const userMessage = input.trim().slice(0, MESSAGE_MAX_LENGTH);
    const priorHistory = messages.slice(-HISTORY_CONTEXT_COUNT).map((msg) => ({
      role: msg.role,
      content: msg.content,
    }));
    const isFirstMessage = messages.length === 0;
    const path = `conversations/${conversationId}/messages`;

    setInput('');
    setError(null);
    setStreamingContent('');
    setLoading(true);

    try {
      // 1. Atomically save user message and update conversation metadata
      const batch = writeBatch(db);
      const userMessageRef = doc(collection(db, 'conversations', conversationId, 'messages'));
      batch.set(userMessageRef, {
        conversationId,
        userId,
        content: userMessage,
        role: 'user',
        createdAt: serverTimestamp(),
      });

      const conversationUpdate: {
        lastMessage: string;
        updatedAt: ReturnType<typeof serverTimestamp>;
        title?: string;
      } = {
        lastMessage: userMessage.slice(0, LAST_MESSAGE_MAX_LENGTH),
        updatedAt: serverTimestamp(),
      };
      if (isFirstMessage) {
        conversationUpdate.title = userMessage.slice(0, TITLE_MAX_LENGTH);
      }

      batch.update(doc(db, 'conversations', conversationId), conversationUpdate);
      await batch.commit();
    } catch (err) {
      setLoading(false);
      const details = logFirestoreError(err, OperationType.WRITE, path);
      setError(`Failed to save message: ${details}`);
      return;
    }

    // 2. Stream AI response with a smooth live typing flow
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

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
            // Pace output like natural live typing, speeding up gently if far behind
            const step =
              remaining > 180 ? 8 : remaining > 80 ? 4 : remaining > 30 ? 2 : 1;
            displayedLength = Math.min(fullText.length, displayedLength + step);
            setStreamingContent(fullText.slice(0, displayedLength));
          } else if (streamDone) {
            stopRevealTimer();
            resolve();
          }
        }, 20);
      });

    const drainPromise = waitForRevealDrain();

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: userMessage, history: priorHistory }),
        signal: controller.signal,
      });

      const contentType = res.headers.get('content-type') || '';

      if (!res.ok) {
        streamDone = true;
        const data = contentType.includes('application/json') ? await res.json() : null;
        if ((res.status === 404 || res.status === 405) && !data) {
          streamError =
            'AI chat requires a server runtime for POST /api/chat (HTTP ' +
            res.status +
            '). Deploy to Vercel or use the AI Studio published app.';
        } else {
          streamError =
            data?.error || `Failed to generate AI response (HTTP ${res.status}).`;
        }
        await drainPromise;
        setError(streamError);
        return;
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

      if (contentType.includes('text/event-stream') && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let sseBuffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          sseBuffer = (sseBuffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, '\n');
          const parts = sseBuffer.split('\n\n');
          sseBuffer = parts.pop() || '';

          for (const part of parts) {
            processSseChunk(part);
          }
        }

        // Flush any remaining trailing event after the stream closes
        const trailing = (sseBuffer + decoder.decode()).replace(/\r\n/g, '\n').trim();
        if (trailing) {
          processSseChunk(trailing);
        }
      } else {
        const data = contentType.includes('application/json') ? await res.json() : null;
        if (typeof data?.reply === 'string') {
          fullText = data.reply;
        }
      }

      // If a proxy stripped/buffered the SSE body and returned no text or error,
      // automatically retry once in standard JSON mode (still animated smoothly).
      if (!fullText.trim() && !streamError && !controller.signal.aborted) {
        const fallbackRes = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: userMessage,
            history: priorHistory,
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
          streamError = 'No response was returned by the AI service. Please try again.';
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

      const cleanedReply = stripMarkdown(fullText).trim().slice(0, MESSAGE_MAX_LENGTH);

      if (cleanedReply) {
        // 3. Persist the final assistant message once to Firestore
        try {
          const replyBatch = writeBatch(db);
          const aiMessageRef = doc(collection(db, 'conversations', conversationId, 'messages'));
          replyBatch.set(aiMessageRef, {
            conversationId,
            userId,
            content: cleanedReply,
            role: 'assistant',
            createdAt: serverTimestamp(),
          });
          replyBatch.update(doc(db, 'conversations', conversationId), {
            lastMessage: cleanedReply.slice(0, LAST_MESSAGE_MAX_LENGTH),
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
      setError(err instanceof Error ? err.message : 'Failed to reach the AI service.');
    } finally {
      if (!controller.signal.aborted) {
        setStreamingContent('');
        setLoading(false);
      }
    }
  };

  return (
    <div className="flex flex-col h-full bg-background">
      {/* Header */}
      <div className="border-b border-border px-6 py-4 backdrop-blur-sm">
        <div className="max-w-4xl mx-auto">
          <h1 className="text-xl font-bold text-foreground truncate">{conversationTitle}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Your intelligent chat companion</p>
        </div>
      </div>

      {/* Messages Container */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-2xl mx-auto space-y-4">
          {loadingMessages ? (
            <div className="flex items-center justify-center py-12">
              <p className="text-sm text-muted-foreground">Loading messages...</p>
            </div>
          ) : messages.length === 0 && !loading ? (
            <div className="flex flex-col items-center justify-center h-full text-center py-12">
              <div className="mb-4 p-3 rounded-full bg-muted">
                <svg className="w-8 h-8 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h2 className="text-lg font-semibold text-foreground mb-2">Start a conversation</h2>
              <p className="text-muted-foreground max-w-xs">Ask me anything and I&apos;ll do my best to help you</p>
            </div>
          ) : (
            <>
              {messages.map((message) => (
                <MessageBubble key={message.id} message={message} />
              ))}
              {loading && streamingContent && (
                <MessageBubble
                  message={{
                    id: 'streaming-reply',
                    role: 'assistant',
                    content: streamingContent,
                    created_at: new Date().toISOString(),
                  }}
                  isStreaming
                />
              )}
              {loading && !streamingContent && (
                <div className="flex gap-3 justify-start">
                  <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center flex-shrink-0">
                    <svg className="w-5 h-5 text-primary" fill="currentColor" viewBox="0 0 20 20">
                      <path d="M10.5 1.5H5.75A2.25 2.25 0 003.5 3.75v12.5A2.25 2.25 0 005.75 18.5h8.5a2.25 2.25 0 002.25-2.25V10" />
                      <path d="M10 5h5m-5 4h5m-5 4h3" strokeWidth={1.5} stroke="currentColor" fill="none" />
                    </svg>
                  </div>
                  <div className="bg-muted text-foreground rounded-2xl rounded-tl-none px-4 py-3 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                </div>
              )}
            </>
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Input Area */}
      <div className="border-t border-border bg-background/80 backdrop-blur-sm px-6 py-4">
        <div className="max-w-2xl mx-auto">
          {error && (
            <p className="text-sm text-destructive mb-2">{error}</p>
          )}
          <div className="flex gap-3">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  handleSendMessage();
                }
              }}
              placeholder="Message AI Assistant..."
              maxLength={MESSAGE_MAX_LENGTH}
              disabled={loading || loadingMessages || conversationMissing}
              className="flex-1 px-4 py-3 bg-muted text-foreground placeholder-muted-foreground rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent disabled:opacity-50 transition-all"
            />
            <Button
              onClick={handleSendMessage}
              disabled={loading || loadingMessages || conversationMissing || !input.trim()}
              className="px-6 h-11 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg font-medium transition-all"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <svg className="w-4 h-4 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                </span>
              ) : (
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                  <path d="M10.894 2.553a1 1 0 00-1.788 0l-7 14a1 1 0 001.169 1.409l5.951-1.429 5.951 1.429a1 1 0 001.169-1.409l-7-14z" />
                </svg>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
