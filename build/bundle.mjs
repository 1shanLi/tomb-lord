// Makes dist/: one page, one script, one file of models. Paths are relative, so it runs from any folder.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { build } from 'esbuild';
const here = path.dirname(path.dirname(fileURLToPath(import.meta.url))), out = path.join(here, 'dist'); fs.mkdirSync(out, { recursive: true });
await build({ entryPoints: [path.join(here, 'src/main.js')], bundle: true, minify: true, format: 'esm', target: 'es2021', outfile: path.join(out, 'game.js'), legalComments: 'none' });
fs.writeFileSync(path.join(out, 'index.html'), fs.readFileSync(path.join(here, 'src/index.html'), 'utf8').replace('/*STYLE*/', () => fs.readFileSync(path.join(here, 'src/ui/style.css'), 'utf8')));
fs.copyFileSync(path.join(here, 'art/tomb.json'), path.join(out, 'tomb.json'));
for (const f of fs.readdirSync(out)) console.log(f, (fs.statSync(path.join(out, f)).size / 1024).toFixed(0) + ' KB');
