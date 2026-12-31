'use client';

import { useState, useEffect, useMemo } from 'react';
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
import { MindaLogo } from '@/components/minda-logo';
import {
  Plus,
  Search,
  ListFilter,
  Pencil,
  Trash2,
  Check,
  X,
  LogOut,
  PanelLeftClose,
} from 'lucide-react';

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
  userName,
  userEmail,
  userPhotoUrl,
  currentConversationId,
  isOpen,
  onClose,
  onNewChat,
  creatingChat,
  onSelectConversation,
  onConversationDeleted,
}: {
  userId: string;
  userName: string;
  userEmail: string;
  userPhotoUrl?: string | null;
  currentConversationId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onNewChat: () => void;
  creatingChat?: boolean;
  onSelectConversation: (id: string) => void;
  onConversationDeleted: (id: string) => void;
}) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [sidebarError, setSidebarError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<'recent' | 'alpha'>('recent');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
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

  const visibleConversations = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    const filtered = term
      ? conversations.filter(
          (c) =>
            c.title.toLowerCase().includes(term) ||
            c.lastMessage.toLowerCase().includes(term)
        )
      : [...conversations];

    if (sortMode === 'alpha') {
      filtered.sort((a, b) =>
        (a.title || 'New Conversation').localeCompare(b.title || 'New Conversation')
      );
    } else {
      filtered.sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
    }

    return filtered;
  }, [conversations, searchQuery, sortMode]);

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
      let deletedParent = false;
      let hasMore = true;
      while (hasMore) {
        const snap = await getDocs(
          query(
            collection(db, 'conversations', conversationId, 'messages'),
            limit(DELETE_BATCH_SIZE)
          )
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

  const accountInitial = (userName || userEmail || 'U').trim().charAt(0).toUpperCase();

  return (
    <>
      {/* Mobile overlay backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 md:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed md:relative z-40 inset-y-0 left-0 flex flex-col h-screen bg-[#1b1a18] border-r border-white/[0.08] transition-[transform,width] duration-200 ease-out shrink-0 ${
          isOpen
            ? 'translate-x-0 w-[264px]'
            : '-translate-x-full md:translate-x-0 md:w-0 md:border-r-0 md:overflow-hidden'
        }`}
        aria-label="Conversations sidebar"
      >
        {/* Top brand bar */}
        <div className="flex items-center justify-between px-4 h-14 shrink-0">
          <button
            type="button"
            onClick={onNewChat}
            className="flex items-center gap-2.5 text-left group whitespace-nowrap shrink-0"
            aria-label="Minda home"
          >
            <MindaLogo size={22} />
            <span className="font-serif text-[21px] font-medium tracking-tight text-[#eceae4]">
              Minda
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="p-1.5 rounded-lg text-[#9a968c] hover:text-[#eceae4] hover:bg-[#272623] transition-colors shrink-0"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        </div>

        {/* New chat + live Search */}
        <div className="px-3 pt-1 pb-3 space-y-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              if (typeof window !== 'undefined' && window.innerWidth < 768) {
                onClose();
              }
            }}
            disabled={creatingChat}
            className="w-full h-9 px-3 rounded-lg bg-[#2b2a27] hover:bg-[#35332f] text-[#eceae4] border border-white/[0.07] text-sm font-medium flex items-center gap-2.5 transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#c96d46] shrink-0" />
            <span>{creatingChat ? 'Creating...' : 'New'}</span>
          </button>

          <div className="relative flex items-center">
            <Search
              className="w-3.5 h-3.5 text-[#8a867c] absolute left-3 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search chats"
              aria-label="Search chats"
              className="w-full h-8 pl-8 pr-7 rounded-lg bg-transparent hover:bg-[#23221f] focus:bg-[#262522] text-[13px] text-[#eceae4] placeholder:text-[#7e7a71] focus:outline-none focus:ring-1 focus:ring-[#c96d46]/60 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 p-0.5 text-[#8a867c] hover:text-[#eceae4]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Chats section header */}
        <div className="flex items-center justify-between px-4 pt-2 pb-1.5 shrink-0">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#9a968c]">
            <span>Chats</span>
            {!loading && conversations.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums text-[#7e7a71]">
                  {visibleConversations.length}
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setSortMode((prev) => (prev === 'recent' ? 'alpha' : 'recent'))}
            aria-label={sortMode === 'recent' ? 'Sort alphabetically' : 'Sort by most recent'}
            title={sortMode === 'recent' ? 'Sorted: Recent (click for A–Z)' : 'Sorted: A–Z (click for Recent)'}
            className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-[#8a867c] hover:text-[#eceae4] hover:bg-[#272623] transition-colors whitespace-nowrap shrink-0"
          >
            <ListFilter className="w-3 h-3" />
            <span>{sortMode === 'recent' ? 'Recent' : 'A–Z'}</span>
          </button>
        </div>

        {/* Conversations list */}
        <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5">
          {sidebarError && (
            <p className="text-xs text-[#e37d6d] px-2.5 py-1.5 leading-relaxed">
              {sidebarError}
            </p>
          )}

          {loading ? (
            <div className="px-2.5 py-2 space-y-2">
              <div className="h-8 rounded-lg bg-white/[0.04] animate-pulse" />
              <div className="h-8 rounded-lg bg-white/[0.04] animate-pulse" />
              <div className="h-8 rounded-lg bg-white/[0.04] animate-pulse" />
            </div>
          ) : visibleConversations.length === 0 ? (
            <p className="text-xs text-[#7e7a71] px-2.5 py-4">
              {searchQuery.trim() ? 'No matching chats' : 'No conversations yet'}
            </p>
          ) : (
            visibleConversations.map((conversation) => {
              const displayTitle =
                conversation.title || conversation.lastMessage || 'New Conversation';
              const isActive = currentConversationId === conversation.id;
              const isEditing = editingId === conversation.id;
              const isConfirmingDelete = confirmDeleteId === conversation.id;
              const isBusy = busyId === conversation.id;

              return (
                <div
                  key={conversation.id}
                  className={`group rounded-lg transition-colors ${
                    isActive
                      ? 'bg-[#2e2c28] text-[#f4f2ed]'
                      : 'text-[#cac6bc] hover:bg-[#252421] hover:text-[#eceae4]'
                  }`}
                >
                  {isEditing ? (
                    <div className="px-2 py-1.5 flex items-center gap-1">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                            handleSaveRename(conversation.id);
                          }
                          if (e.key === 'Escape') cancelRename();
                        }}
                        maxLength={TITLE_MAX_LENGTH}
                        autoFocus
                        disabled={isBusy}
                        className="flex-1 min-w-0 px-2 py-1 text-xs rounded bg-[#141413] text-[#eceae4] border border-white/[0.12] focus:outline-none focus:ring-1 focus:ring-[#c96d46]"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveRename(conversation.id)}
                        disabled={isBusy}
                        aria-label="Save title"
                        className="p-1 text-[#eceae4] hover:text-[#c96d46]"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={cancelRename}
                        disabled={isBusy}
                        aria-label="Cancel rename"
                        className="p-1 text-[#9a968c] hover:text-[#eceae4]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-1 px-2.5 h-9">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectConversation(conversation.id);
                          if (typeof window !== 'undefined' && window.innerWidth < 768) {
                            onClose();
                          }
                        }}
                        className="flex-1 min-w-0 text-left flex items-center gap-2"
                        title={displayTitle}
                      >
                        <span className="text-[13px] truncate leading-none">
                          {displayTitle}
                        </span>
                      </button>

                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleDelete(conversation.id)}
                            disabled={isBusy}
                            aria-label="Confirm delete"
                            className="p-1 text-[#e37d6d] hover:bg-[#d45d4c]/20 rounded"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            disabled={isBusy}
                            aria-label="Cancel delete"
                            className="p-1 text-[#9a968c] hover:text-[#eceae4] rounded"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div
                          className={`flex items-center gap-0.5 shrink-0 transition-opacity ${
                            isActive
                              ? 'opacity-70 hover:opacity-100'
                              : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => startRename(conversation)}
                            aria-label="Rename conversation"
                            title="Rename"
                            className="p-1 text-[#9a968c] hover:text-[#eceae4] rounded"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setConfirmDeleteId(conversation.id);
                            }}
                            aria-label="Delete conversation"
                            title="Delete"
                            className="p-1 text-[#9a968c] hover:text-[#e37d6d] rounded"
                          >
                            <Trash2 className="w-3 h-3" />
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

        {/* Bottom account strip */}
        <div className="px-3 py-3 border-t border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {userPhotoUrl && !avatarFailed ? (
              <img
                src={userPhotoUrl}
                alt={userName || 'Account avatar'}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-7 h-7 rounded-full object-cover shrink-0 border border-white/[0.1]"
              />
            ) : (
              <div className="w-7 h-7 rounded-full bg-[#c96d46] text-[#fffaf6] text-xs font-semibold flex items-center justify-center shrink-0">
                {accountInitial}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-[#eceae4] truncate leading-tight">
                {userName || userEmail}
              </p>
              {userName && userEmail && (
                <p className="text-[11px] text-[#8a867c] truncate leading-tight mt-0.5">
                  {userEmail}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign out"
            title="Sign out"
            className="p-1.5 rounded-lg text-[#9a968c] hover:text-[#eceae4] hover:bg-[#272623] transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>
    </>
  );
}
