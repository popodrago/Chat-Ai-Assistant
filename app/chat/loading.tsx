import { MindaLogo } from '@/components/minda-logo';

export default function Loading() {
  return (
    <div className="flex items-center justify-center h-screen bg-[#141413] text-[#eceae4]">
      <div className="flex flex-col items-center gap-4">
        <MindaLogo size={36} title="Minda" className="animate-pulse" />
        <p className="text-sm text-[#9a968c]">Loading Minda...</p>
      </div>
    </div>
  );
}
