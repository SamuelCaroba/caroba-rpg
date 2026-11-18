import { createHash } from 'node:crypto';
import { cpSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const assets=readdirSync(join(root,'dist','assets')).map(name=>`/assets/${name}`);
const diceRoot=join(root,'..','dice','dist');
cpSync(diceRoot,join(root,'dist','dice'),{recursive:true,force:true});
const diceAssets=readdirSync(join(diceRoot,'assets')).map(name=>`/dice/assets/${name}`);
const shell=['/','/index.html',...assets,'/dice/','/dice/index.html',...diceAssets];
const presetRoot=join(root,'dist','presets','maps');
const presetFiles=readdirSync(presetRoot).filter(name=>name.endsWith('.png')).sort();
const versionHash=createHash('sha256').update(shell.join('|'));
for(const name of presetFiles)versionHash.update(name).update(readFileSync(join(presetRoot,name)));
const version=versionHash.digest('hex').slice(0,12);
const template=readFileSync(join(root,'src','service-worker.template.js'),'utf8');
writeFileSync(join(root,'dist','sw.js'),template.replace('__CACHE_NAME__',`caroba-shell-${version}`).replace('__PRECACHE__',JSON.stringify(shell)));
