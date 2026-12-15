import { build } from 'esbuild';

const shared = {
  bundle: true,
  format: 'iife',
  target: 'es2020',
  platform: 'neutral',
  mainFields: ['module', 'main'],
  logLevel: 'info',
  legalComments: 'none',
  charset: 'utf8',
};

await Promise.all([
  build({
    ...shared,
    entryPoints: ['src/client/index.ts'],
    outfile: 'dist/client.js',
  }),
  build({
    ...shared,
    entryPoints: ['src/server/index.ts'],
    outfile: 'dist/server.js',
  }),
]);
