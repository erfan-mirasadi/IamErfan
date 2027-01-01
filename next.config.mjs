/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // every page is a folder with an index.html, that is how GitHub Pages finds it
  trailingSlash: true,
  experimental: {
    // the house and the pages have a layout of their own each, so the 404 needs one too
    globalNotFound: true,
    // the styles travel inside the page: nothing stays white while a slow connection fetches them
    inlineCss: true,
    // Reduce bundle size by optimizing common libs
    optimizePackageImports: [
      "three",
      "@react-three/fiber",
      "@react-three/drei",
      "zustand",
    ],
  },
  async headers() {
    return [
      {
        source: "/models/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
          // Let CDNs compress if available
          { key: "Cross-Origin-Resource-Policy", value: "cross-origin" },
        ],
      },
      {
        source: "/draco/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
