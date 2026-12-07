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
    modulePreload: {
      polyfill: true,
      resolveDependencies(_filename, deps) {
        return deps.filter(
          (dep) =>
            !/(ProjectDocsDrawer|workbench-deep|vendor-yjs|ExportModal|TokenCompilerModal|ComponentVariantStudio|DeepWorkbenchDeck)/i.test(
              dep,
            ),
        );
      },
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          const n = id.split('\\').join('/');
          if (
            n.includes('vite/preload-helper') ||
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
            n.includes('/src/components/ProjectDocsDrawer') ||
            n.includes('/src/docs/projectDocsData') ||
            n.includes('/docs/')
          ) {
            return 'ProjectDocsDrawer';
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
            n.includes('/src/engines/shaderStudioEngine') ||
            n.includes('/src/engines/templates') ||
            n.includes('/src/engines/crdtEngine') ||
            n.includes('/src/engines/codegen') ||
            n.includes('/src/engines/exporter') ||
            n.includes('/src/engines/commands') ||
            n.includes('/src/i18n/labels')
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
