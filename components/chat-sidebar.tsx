'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  auth,
  db,
  collection,
  doc,
  query,
  where,
  limit,
  getDocs,
  updateDoc,
  writeBatch,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  logFirestoreError,
  OperationType,
} from '@/firebase';
import { Button } from '@/components/ui/button';
import { Pencil, Trash2, Check, X } from 'lucide-react';

const TITLE_MAX_LENGTH = 120;
const CONVERSATIONS_LIMIT = 50;
const DELETE_BATCH_SIZE = 400;

interface Conversation {
  id: string;
  userId: string;
  title: string;
  lastMessage: string;
  createdAt: string;
  updatedAt: string;
}

function toIsoString(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return new Date().toISOString();
}

export default function ChatSidebar({
  userId,
  currentConversationId,
  onNewChat,
  creatingChat,
  onSelectConversation,
  onConversationDeleted,
}: {
  userId: string;
  currentConversationId: string | null;
  onNewChat: () => void;
  creatingChat?: boolean;
  onSelectConversation: (id: string) => void;
  onConversationDeleted: (id: string) => void;
}) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [sidebarError, setSidebarError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (!userId) {
      setConversations([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setSidebarError(null);
    const path = 'conversations';
    const q = query(
      collection(db, path),
      where('userId', '==', userId),
      limit(CONVERSATIONS_LIMIT)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const convs = snapshot.docs.map((snap) => {
          const data = snap.data();
          const createdAt = toIsoString(data.createdAt);
          const updatedAt = data.updatedAt ? toIsoString(data.updatedAt) : createdAt;
          return {
            id: snap.id,
            userId: data.userId,
            title: typeof data.title === 'string' && data.title.trim() ? data.title.trim() : '',
            lastMessage: typeof data.lastMessage === 'string' ? data.lastMessage : '',
            createdAt,
            updatedAt,
          } as Conversation;
        });

        // Sort client-side by most recently updated to avoid requiring a composite index
        convs.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

        setConversations(convs);
        setLoading(false);
      },
      (error) => {
        const details = logFirestoreError(error, OperationType.LIST, path);
        setSidebarError(`Unable to load saved conversations: ${details}`);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [userId]);

  const startRename = (conversation: Conversation) => {
    setConfirmDeleteId(null);
    setEditingId(conversation.id);
    setEditTitle(conversation.title || 'New Conversation');
  };

  const cancelRename = () => {
    setEditingId(null);
    setEditTitle('');
  };

  const handleSaveRename = async (conversationId: string) => {
    const trimmed = editTitle.trim().slice(0, TITLE_MAX_LENGTH);
    if (!trimmed) {
      cancelRename();
      return;
    }

    setBusyId(conversationId);
    setSidebarError(null);
    const path = `conversations/${conversationId}`;
    try {
      await updateDoc(doc(db, 'conversations', conversationId), {
        title: trimmed,
        updatedAt: serverTimestamp(),
      });
      setEditingId(null);
      setEditTitle('');
    } catch (error) {
      const details = logFirestoreError(error, OperationType.UPDATE, path);
      setSidebarError(`Failed to rename conversation: ${details}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (conversationId: string) => {
    setBusyId(conversationId);
    setSidebarError(null);
    const messagesPath = `conversations/${conversationId}/messages`;

    try {
      // Delete messages in chunks so large threads stay within Firestore batch limits
      let deletedParent = false;
      let hasMore = true;
      while (hasMore) {
        const snap = await getDocs(
          query(collection(db, 'conversations', conversationId, 'messages'), limit(DELETE_BATCH_SIZE))
        );
        if (snap.empty) {
          hasMore = false;
          break;
        }
        const batch = writeBatch(db);
        snap.docs.forEach((msgDoc) => {
          batch.delete(msgDoc.ref);
        });
        if (snap.docs.length < DELETE_BATCH_SIZE) {
          batch.delete(doc(db, 'conversations', conversationId));
          deletedParent = true;
          hasMore = false;
        }
        await batch.commit();
      }

      if (!deletedParent) {
        const finalBatch = writeBatch(db);
        finalBatch.delete(doc(db, 'conversations', conversationId));
        await finalBatch.commit();
      }

      setConfirmDeleteId(null);
      onConversationDeleted(conversationId);
    } catch (error) {
      const details = logFirestoreError(error, OperationType.DELETE, messagesPath);
      setSidebarError(`Failed to delete conversation: ${details}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleLogout = async () => {
    try {
      await auth.signOut();
      router.push('/auth/login');
    } catch (error) {
      console.error('Logout error:', error);
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    if (date.toDateString() === today.toDateString()) {
      return 'Today';
    } else if (date.toDateString() === yesterday.toDateString()) {
      return 'Yesterday';
    } else {
      return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
    }
  };

  return (
    <aside className="w-64 bg-muted border-r border-border flex flex-col h-screen flex-shrink-0">
      {/* Header */}
      <div className="p-4 border-b border-border">
        <Button
          onClick={onNewChat}
          disabled={creatingChat}
          className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-medium"
        >
          <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          {creatingChat ? 'Creating...' : 'New Chat'}
        </Button>
      </div>

      {/* Conversations List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
        {sidebarError && (
          <p className="text-xs text-destructive px-2 py-1">{sidebarError}</p>
        )}
        {loading ? (
          <p className="text-sm text-muted-foreground px-2 py-4">Loading...</p>
        ) : conversations.length === 0 ? (
          <p className="text-sm text-muted-foreground px-2 py-4">No conversations yet</p>
        ) : (
          conversations.map((conversation) => {
            const displayTitle =
              conversation.title ||
              conversation.lastMessage ||
              'New Conversation';
            const isActive = currentConversationId === conversation.id;
            const isEditing = editingId === conversation.id;
            const isConfirmingDelete = confirmDeleteId === conversation.id;
            const isBusy = busyId === conversation.id;

            return (
              <div
                key={conversation.id}
                className={`group rounded-lg transition-colors ${
                  isActive
                    ? 'bg-primary/20 text-foreground'
                    : 'text-muted-foreground hover:bg-background/50'
                }`}
              >
                {isEditing ? (
                  <div className="p-2 flex items-center gap-1">
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveRename(conversation.id);
                        if (e.key === 'Escape') cancelRename();
                      }}
                      maxLength={TITLE_MAX_LENGTH}
                      autoFocus
                      disabled={isBusy}
                      className="flex-1 min-w-0 px-2 py-1 text-xs rounded bg-background text-foreground border border-border focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveRename(conversation.id)}
                      disabled={isBusy}
                      aria-label="Save title"
                      className="p-1 text-foreground hover:text-primary"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={cancelRename}
                      disabled={isBusy}
                      aria-label="Cancel rename"
                      className="p-1 text-muted-foreground hover:text-foreground"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-1 px-3 py-2">
                    <button
                      type="button"
                      onClick={() => onSelectConversation(conversation.id)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className={`text-sm truncate ${isActive ? 'font-medium text-foreground' : 'text-foreground/90'}`}>
                        {displayTitle}
                      </div>
                      {conversation.lastMessage && (
                        <div className="text-xs text-muted-foreground truncate mt-0.5">
                          {conversation.lastMessage}
                        </div>
                      )}
                      <div className="text-[11px] text-muted-foreground/80 mt-1">
                        {formatDate(conversation.updatedAt)}
                      </div>
                    </button>

                    {isConfirmingDelete ? (
                      <div className="flex items-center gap-1 flex-shrink-0 pt-0.5">
                        <button
                          type="button"
                          onClick={() => handleDelete(conversation.id)}
                          disabled={isBusy}
                          aria-label="Confirm delete"
                          className="p-1 text-destructive hover:bg-destructive/10 rounded"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          disabled={isBusy}
                          aria-label="Cancel delete"
                          className="p-1 text-muted-foreground hover:text-foreground rounded"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-0.5 flex-shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity pt-0.5">
                        <button
                          type="button"
                          onClick={() => startRename(conversation)}
                          aria-label="Rename conversation"
                          className="p-1 text-muted-foreground hover:text-foreground rounded"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setConfirmDeleteId(conversation.id);
                          }}
                          aria-label="Delete conversation"
                          className="p-1 text-muted-foreground hover:text-destructive rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Logout Button */}
      <div className="p-3 border-t border-border">
        <Button
          onClick={handleLogout}
          variant="outline"
          className="w-full text-destructive border-destructive hover:bg-destructive/10 bg-transparent"
        >
          <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
          </svg>
          Logout
        </Button>
      </div>
    </aside>
  );
}
