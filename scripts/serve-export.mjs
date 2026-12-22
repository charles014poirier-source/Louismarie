// Sert l'export statique (`out/`) en local, comme Cloudflare Pages le ferait :
//
//   npm run serve                  http://localhost:4173
//   npm run serve -- --port 4174
//
// Résolution des adresses, dans l'ordre de Pages : fichier exact, puis « chemin.html », puis
// « index.html » du dossier ; sinon la page 404. Les règles de `_headers` sont appliquées.
// Aucun rechargement à chaud : après une modification, `npm run build` puis recharger la page.
// Seuls des fichiers de `out/` sont servis, et l'écoute est limitée à la boucle locale.
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)), 'out');
const asked = process.argv.indexOf('--port');
const PORT = Number(asked > -1 ? process.argv[asked + 1] : process.env.PORT) || 4173;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

// Règles de `_headers` (format Cloudflare Pages) : une ligne de chemin, puis ses en-têtes en retrait.
async function readHeadersRules() {
  let text;
  try {
    text = await readFile(path.join(ROOT, '_headers'), 'utf8');
  } catch {
    return [];
  }
  const rules = [];
  for (const raw of text.split('\n')) {
    if (/^\s*#/.test(raw) || !raw.trim()) continue;
    const separator = raw.indexOf(':');
    if (/^\s/.test(raw)) {
      const current = rules.at(-1);
      if (current && separator > 0) current.headers.push([raw.slice(0, separator).trim(), raw.slice(separator + 1).trim()]);
    } else {
      rules.push({ path: raw.trim(), headers: [] });
    }
  }
  return rules;
}

// `/*` désigne tout ce qui commence par le chemin ; sinon le chemin exact.
const applies = (pattern, pathname) => pattern === pathname || (pattern.endsWith('*') && pathname.startsWith(pattern.slice(0, -1)));

// Un chemin d'URL ne désigne que quelque chose sous `out/` : les segments « .. » sont neutralisés,
// puis l'appartenance au dossier est vérifiée une seconde fois.
function inside(pathname) {
  const base = path.join(ROOT, path.posix.normalize(`/${pathname}`));
  return base.startsWith(ROOT + path.sep) ? base : null;
}

async function fileAt(candidate) {
  try {
    return (await stat(candidate)).isFile() ? candidate : null;
  } catch {
    return null;
  }
}

async function handle(request, response, rules) {
  const url = new URL(request.url, 'http://localhost');
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    pathname = '\0';
  }
  const fromRules = Object.fromEntries(rules.filter((rule) => applies(rule.path, pathname)).flatMap((rule) => rule.headers));
  const send = (status, file) => {
    const headers = { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache', ...fromRules };
    response.writeHead(status, headers);
    if (request.method === 'HEAD') return response.end();
    // Un fichier disparu entre la vérification et la lecture coupe la réponse, sans arrêter le serveur.
    const stream = createReadStream(file);
    stream.on('error', () => response.destroy());
    stream.pipe(response);
  };
  const notFound = async () => {
    const page = await fileAt(path.join(ROOT, '404.html'));
    if (page) send(404, page);
    else {
      response.writeHead(404, { 'Content-Type': TYPES['.txt'], ...fromRules });
      response.end('Introuvable.');
    }
  };

  const base = inside(pathname);
  const found = base && ((await fileAt(base)) ?? (await fileAt(`${base}.html`)) ?? (await fileAt(path.join(base, 'index.html'))));
  if (found) return send(200, found);
  // Pages redirige « /chemin/ » vers « /chemin » quand la page est « chemin.html ».
  if (pathname.endsWith('/') && pathname !== '/') {
    response.writeHead(308, { Location: `${pathname.slice(0, -1)}${url.search}` });
    return response.end();
  }
  return notFound();
}

const rules = await readHeadersRules();
createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' });
    response.end();
    return;
  }
  try {
    await handle(request, response, rules);
  } catch {
    // Réponse déjà commencée : elle est coupée, le serveur reste debout.
    if (response.headersSent) return response.destroy();
    response.writeHead(500, { 'Content-Type': TYPES['.txt'] });
    response.end('Erreur interne du serveur d’aperçu.');
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`[aperçu] ${ROOT} est servi sur http://localhost:${PORT} — après une modification : npm run build, puis recharger la page.`);
});
