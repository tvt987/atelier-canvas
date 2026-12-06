import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const n = id.split('\\').join('/');
          if (
            n.includes('node_modules/react/') ||
            n.includes('node_modules/react-dom/') ||
            n.includes('node_modules/scheduler/')
          ) {
            return 'react';
          }
          if (n.includes('node_modules/yjs/') || n.includes('node_modules/lib0/')) {
            return 'vendor-yjs';
          }
          if (
            n.includes('/src/components/DeepWorkbenchDeck') ||
            n.includes('/src/components/TokenCompilerModal') ||
            n.includes('/src/components/ComponentVariantStudio') ||
            n.includes('/src/components/ExportModal') ||
            n.includes('/src/components/CommandPalette') ||
            n.includes('/src/components/LiveCodeSandboxDrawer') ||
            n.includes('/src/components/PrototypePlayerModal') ||
            n.includes('/src/components/EnterpriseLicenseModal') ||
            n.includes('/src/components/DesignTokensStudio') ||
            n.includes('/src/engines/componentVariantEngine') ||
            n.includes('/src/engines/tokenCompilerEngine') ||
            n.includes('/src/engines/codegen') ||
            n.includes('/src/engines/exporter') ||
            n.includes('/src/engines/commands')
          ) {
            return 'workbench-deep';
          }
          if (
            n.includes('node_modules/lucide-react/') ||
            n.includes('/src/graphics/') ||
            n.includes('/src/components/AtelierWorkbenchCanvas') ||
            n.includes('/src/components/LivingArtistOverlay') ||
            n.includes('/src/components/StudioSideRails') ||
            n.includes('/src/components/ToolDock')
          ) {
            return 'studio-stage';
          }
          if (n.includes('/src/engines/')) {
            return 'engines';
          }
          return undefined;
        },
      },
    },
  },
});
