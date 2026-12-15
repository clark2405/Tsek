import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '..');
const distDir = path.join(frontendDir, 'dist');
const ssrDir = path.join(frontendDir, 'dist-ssr');

function escapeAttr(val) {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function run() {
  const templatePath = path.join(distDir, 'index.html');
  const template = await fs.readFile(templatePath, 'utf8');

  const entryPath = path.join(ssrDir, 'entry-prerender.js');
  const { renderRoute } = await import(pathToFileURL(entryPath).href);

  const routes = [
    { route: '/', outFile: path.join(distDir, 'index.html') },
    { route: '/login', outFile: path.join(distDir, 'login', 'index.html') },
    { route: '/privacy', outFile: path.join(distDir, 'privacy', 'index.html') },
    { route: '/terms', outFile: path.join(distDir, 'terms', 'index.html') },
    { route: '/404', outFile: path.join(distDir, '404.html') },
  ];

  for (const { route, outFile } of routes) {
    const { html, title, description } = renderRoute(route);
    let page = template.replace(
      '<div id="root"></div>',
      `<div id="root" data-prerendered-path="${escapeAttr(route)}">${html}</div>`
    );
    page = page.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeAttr(title)}</title>`);
    page = page.replace(
      /<meta name="description" content="[^"]*">/,
      `<meta name="description" content="${escapeAttr(description)}">`
    );

    await fs.mkdir(path.dirname(outFile), { recursive: true });
    await fs.writeFile(outFile, page, 'utf8');
  }

  // Copy legacy single-file app to dist/legacy/index.html
  const legacySrc = path.join(frontendDir, 'legacy', 'index.html');
  const legacyDest = path.join(distDir, 'legacy', 'index.html');
  await fs.mkdir(path.dirname(legacyDest), { recursive: true });
  await fs.copyFile(legacySrc, legacyDest);

  // Clean temporary SSR bundle
  await fs.rm(ssrDir, { recursive: true, force: true });
  console.log('Prerendered routes:', routes.map((r) => r.route).join(', '));
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
