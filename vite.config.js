import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

const BAKED = path.resolve(import.meta.dirname, 'public/assets/city');

/** Dev only: lets tools/bake.html save its output into public/assets/city. */
const bakeSink = () => ({
  name: 'bake-sink',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__bake', (req, res) => {
      const name = new URL(req.url, 'http://x').searchParams.get('name') ?? '';
      const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? '');
      const sameOrigin = !req.headers.origin || req.headers.origin === `http://${req.headers.host}`;
      if (req.method !== 'POST' || !local || !sameOrigin || !/^[\w-]+\.(pack|glb|jpg|png|hdr|tex)$/.test(name)) {
        res.statusCode = 400;
        return res.end('bad request');
      }
      const chunks = [];
      req.on('data', c => chunks.push(c));
      req.on('end', () => {
        fs.mkdirSync(BAKED, { recursive: true });
        fs.writeFileSync(path.join(BAKED, name), Buffer.concat(chunks));
        res.end('ok');
      });
    });
  },
});

/** Asset-level tree shaking: only the baked files the game loads are shipped, not the 300 MB of sources. */
const shipUsedAssets = () => ({
  name: 'ship-used-assets',
  apply: 'build',
  closeBundle() {
    if (!fs.existsSync(BAKED)) throw new Error('public/assets/city is missing. Run `npm run dev` and open /tools/bake.html once.');
    fs.cpSync(BAKED, path.resolve(import.meta.dirname, 'dist/assets/city'), { recursive: true });
    fs.copyFileSync(path.resolve(import.meta.dirname, 'public/favicon.svg'), path.resolve(import.meta.dirname, 'dist/favicon.svg'));
  },
});

export default defineConfig(({ command }) => ({
  publicDir: command === 'build' ? false : 'public',
  plugins: [bakeSink(), shipUsedAssets()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
    rolldownOptions: {
      treeshake: { moduleSideEffects: id => /\.css$|main\.js$|index\.html/.test(id) },
    },
  },
}));
