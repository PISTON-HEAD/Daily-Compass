import { existsSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import * as webpush from 'web-push';
if (!existsSync('.dev.vars')) {
  const keys = webpush.generateVAPIDKeys();
  writeFileSync('.dev.vars', `APP_PASSWORD="compass-local-only"\nVAPID_PUBLIC_KEY="${keys.publicKey}"\nVAPID_PRIVATE_KEY="${keys.privateKey}"\nVAPID_SUBJECT="mailto:local@example.com"\n`);
}
const result = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js','d1','migrations','apply','DB','--local'], { stdio:'inherit' });
if (result.status) process.exit(result.status);
console.log('Local database is ready. Default local-only passphrase: compass-local-only');
console.log('Run npm run build, then npm run server. Open http://127.0.0.1:8787');
