/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // các bài fuzz chạy hàng nghìn ván: cho thời gian rộng để máy chậm (laptop) không báo lỗi giả
  test: { testTimeout: 180_000 },
})
