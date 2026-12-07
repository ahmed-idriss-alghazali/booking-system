/** @type {import('next').NextConfig} */
const nextConfig = {
  // `npm run demo` builds into its own folder so it never clobbers .next.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Hide the Next.js dev badge while presenting the demo.
  devIndicators: process.env.DEMO_MODE === 'true' ? false : undefined,
  // Add LAN hostnames/IPs here if you develop from another device, e.g.
  // allowedDevOrigins: ['192.168.1.20'],
}

export default nextConfig
