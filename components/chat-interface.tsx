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
  handleFirestoreError,
  OperationType,
} from '@/firebase';
import { Button } from '@/components/ui/button';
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
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Listen to parent conversation metadata (title)
  useEffect(() => {
    if (!userId || !conversationId) return;

    const convPath = `conversations/${conversationId}`;
    const unsubscribe = onSnapshot(
      doc(db, 'conversations', conversationId),
      (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data();
          if (typeof data.title === 'string' && data.title.trim()) {
            setConversationTitle(data.title.trim());
          } else {
            setConversationTitle('AI Assistant');
          }
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, convPath);
      }
    );

    return () => unsubscribe();
  }, [userId, conversationId]);

  // Fetch conversation message history in real-time
  useEffect(() => {
    if (!userId || !conversationId) return;

    setLoadingMessages(true);
    setMessages([]);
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
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );

    return () => unsubscribe();
  }, [userId, conversationId]);

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSendMessage = async () => {
    if (!input.trim() || !conversationId || loading) return;

    const userMessage = input.trim().slice(0, MESSAGE_MAX_LENGTH);
    const priorHistory = messages.slice(-HISTORY_CONTEXT_COUNT).map((msg) => ({
      role: msg.role,
      content: msg.content,
    }));
    const isFirstMessage = messages.length === 0;
    const path = `conversations/${conversationId}/messages`;

    setInput('');
    setError(null);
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
      handleFirestoreError(err, OperationType.WRITE, path);
      return;
    }

    try {
      // 2. Generate AI response via server-side API route with thread history
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: userMessage, history: priorHistory }),
      });

      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await res.json() : null;
      if (!res.ok) {
        if (res.status === 404 && !data) {
          setError(
            'AI chat requires a server runtime for /api/chat. Static hosting like GitHub Pages cannot run server API routes.'
          );
        } else {
          setError(data?.error || 'Failed to generate AI response.');
        }
        return;
      }

      const aiResponse =
        typeof data?.reply === 'string' ? data.reply.trim().slice(0, MESSAGE_MAX_LENGTH) : '';

      if (aiResponse) {
        // 3. Atomically save AI response and update conversation metadata
        try {
          const replyBatch = writeBatch(db);
          const aiMessageRef = doc(collection(db, 'conversations', conversationId, 'messages'));
          replyBatch.set(aiMessageRef, {
            conversationId,
            userId,
            content: aiResponse,
            role: 'assistant',
            createdAt: serverTimestamp(),
          });
          replyBatch.update(doc(db, 'conversations', conversationId), {
            lastMessage: aiResponse.slice(0, LAST_MESSAGE_MAX_LENGTH),
            updatedAt: serverTimestamp(),
          });
          await replyBatch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, path);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reach the AI service.');
    } finally {
      setLoading(false);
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
          ) : messages.length === 0 ? (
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
            messages.map((message) => (
              <MessageBubble key={message.id} message={message} />
            ))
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
              onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
              placeholder="Message AI Assistant..."
              maxLength={MESSAGE_MAX_LENGTH}
              disabled={loading || loadingMessages}
              className="flex-1 px-4 py-3 bg-muted text-foreground placeholder-muted-foreground rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent disabled:opacity-50 transition-all"
            />
            <Button
              onClick={handleSendMessage}
              disabled={loading || loadingMessages || !input.trim()}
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
