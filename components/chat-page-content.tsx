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
import ChatInterface, { PendingPromptPayload } from '@/components/chat-interface';
import ChatSidebar from '@/components/chat-sidebar';
import ChatComposer from '@/components/chat-composer';
import FirestoreErrorBoundary from '@/components/firestore-error-boundary';
import { MindaLogo } from '@/components/minda-logo';
import {
  ChatAttachment,
  formatMessageWithAttachmentNames,
} from '@/lib/attachments';
import { PanelLeftOpen } from 'lucide-react';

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
  const [pendingPrompt, setPendingPrompt] = useState<PendingPromptPayload | null>(null);
  const [landingInput, setLandingInput] = useState('');
  const [landingAttachments, setLandingAttachments] = useState<ChatAttachment[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isMounted, setIsMounted] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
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

  const createConversationAndOpen = async (
    initialText: string,
    initialAttachments: ChatAttachment[]
  ) => {
    if (!user || creating) return;

    setCreating(true);
    setActionError(null);
    const path = 'conversations';
    const trimmed = initialText.trim().slice(0, MESSAGE_MAX_LENGTH);
    const preview = formatMessageWithAttachmentNames(trimmed, initialAttachments);
    const titleSource =
      trimmed || (initialAttachments[0]?.name ?? DEFAULT_TITLE);

    try {
      const docRef = await addDoc(collection(db, path), {
        userId: user.uid,
        title: titleSource.slice(0, 120),
        lastMessage: preview.slice(0, 160),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (docRef.id) {
        setPendingPrompt({
          conversationId: docRef.id,
          text: trimmed,
          attachments: initialAttachments,
        });
        setLandingInput('');
        setLandingAttachments([]);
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
    if ((!landingInput.trim() && landingAttachments.length === 0) || creating) return;
    createConversationAndOpen(landingInput, landingAttachments);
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
                  ? pendingPrompt
                  : null
              }
              onInitialPromptConsumed={() => setPendingPrompt(null)}
              sidebarOpen={sidebarOpen}
              onOpenSidebar={() => setSidebarOpen(true)}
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

                  <ChatComposer
                    value={landingInput}
                    onChange={setLandingInput}
                    attachments={landingAttachments}
                    onAttachmentsChange={setLandingAttachments}
                    onSubmit={handleLandingSubmit}
                    disabled={creating}
                    loading={creating}
                    autoFocus
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </FirestoreErrorBoundary>
  );
}
