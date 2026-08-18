#!/usr/bin/env node
// Bundles the React/TS frontend with esbuild (no Vite available offline)
// and copies static assets into web/dist, which the server serves directly.
const path = require('node:path');
const fs = require('node:fs');
const esbuild = require('esbuild');

const WEB_DIR = __dirname;
const DIST = path.join(WEB_DIR, 'dist');
if (!fs.existsSync(DIST)) fs.mkdirSync(DIST, { recursive: true });

esbuild
  .build({
    entryPoints: [path.join(WEB_DIR, 'src', 'main.tsx')],
    bundle: true,
    outfile: path.join(DIST, 'bundle.js'),
    jsx: 'automatic',
    format: 'iife',
    target: 'es2020',
    loader: { '.css': 'empty' },
    minify: process.env.NODE_ENV === 'production',
  })
  .then(() => {
    fs.copyFileSync(path.join(WEB_DIR, 'src', 'styles.css'), path.join(DIST, 'bundle.css'));
    fs.copyFileSync(path.join(WEB_DIR, 'index.html'), path.join(DIST, 'index.html'));
    console.log('Frontend build complete → web/dist');
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
