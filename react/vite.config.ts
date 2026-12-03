import { defineConfig } from 'vite';
const allowedHosts=['demo.etsdwc.com'];
const proxy={'/api':{target:'http://127.0.0.1:5174',changeOrigin:false}};
export default defineConfig({server:{allowedHosts,proxy},preview:{allowedHosts,proxy}});
