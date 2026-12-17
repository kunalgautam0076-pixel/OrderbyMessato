import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2020',
    cssCodeSplit: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (/[/\\]node_modules[/\\](react|react-dom|react-router|react-router-dom|scheduler)[/\\]/.test(id)) {
            return 'react-vendor';
          }
          if (id.includes('chart.js')) {
            return 'chartjs-vendor';
          }
          if (id.includes('recharts')) {
            return 'recharts-vendor';
          }
          if (id.includes('jspdf') || id.includes('html2canvas') || id.includes('@react-pdf') || id.includes('pdfkit')) {
            return 'pdf-vendor';
          }
          if (id.includes('react-icons') || id.includes('lucide-react')) {
            return 'icons-vendor';
          }
        },
      },
    },
  },
})
