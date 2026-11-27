import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const project = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(project, 'dist');

function replaceOnce(source, marker, replacement, label) {
  const first = source.indexOf(marker);
  if (first < 0 || source.indexOf(marker, first + marker.length) !== -1) {
    throw new Error(`Expected exactly one ${label}: ${marker}`);
  }
  return source.slice(0, first) + replacement + source.slice(first + marker.length);
}

const [htmlSource, css, appSource, storySource, favicon] = await Promise.all([
  readFile(path.join(dist, 'index.html'), 'utf8'),
  readFile(path.join(dist, 'styles.css'), 'utf8'),
  readFile(path.join(dist, 'app.js'), 'utf8'),
  readFile(path.join(dist, 'story.js'), 'utf8'),
  readFile(path.join(dist, 'assets', 'favicon.svg')),
]);

let story = replaceOnce(storySource, 'export const STORY =', 'const STORY =', 'story export');
const app = replaceOnce(appSource, "import { STORY } from './story.js';", '', 'story import');
for (const name of ['studio', 'control', 'archive']) {
  const png = await readFile(path.join(dist, 'assets', `${name}.png`));
  story = replaceOnce(
    story,
    `image: 'assets/${name}.png'`,
    `image: 'data:image/png;base64,${png.toString('base64')}'`,
    `${name} scene image`,
  );
}

if (/<\/style/i.test(css)) throw new Error('Styles contain an unsafe closing style tag.');
if (/^\s*(?:import|export)\s/m.test(story + '\n' + app)) {
  throw new Error('An external module dependency remains in the game code.');
}
const script = (story + '\n\n' + app).replace(/<\/script/gi, '<\\/script');
let html = replaceOnce(
  htmlSource,
  '<link rel="icon" href="assets/favicon.svg" type="image/svg+xml">',
  `<link rel="icon" href="data:image/svg+xml;base64,${favicon.toString('base64')}" type="image/svg+xml">`,
  'favicon link',
);
html = replaceOnce(html, '<link rel="stylesheet" href="styles.css">', `<style>\n${css}\n</style>`, 'stylesheet link');
html = replaceOnce(html, '<script type="module" src="app.js"></script>', `<script type="module">\n${script}\n</script>`, 'application script');

const output = path.join(project, 'Играть.html');
await writeFile(output, html, 'utf8');
console.log(`Created: ${output} (${(Buffer.byteLength(html) / 1024 / 1024).toFixed(1)} MB)`);
