import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const directory = new URL('../../yds90/vendor/', import.meta.url);
await mkdir(directory, { recursive: true });
await build({
  stdin: {
    contents: "export { AuthClient } from '@supabase/auth-js';",
    resolveDir: fileURLToPath(new URL('.', import.meta.url))
  },
  outfile: fileURLToPath(new URL('supabase-auth.js', directory)),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  banner: {js: '/*! @supabase/auth-js 2.120.0 (MIT) and tslib 2.8.1. See the accompanying license files. */'}
});
await copyFile(new URL('node_modules/@supabase/auth-js/LICENSE', import.meta.url), new URL('supabase-auth-LICENSE.txt', directory));
await copyFile(new URL('node_modules/tslib/CopyrightNotice.txt', import.meta.url), new URL('tslib-CopyrightNotice.txt', directory));
await copyFile(new URL('node_modules/tslib/LICENSE.txt', import.meta.url), new URL('tslib-LICENSE.txt', directory));
