/** @type {import('next').NextConfig} */
const nextConfig = {
  // `npm run demo` builds into its own folder so it never clobbers .next.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Add LAN hostnames/IPs here if you develop from another device, e.g.
  // allowedDevOrigins: ['192.168.1.20'],
}

export default nextConfig
