/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    // Export statique : l'optimisation d'images de Next n'est pas disponible.
    // Les variantes WebP sont générées par `scripts/optimize-images.mjs` (contenu statique)
    // ou téléchargées de la médiathèque par `scripts/fetch-content.ts` (contenu Supabase).
    loader: 'custom',
    loaderFile: './lib/image-loader.js',
    // À garder aligné avec `WIDTHS` dans scripts/lib/image-variants.mjs.
    deviceSizes: [640, 960, 1280, 1920, 2560],
    imageSizes: [96, 192, 320, 480],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
    ],
  },
  output: 'export',
};

module.exports = nextConfig;
