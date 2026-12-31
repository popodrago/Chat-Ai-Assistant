/** @type {import('next').NextConfig} */
const nextConfig = {
  // Vercel handles Next.js builds natively; keep standalone output for non-Vercel hosts (e.g. AI Studio / Cloud Run).
  ...(process.env.VERCEL ? {} : { output: 'standalone' }),
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  experimental: {
    webpackMemoryOptimizations: true,
  },
};

export default nextConfig;
