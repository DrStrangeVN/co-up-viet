import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
    plugins: [react()],
    base: './',
    build: {
        outDir: 'dist',
        emptyOutDir: true,
        target: 'es2022',
    },
    worker: {
        format: 'es',
    },
    server: {
        port: 5173,
        proxy: {
            '/api': 'http://127.0.0.1:8787',
            '/ws': {
                target: 'ws://127.0.0.1:8787',
                ws: true,
            },
        },
    },
});
