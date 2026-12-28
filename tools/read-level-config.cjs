const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

/** Dependency-free structural reader for repository-owned level configs. */
function readLevelConfig(filename) {
  const source = fs.readFileSync(filename, 'utf8');
  const literal = /export const config = (\{[\s\S]*\}) as const satisfies LevelDesignConfig\s*$/.exec(source);
  if (!literal) throw Error(`Missing level config: ${filename}`);
  try { return JSON.parse(literal[1]); } catch { /* Class 2 contract-backed object literal. */ }
  const repo = path.resolve(__dirname, '..');
  const expectedConfig = path.join(repo, 'client/features/lessons/grades/class-02/level-01/config.ts');
  if (path.resolve(filename) !== expectedConfig) throw Error(`Non-JSON config outside Class 2: ${filename}`);
  const imported = /^import draftContract from ['"]([^'"]+\.json)['"]\s*$/m.exec(source);
  const expectedContract = path.join(repo, 'artifacts/class2-education-quality/g02-l01-contract-draft.json');
  if (!imported || path.resolve(path.dirname(filename), imported[1]) !== expectedContract) {
    throw Error('Unexpected Class 2 contract import');
  }
  // Evaluate only the repository-owned object literal, not its module imports.
  // The structural CI job deliberately does not install client dependencies.
  const contractJSON = fs.readFileSync(expectedContract, 'utf8');
  JSON.parse(contractJSON);
  const context = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false } });
  const config = vm.runInContext(
    `const draftContract = JSON.parse(${JSON.stringify(contractJSON)});\n(${literal[1]})`,
    context, { timeout: 1000, filename }
  );
  return JSON.parse(JSON.stringify(config));
}
module.exports = { readLevelConfig };
