import { defineConfig, mergeConfig } from 'vite'
import base from './vite.config'

// Keep browser audit fixtures stable while other workspace tasks edit files.
export default defineConfig(mergeConfig(base, { server: { hmr: false, watch: null } }))
