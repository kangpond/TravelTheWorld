import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const m = await import(pathToFileURL(path.resolve(process.argv[2])).href);
for (const [k, v] of Object.entries(m)) writeFileSync(`_${k}.mjs`, 'export default ' + JSON.stringify(v) + ';\n');
