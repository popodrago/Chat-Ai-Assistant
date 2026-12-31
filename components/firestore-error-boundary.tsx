'use client';

import React from 'react';
import { Button } from '@/components/ui/button';
import { MindaLogo } from '@/components/minda-logo';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export default class FirestoreErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = error.message || 'An unexpected error occurred while accessing your chats.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed?.error) {
        message = parsed.error;
      }
    } catch {
      // Keep raw error message
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error) {
    console.error('Chat workspace error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex items-center justify-center h-screen bg-[#141413] text-[#eceae4] p-6">
          <div className="max-w-md w-full rounded-2xl border border-white/[0.08] bg-[#1f1e1c] p-7 text-center space-y-4">
            <div className="flex justify-center">
              <MindaLogo size={32} title="Minda" />
            </div>
            <h2 className="font-serif text-xl font-medium text-[#eceae4]">
              Unable to load conversations
            </h2>
            <p className="text-sm text-[#9a968c] break-words leading-relaxed">
              {this.state.message}
            </p>
            <Button
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="bg-[#c96d46] hover:bg-[#b55c37] text-[#fffaf6] rounded-lg px-5"
            >
              Try again
            </Button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
