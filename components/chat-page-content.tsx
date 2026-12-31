'use client';

import { useEffect, useState, useRef } from 'react';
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
import { MindaLogo } from '@/components/minda-logo';
import { ArrowUp, PanelLeftOpen } from 'lucide-react';

const DEFAULT_TITLE = 'New Conversation';
const MESSAGE_MAX_LENGTH = 5000;

function getDisplayName(user: User): string {
  if (user.displayName && user.displayName.trim()) {
    return user.displayName.trim();
  }
  if (user.email) {
    return user.email.split('@')[0];
  }
  return 'Account';
}

export default function ChatPageContent() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [pendingPrompt, setPendingPrompt] = useState<{
    conversationId: string;
    text: string;
  } | null>(null);
  const [landingInput, setLandingInput] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isMounted, setIsMounted] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const landingTextareaRef = useRef<HTMLTextAreaElement>(null);
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    setIsMounted(true);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setSidebarOpen(false);
    }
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

  useEffect(() => {
    const el = landingTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 192)}px`;
  }, [landingInput]);

  const handleSelectConversation = (id: string) => {
    setActionError(null);
    setPendingPrompt(null);
    setConversationId(id);
    router.push(`/chat?id=${id}`);
  };

  const handleConversationDeleted = (deletedId: string) => {
    if (conversationId === deletedId) {
      setPendingPrompt(null);
      setConversationId(null);
      router.push('/chat');
    }
  };

  const createConversationAndOpen = async (initialText?: string) => {
    if (!user || creating) return;

    setCreating(true);
    setActionError(null);
    const path = 'conversations';
    const trimmed = initialText?.trim().slice(0, MESSAGE_MAX_LENGTH) || '';

    try {
      const docRef = await addDoc(collection(db, path), {
        userId: user.uid,
        title: trimmed ? trimmed.slice(0, 120) : DEFAULT_TITLE,
        lastMessage: trimmed ? trimmed.slice(0, 160) : '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (docRef.id) {
        if (trimmed) {
          setPendingPrompt({ conversationId: docRef.id, text: trimmed });
          setLandingInput('');
        } else {
          setPendingPrompt(null);
        }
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

  const handleNewChat = () => {
    setActionError(null);
    setPendingPrompt(null);
    setConversationId(null);
    router.push('/chat');
  };

  const handleLandingSubmit = () => {
    const trimmed = landingInput.trim();
    if (!trimmed || creating) return;
    createConversationAndOpen(trimmed);
  };

  if (loading || !user) {
    return (
      <div className="flex items-center justify-center h-screen bg-[#141413] text-[#eceae4]">
        <div className="flex flex-col items-center gap-4">
          <MindaLogo size={36} title="Minda" className="animate-pulse" />
          <p className="text-sm text-[#9a968c]">Loading Minda...</p>
        </div>
      </div>
    );
  }

  const fullName = getDisplayName(user);
  const firstName = fullName.split(/\s+/)[0] || fullName;

  return (
    <FirestoreErrorBoundary>
      <main className="h-screen flex bg-[#141413] text-[#eceae4] overflow-hidden">
        <ChatSidebar
          userId={user.uid}
          userName={fullName}
          userEmail={user.email || ''}
          userPhotoUrl={user.photoURL}
          currentConversationId={conversationId}
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          onNewChat={handleNewChat}
          creatingChat={creating}
          onSelectConversation={handleSelectConversation}
          onConversationDeleted={handleConversationDeleted}
        />

        <div className="flex-1 flex flex-col min-w-0 h-screen">
          {actionError && (
            <div className="px-6 py-2.5 bg-[#d45d4c]/15 text-[#f09d90] text-sm border-b border-[#d45d4c]/30">
              {actionError}
            </div>
          )}

          {conversationId ? (
            <ChatInterface
              key={conversationId}
              userId={user.uid}
              userFirstName={firstName}
              conversationId={conversationId}
              initialPrompt={
                pendingPrompt?.conversationId === conversationId
                  ? pendingPrompt.text
                  : null
              }
              onInitialPromptConsumed={() => setPendingPrompt(null)}
              sidebarOpen={sidebarOpen}
              onOpenSidebar={() => setSidebarOpen(true)}
              onNewChat={handleNewChat}
            />
          ) : (
            <div className="flex flex-col h-full bg-[#141413]">
              <header className="h-14 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
                <div className="flex items-center gap-2">
                  {!sidebarOpen && (
                    <button
                      type="button"
                      onClick={() => setSidebarOpen(true)}
                      aria-label="Open sidebar"
                      title="Open sidebar"
                      className="p-1.5 rounded-lg text-[#9a968c] hover:text-[#eceae4] hover:bg-[#262522] transition-colors"
                    >
                      <PanelLeftOpen className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <span className="font-serif text-xs text-[#7d7970]">Minda</span>
              </header>

              <div className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 pb-20">
                <div className="w-full max-w-2xl flex flex-col items-center">
                  <div className="flex items-center justify-center gap-3.5 mb-7 text-center">
                    <MindaLogo size={40} title="Minda" className="shrink-0" />
                    <h1 className="font-serif text-[clamp(1.75rem,3.4vw,2.5rem)] font-normal tracking-tight text-[#eceae4] text-balance leading-tight">
                      Back at it, {firstName}
                    </h1>
                  </div>

                  <div className="w-full rounded-2xl bg-[#262522] border border-white/[0.1] shadow-[0_14px_42px_rgba(0,0,0,0.36)] transition-colors focus-within:border-[#c96d46]/55">
                    <textarea
                      ref={landingTextareaRef}
                      rows={1}
                      value={landingInput}
                      onChange={(e) => setLandingInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (
                          e.key === 'Enter' &&
                          !e.shiftKey &&
                          !e.nativeEvent.isComposing
                        ) {
                          e.preventDefault();
                          handleLandingSubmit();
                        }
                      }}
                      placeholder="How can I help you today?"
                      maxLength={MESSAGE_MAX_LENGTH}
                      disabled={creating}
                      autoFocus
                      className="w-full resize-none bg-transparent px-4 pt-4 pb-2 text-[15px] leading-relaxed text-[#eceae4] placeholder:text-[#8c887e] focus:outline-none disabled:opacity-50 max-h-48 overflow-y-auto"
                    />
                    <div className="flex items-center justify-between px-3 pb-3 pt-1">
                      <span className="text-xs text-[#7d7970] pl-1">
                        Shift + Enter for new line
                      </span>

                      <button
                        type="button"
                        onClick={handleLandingSubmit}
                        disabled={creating || !landingInput.trim()}
                        aria-label="Send message"
                        className="w-8 h-8 rounded-lg bg-[#c96d46] hover:bg-[#b85f3b] text-[#fffaf6] flex items-center justify-center transition-colors disabled:bg-[#3a3834] disabled:text-[#7a766d] disabled:cursor-not-allowed"
                      >
                        {creating ? (
                          <span className="w-3.5 h-3.5 border-2 border-[#fffaf6]/40 border-t-[#fffaf6] rounded-full animate-spin" />
                        ) : (
                          <ArrowUp className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </FirestoreErrorBoundary>
  );
}
