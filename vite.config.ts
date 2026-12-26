import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// compilaciones en un solo archivo HTML
const SINGLE: Record<string, { outDir: string; input?: string }> = {
  single: { outDir: 'dist-single' },
  'kaplan-single': { outDir: 'dist-kaplan', input: 'kaplan/index.html' },
  'hc-single': { outDir: 'dist-hc', input: 'hc-uci/index.html' },
};

export default defineConfig(({ mode }) => {
  const single = SINGLE[mode];
  return {
    // rutas relativas: funciona en GitHub Pages (subcarpeta), en local y como archivo
    base: './',
    // versión visible en la barra superior para confirmar que se usa la última compilación
    define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')) },
    plugins: single ? [react(), viteSingleFile()] : [react()],
    build: {
      outDir: single?.outDir ?? 'dist',
      copyPublicDir: !single,
      // otras aplicaciones: Plan Kaplan en /kaplan/ y HC UCI en /hc-uci/
      rollupOptions: single
        ? single.input ? { input: single.input } : undefined
        : { input: { main: 'index.html', kaplan: 'kaplan/index.html', hc: 'hc-uci/index.html' } },
    },
    test: { globals: true, environment: 'node' },
  };
});
