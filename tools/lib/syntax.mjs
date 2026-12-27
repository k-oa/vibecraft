// Parse without executing browser, worker or server code. Check static import boundaries.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

let failures = 0;
for (const file of process.argv.slice(2)) {
  try {
    const source = fs.readFileSync(file, 'utf8').replace(/^#!.*/, '');
    const module = new vm.SourceTextModule(source, { identifier: file });
    const layer = file.split('/')[0];
    for (const specifier of module.dependencySpecifiers) {
      if (!specifier.startsWith('.')) continue;
      const target = path.posix.join(path.posix.dirname(file), specifier);
      if (!fs.existsSync(target)) throw new Error(file + ' imports missing file ' + target);
      const other = target.split('/')[0];
      if (layer === 'shared' && other !== 'shared' ||
          layer === 'client' && other === 'server' ||
          layer === 'server' && other === 'client') {
        throw new Error(file + ' crosses an engine boundary via ' + target);
      }
    }
  } catch (error) {
    failures++;
    console.log((error.stack || String(error)).split('\n').slice(0, 5).join('\n'));
  }
}
process.exitCode = failures ? 1 : 0;
