import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import wasm from 'vite-plugin-wasm';

export default defineConfig(() => {
  const libsodiumSumoCandidates = [
    path.resolve(
      import.meta.dirname,
      'node_modules/libsodium-sumo/dist/modules-sumo-esm/libsodium-sumo.mjs',
    ),
    path.resolve(
      import.meta.dirname,
      '../node_modules/libsodium-sumo/dist/modules-sumo-esm/libsodium-sumo.mjs',
    ),
  ];

  return {
    plugins: [
      {
        name: 'resolve-libsodium-sumo-esm',
        resolveId(source, importer) {
          if (
            source === './libsodium-sumo.mjs' &&
            importer?.includes('libsodium-wrappers-sumo')
          ) {
            return libsodiumSumoCandidates.find((p) => fs.existsSync(p)) ?? null;
          }
          return null;
        },
      },
      wasm(),
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    define: {
      global: 'globalThis',
    },
    build: {
      target: 'esnext',
    },
    optimizeDeps: {
      include: ['object-inspect'],
      exclude: [
        'libsodium-wrappers-sumo',
        'libsodium-sumo',
        '@midnightntwrk/compact-runtime',
        '@midnightntwrk/ledger-v8',
        '@midnightntwrk/ledger-v9',
        '@midnightntwrk/onchain-runtime-v3',
        '@midnightntwrk/onchain-runtime-v4',
      ],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
        react: path.resolve(import.meta.dirname, 'node_modules/react'),
        'react-dom': path.resolve(import.meta.dirname, 'node_modules/react-dom'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      proxy: {
        '/midnight-prover': {
          target: 'http://127.0.0.1:6300',
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/midnight-prover/, ''),
        },
      },
    },
    preview: {
      proxy: {
        '/midnight-prover': {
          target: 'http://127.0.0.1:6300',
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/midnight-prover/, ''),
        },
      },
    },
  };
});
