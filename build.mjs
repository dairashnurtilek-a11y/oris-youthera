// Build a single dependency-free Worker with the public files embedded.
import { readFileSync, readdirSync, mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {buildSourceAssets} from './source-repo.mjs';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const mime = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.webmanifest':'application/manifest+json', '.png':'image/png',
  '.svg':'image/svg+xml', '.webp':'image/webp' };
const assets = {};
for (const file of readdirSync('public', {withFileTypes:true})) {
  if (!file.isFile()) continue;
  const type = mime[extname(file.name)];
  if (!type) throw Error('Unknown asset type: ' + file.name);
  assets['/' + file.name] = [type, readFileSync('public/' + file.name).toString('base64')];
}
Object.assign(assets,buildSourceAssets());
const entry = `
const publicAssets = ${JSON.stringify(assets)};
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/api/')) return apiModule.handleApi(request, env);
    if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405});
    const item = Object.hasOwn(publicAssets,path === '/' ? '/index.html' : path)
      ? publicAssets[path === '/' ? '/index.html' : path] : null;
    if (!item) return new Response('404', {status: 404});
    const bytes = request.method === 'HEAD' ? null : Uint8Array.from(atob(item[1]), c => c.charCodeAt(0));
    return new Response(bytes, {headers: {
      'Content-Type':item[0], 'Cache-Control':'no-cache','Referrer-Policy':'no-referrer',
      'X-Content-Type-Options':'nosniff','Permissions-Policy':'geolocation=(), camera=(), microphone=()'
    }});
  }
};`;
// Package the small, explicitly known runtime modules as isolated scopes.
// Named imports are wired to previously bundled modules, preserving module
// namespaces and preventing unrelated private helpers from colliding.
const modules = [
  ['catalog.mjs','catalogModule'],
  ['auth.mjs','authModule'],
  ['google-auth.mjs','googleAuthModule'],
  ['api.mjs','apiModule']
];
const bundled = new Map();
function bundleModule(filename,namespace) {
  const exports = [];
  let source = readFileSync(filename,'utf8');
  source = source.replace(/^import\s*\{([^}]+)\}\s*from\s*['"]\.\/([^'"]+)['"];?[ \t]*$/gm,
    (statement,names,dependency) => {
      if (!bundled.has(dependency)) throw Error(filename + ': unexpected dependency ' + dependency);
      if (!names.split(',').filter(name=>name.trim()).every(name=>/^\s*[\w$]+\s*$/.test(name))) {
        throw Error(filename + ': unsupported named import');
      }
      return 'const {' + names + '} = ' + bundled.get(dependency) + ';';
    });
  source = source.replace(/^export\s+((?:async\s+)?function|const|let|class)\s+([\w$]+)/gm,
    (_,declaration,name) => {
      exports.push(name);
      return declaration + ' ' + name;
    });
  if (/^\s*(?:import|export)\s/m.test(source)) throw Error(filename + ': unsupported import/export');
  bundled.set(filename,namespace);
  return 'const ' + namespace + ' = (() => {\n' + source + '\nreturn {' + exports.join(', ') + '};\n})();';
}
const runtime = modules.map(([filename,namespace]) => bundleModule(filename,namespace)).join('\n');
mkdirSync('dist/server',{recursive:true});
mkdirSync('dist/.openai',{recursive:true});
writeFileSync('dist/server/index.js', runtime + '\n' + entry);
copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
