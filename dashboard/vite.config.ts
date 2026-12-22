import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
const backend=process.env.APIFORGE_BACKEND_URL??'http://127.0.0.1:3001'
export default defineConfig({
  plugins:[react()],
  server:{host:'127.0.0.1',port:5174,strictPort:true,proxy:{'/api':backend,'/health':backend}},
  preview:{host:'127.0.0.1',port:5174,strictPort:true,proxy:{'/api':backend,'/health':backend}}
})
