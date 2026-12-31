'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { auth, onAuthStateChanged } from '@/firebase';
import { MindaLogo } from '@/components/minda-logo';

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        router.push('/chat');
      } else {
        router.push('/auth/login');
      }
    });

    return () => unsubscribe();
  }, [router]);

  return (
    <div className="flex items-center justify-center h-screen bg-[#141413] text-[#eceae4]">
      <div className="flex flex-col items-center gap-4">
        <MindaLogo size={40} title="Minda" className="animate-pulse" />
        <p className="font-serif text-lg tracking-tight text-[#eceae4]">Minda</p>
      </div>
    </div>
  );
}
