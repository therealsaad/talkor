const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

/** Read repository-owned config modules; runtime imports are limited to local JSON. */
function readLevelConfig(filename) {
  const source = fs.readFileSync(filename, 'utf8');
  const literal = /export const config = (\{[\s\S]*\}) as const satisfies LevelDesignConfig\s*$/.exec(source);
  if (!literal) throw Error(`Missing level config: ${filename}`);
  try { return JSON.parse(literal[1]); } catch { /* Shared contract-backed TypeScript config. */ }
  const ts = require('../client/node_modules/typescript');
  const repo = path.resolve(__dirname, '..');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const exports = {};
  vm.runInNewContext(output, { exports, require: specifier => {
    const target = path.resolve(path.dirname(filename), specifier);
    const relative = path.relative(repo, target);
    if (relative.startsWith('..') || path.isAbsolute(relative) || !target.endsWith('.json')) throw Error('Config imports must be repository JSON');
    return JSON.parse(fs.readFileSync(target, 'utf8'));
  } }, { timeout: 1000, filename });
  return exports.config;
}
module.exports = { readLevelConfig };
