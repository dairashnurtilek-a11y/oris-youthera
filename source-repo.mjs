import {mkdtempSync, mkdirSync, readdirSync, readFileSync, cpSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, relative} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export function buildSourceAssets() {
  const root = fileURLToPath(new URL('.', import.meta.url));
  const work = mkdtempSync(join(tmpdir(), 'oris-public-'));
  const assets = {};
  const sourceFiles = ['README.md','package.json','Start-Youthera.cmd','Create-Invite.cmd','.gitignore',
    'api.mjs','api.test.mjs','auth.mjs','auth-schema.mjs','auth.test.mjs','google-auth.mjs',
    'google-auth.test.mjs','account-bookings.test.mjs','build.mjs','catalog.mjs','local-db.mjs','manage.mjs',
      'server.mjs','source-repo.mjs','hosted-db.mjs','hosted-schema.sql','hosted-invite.mjs','vercel.json','api','public','drizzle','docs'];
  const git = args => execFileSync('git',args,{cwd:work,stdio:'pipe'});
  const add = (url, bytes, type='application/octet-stream') => {
    assets[url] = [type,Buffer.from(bytes).toString('base64')];
  };
  function walk(dir, callback) {
    for (const entry of readdirSync(dir,{withFileTypes:true})) {
      const file = join(dir,entry.name);
      if (entry.isDirectory()) walk(file,callback);
      else if (entry.isFile()) callback(file);
    }
  }
  try {
    for (const name of sourceFiles) cpSync(join(root,name),join(work,name),{recursive:true});
    mkdirSync(join(work,'.openai'));
    writeFileSync(join(work,'.openai','hosting.json'),JSON.stringify({d1:'DB',r2:null},null,2));
    git(['init','-b','main']);
    git(['add','--all']);
    git(['-c','user.name=Youthera Team','-c','user.email=project@example.invalid','commit','-m','Youthera MVP']);
    git(['gc','--prune=now']);
    git(['update-server-info']);
    const repo = join(work,'.git');
    for (const file of ['HEAD','info/refs','objects/info/packs','packed-refs']) {
      add('/source.git/'+file,readFileSync(join(repo,file)));
    }
    walk(join(repo,'objects','pack'),file=>add('/source.git/'+relative(repo,file).replaceAll('\\','/'),readFileSync(file)));
    const paths=[];
    for (const name of sourceFiles) {
      const file=join(work,name);
      const include=f=>{
        const path=relative(work,f).replaceAll('\\','/');
        paths.push(path);
        add('/source/files/'+path,readFileSync(f),path.endsWith('.pdf')?'application/pdf':'text/plain; charset=utf-8');
      };
      if (readdirSync(work,{withFileTypes:true}).find(x=>x.name===name).isDirectory()) walk(file,include);
      else include(file);
    }
    git(['archive','--format=zip','-o',join(work,'source.zip'),'HEAD']);
    add('/source.zip',readFileSync(join(work,'source.zip')),'application/zip');
    const links=paths.sort().map(p=>'<li><a href="/source/files/'+encodeURI(p)+'">'+p+'</a></li>').join('');
    add('/source',`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Өріс — исходный код</title><style>body{font:16px system-ui;background:#f5f8f2;color:#143c36;padding:24px;max-width:800px;margin:auto}a{color:#145b45}code{display:block;overflow:auto;padding:14px;background:#e2ece2}li{margin:8px 0}</style><h1>Өріс — исходный код</h1><p>Публичный репозиторий Git (только чтение).</p><code id="command"></code><script>document.getElementById('command').textContent='git clone '+location.origin+'/source.git'</script><p><a href="/source.zip">Скачать ZIP</a> · <a href="/">Приложение</a></p><ul>${links}</ul></html>`,'text/html; charset=utf-8');
    return assets;
  } finally { rmSync(work,{recursive:true,force:true}); }
}
