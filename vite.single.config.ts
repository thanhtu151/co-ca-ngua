// Bản một-file để xem thử (chỉ chế độ chơi trên máy + bot): npx vite build -c vite.single.config.ts
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  plugins: [react(), viteSingleFile()],
  build: { outDir: 'dist-single' },
})
