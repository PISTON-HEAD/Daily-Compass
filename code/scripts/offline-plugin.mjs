import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
export function offlinePlugin() {
  return {
    name: 'compass-offline',
    apply: 'build',
    enforce: 'post',
    generateBundle(options, bundle) {
      const publicFiles = readdirSync('public', { recursive: true, withFileTypes: true }).filter(f=>f.isFile()).map(f=>`${f.parentPath}/${f.name}`.replaceAll('\\','/')).map(f=>f.slice(f.indexOf('public/')+6)).filter(f=>!f.endsWith('/_headers'));
      const files = [...new Set(['/', '/index.html', ...Object.keys(bundle).map(f=>`/${f}`), ...publicFiles])];
      const version = createHash('sha256');
      for (const item of Object.values(bundle)) version.update(item.type==='chunk'?item.code:item.source);
      for (const file of publicFiles) version.update(readFileSync(`public${file}`));
      const template = readFileSync('scripts/sw-template.js','utf8');
      version.update(template);
      this.emitFile({ type:'asset', fileName:'sw.js', source:template.replace('__CACHE_VERSION__',version.digest('hex').slice(0,12)).replace('__PRECACHE_FILES__',JSON.stringify(files)) });
    }
  };
}
