/** @type {import('next').NextConfig} */
const nextConfig = {
  // Cloudflare adds HSTS at the edge (SSL/TLS -> Edge Certificates). These two
  // are cheap defence in depth and also cover direct access to the container.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};

export default nextConfig;
