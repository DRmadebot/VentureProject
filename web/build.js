#!/usr/bin/env node
// Bundles the React/TS frontend with esbuild and copies static assets into
// web/dist, which the server serves directly.
//
// Run `npm install` once first (installs esbuild, react, react-dom — see
// package.json). This script resolves esbuild the normal Node way; the
// fallback path below only exists for the sandbox this project was
// originally built in and is harmless to leave in place.
const path = require('node:path');
const fs = require('node:fs');

function loadEsbuild() {
  try {
    return require('esbuild');
  } catch {
    // Fallback for the original dev sandbox only — irrelevant once you've
    // run `npm install` locally, but kept so this script degrades to a
    // clear error message instead of a confusing stack trace.
    const sandboxPath = '/home/claude/.npm-global/lib/node_modules/tsx/node_modules/esbuild';
    if (fs.existsSync(sandboxPath)) return require(sandboxPath);
    console.error(
      "Could not find 'esbuild'. Run `npm install` in the project root first (this installs esbuild, react, and react-dom — see package.json), then re-run `node web/build.js`."
    );
    process.exit(1);
  }
}

const esbuild = loadEsbuild();

const WEB_DIR = __dirname;
const DIST = path.join(WEB_DIR, 'dist');
if (!fs.existsSync(DIST)) fs.mkdirSync(DIST, { recursive: true });

// If react/react-dom aren't resolvable via a normal node_modules install
// (i.e. `npm install` hasn't been run — or, in the original dev sandbox,
// was never possible to run at all), fall back to the sandbox's global
// packages so this keeps working there too. Harmless once you've run
// `npm install` locally — the condition below is simply false.
const localReact = path.join(WEB_DIR, '..', 'node_modules', 'react');
const sandboxModules = '/home/claude/.npm-global/lib/node_modules';
const extraNodePaths = !fs.existsSync(localReact) && fs.existsSync(sandboxModules) ? [sandboxModules] : [];

esbuild
  .build({
    entryPoints: [path.join(WEB_DIR, 'src', 'main.tsx')],
    bundle: true,
    outfile: path.join(DIST, 'bundle.js'),
    jsx: 'automatic',
    format: 'iife',
    target: 'es2020',
    nodePaths: extraNodePaths,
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
