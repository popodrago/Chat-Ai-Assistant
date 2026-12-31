'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  auth,
  onAuthStateChanged,
  db,
  collection,
  addDoc,
  serverTimestamp,
  logFirestoreError,
  OperationType,
  type User,
} from '@/firebase';
import ChatInterface from '@/components/chat-interface';
import ChatSidebar from '@/components/chat-sidebar';
import FirestoreErrorBoundary from '@/components/firestore-error-boundary';

const DEFAULT_TITLE = 'New Conversation';

export default function ChatPageContent() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [isMounted, setIsMounted] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    if (!isMounted) return;

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      if (!currentUser) {
        setUser(null);
        router.push('/auth/login');
      } else {
        setUser(currentUser);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [router, isMounted]);

  useEffect(() => {
    if (!isMounted) return;

    const id = searchParams.get('id');
    setConversationId(id || null);
  }, [searchParams, isMounted]);

  const handleSelectConversation = (id: string) => {
    setActionError(null);
    setConversationId(id);
    router.push(`/chat?id=${id}`);
  };

  const handleConversationDeleted = (deletedId: string) => {
    if (conversationId === deletedId) {
      setConversationId(null);
      router.push('/chat');
    }
  };

  const handleNewChat = async () => {
    if (!user || creating) return;

    setCreating(true);
    setActionError(null);
    const path = 'conversations';

    try {
      const docRef = await addDoc(collection(db, path), {
        userId: user.uid,
        title: DEFAULT_TITLE,
        lastMessage: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (docRef.id) {
        setConversationId(docRef.id);
        router.push(`/chat?id=${docRef.id}`);
      }
    } catch (error) {
      const details = logFirestoreError(error, OperationType.CREATE, path);
      setActionError(`Failed to create a new conversation: ${details}`);
    } finally {
      setCreating(false);
    }
  };

  if (loading || !user) {
    return (
      <div className="flex items-center justify-center h-screen bg-background">
        <div className="text-lg text-foreground">Loading...</div>
      </div>
    );
  }

  return (
    <FirestoreErrorBoundary>
      <main className="h-screen flex bg-background">
        <ChatSidebar
          userId={user.uid}
          currentConversationId={conversationId}
          onNewChat={handleNewChat}
          creatingChat={creating}
          onSelectConversation={handleSelectConversation}
          onConversationDeleted={handleConversationDeleted}
        />
        <div className="flex-1 flex flex-col min-w-0">
          {actionError && (
            <div className="px-6 py-2 bg-destructive/10 text-destructive text-sm border-b border-border">
              {actionError}
            </div>
          )}
          {conversationId ? (
            <ChatInterface
              key={conversationId}
              userId={user.uid}
              conversationId={conversationId}
            />
          ) : (
            <div className="flex-1 flex items-center justify-center p-6">
              <div className="text-center">
                <h2 className="text-2xl font-bold text-foreground mb-4">No conversation selected</h2>
                <p className="text-muted-foreground mb-6">
                  Select a saved thread from the sidebar or start a new chat
                </p>
                <button
                  onClick={handleNewChat}
                  disabled={creating}
                  className="px-6 py-2 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors"
                >
                  {creating ? 'Creating...' : 'New Chat'}
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    </FirestoreErrorBoundary>
  );
}
