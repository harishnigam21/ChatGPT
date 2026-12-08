// next.config.mjs or next.config.js
/** @type {import('next').NextConfig} */
const nextConfig: import('next').NextConfig = {
  devIndicators: false,
  reactStrictMode: false, // Prevents useEffect from running twice in dev mode
  output: "standalone",
  async rewrites() {
    const backend = process.env.NEXT_PUBLIC_BACKEND_URL;
    return backend
      ? [{ source: "/api/:path*", destination: `${backend}/api/:path*` }]
      : [];
  },
};

export default nextConfig;
