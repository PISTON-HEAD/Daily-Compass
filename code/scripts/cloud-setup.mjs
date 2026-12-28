import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { randomBytes } from 'node:crypto';
import * as webpush from 'web-push';

const rl = createInterface({ input:process.stdin, output:process.stdout });
const wrangler = ['node_modules/wrangler/bin/wrangler.js'];
function run(args, capture=false, input) {
  const result = spawnSync(process.execPath, [...wrangler,...args], { encoding:'utf8', stdio:input ? ['pipe','inherit','inherit'] : capture ? ['inherit','pipe','inherit'] : 'inherit', input });
  if (result.error) throw result.error;
  if (result.status) throw new Error(`Wrangler ${args[0]} failed. Resolve the message above and rerun setup.`);
  return result.stdout || '';
}
try {
  console.log('\nDaily Compass — free Cloudflare setup\n');
  console.log('Use a FREE Workers account. This script does not select a paid plan or buy a domain.');
  console.log('First-time setup publishes the planner on your workers.dev address. A passphrase protects your saved routine.');
  const proceed = await rl.question('Continue with first-time setup? [y/N] ');
  if (proceed.trim().toLowerCase()!=='y') process.exit(0);
  const name = (await rl.question('App/database name [daily-compass]: ')).trim() || 'daily-compass';
  if (!/^[a-z][a-z0-9-]{2,48}$/.test(name)) throw new Error('Use 3–49 lowercase letters, numbers, or hyphens, starting with a letter.');
  const email = (await rl.question('Your email for push-provider contact (kept as a server secret): ')).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address.');
  run(['login','--scopes','account:read','user:read','workers:write','workers_scripts:write','d1:write']);
  let cfg = JSON.parse(readFileSync('wrangler.jsonc','utf8'));
  cfg.name = name;
  const listing = run(['d1','list','--json'],true);
  const databases = JSON.parse(listing.slice(listing.indexOf('['),listing.lastIndexOf(']')+1));
  let database = databases.find(db=>db.name===name);
  if (!database) {
    const output = run(['d1','create',name],true);
    const id = output.match(/"database_id"\s*:\s*"([a-f0-9-]+)"/)?.[1] || output.match(/database_id\s*=\s*"([a-f0-9-]+)"/)?.[1];
    if (!id) throw new Error('Database created, but its ID could not be read. Run setup again; it will find the database.');
    database = { uuid:id };
  }
  cfg.d1_databases[0].database_name=name; cfg.d1_databases[0].database_id=database.uuid || database.id;
  if (!cfg.d1_databases[0].database_id) throw new Error('Missing database ID. Check wrangler d1 list.');
  writeFileSync('wrangler.jsonc',JSON.stringify(cfg,null,2)+'\n');
  const secretCheck = spawnSync(process.execPath,[...wrangler,'secret','list'],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
  if (secretCheck.status === 0 && secretCheck.stdout.includes('VAPID_PRIVATE_KEY')) throw new Error('This app already has notification keys. Use npm run deploy for updates; setup will not replace live keys.');
  if (secretCheck.status !== 0 && !/10007|not found|does not exist/i.test(secretCheck.stderr + secretCheck.stdout)) throw new Error('Could not check existing server secrets. Check your Cloudflare access before rerunning setup.');
  run(['d1','migrations','apply','DB','--remote']);
  const build = spawnSync(process.execPath,['node_modules/vite/bin/vite.js','build'],{stdio:'inherit'});
  if (build.status) throw new Error('Build failed.');
  run(['deploy']);
  const keys=webpush.generateVAPIDKeys(), password=randomBytes(18).toString('base64url');
  run(['secret','bulk'],false,JSON.stringify({APP_PASSWORD:password,VAPID_PUBLIC_KEY:keys.publicKey,VAPID_PRIVATE_KEY:keys.privateKey,VAPID_SUBJECT:`mailto:${email}`}));
  console.log('\nYour planner is deployed. Save this passphrase in your password manager:');
  console.log(password);
  console.log('\nOpen the workers.dev URL printed above on your iPhone in Safari.');
  console.log('Share → Add to Home Screen → open Compass → Reminders → Enable reminders → Send a test.');
  console.log('Use npm run deploy for future updates. Commit wrangler.jsonc and schedule.json to GitHub; never commit secret files.');
} catch (e) { console.error(`\nSetup stopped: ${e.message}`); process.exitCode=1; }
finally { rl.close(); }
