// Optional interoperability probe. Installs nothing and changes no vault files.
// node scripts/check-argument-argdown.mjs /absolute/path/to/@argdown/core/dist/index.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
if (!process.argv[2]) throw new Error('Provide the explicit path to @argdown/core 2.0.1/dist/index.js.');
const modulePath = resolve(process.argv[2]);
const pkg = JSON.parse(await readFile(resolve(dirname(modulePath), '../package.json'), 'utf8'));
assert.equal(pkg.name, '@argdown/core');
assert.equal(pkg.version, '2.0.1');
const { ArgdownApplication, ParserPlugin, ModelPlugin } = await import(pathToFileURL(modulePath).href);

// Compile the actual experimental adapter in memory; Obsidian is replaced only
// at its import boundary, just as in the repository's Vitest configuration.
const bundled = await build({
  absWorkingDir: root,
  stdin: { contents: [
    'export { readWorkshop } from "./src/experimental/argument-workshop/codec";',
    'export { assertedCore } from "./src/experimental/argument-workshop/projection";',
    'export { exportArgdownSample } from "./src/experimental/argument-workshop/argdown";',
  ].join('\n'), resolveDir: root, loader: 'ts' },
  alias: { obsidian: resolve(root, 'tests/obsidian-mock.ts') },
  bundle: true, write: false, format: 'esm', platform: 'node', target: 'node18',
});
const adapter = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`);
const source = await readFile(resolve(root, 'docs/argument-workshop/example.md'), 'utf8');
const nativeSource = await readFile(resolve(root, 'docs/argument-workshop/example.argdown'), 'utf8');
const sample = adapter.exportArgdownSample(source);
assert.equal(sample.text, nativeSource);
const doc = adapter.readWorkshop(source);
const core = adapter.assertedCore(doc);
const application = new ArgdownApplication();
application.addPlugin(new ParserPlugin(), 'parse');
application.addPlugin(new ModelPlugin(), 'model');
const response = application.run({ process: ['parse', 'model'], input: nativeSource });
assert.deepEqual(response.lexerErrors, []);
assert.deepEqual(response.parserErrors, []);

const expectedStatements = core.statements.filter(statement => !doc.definitions.get(statement.id).properties.draft);
assert.deepEqual(Object.keys(response.statements).sort(), expectedStatements.map(statement => statement.id).sort());
for (const statement of expectedStatements) {
  assert.equal(response.statements[statement.id].members.find(member => !member.isReference).text, statement.text);
}
const expectedArgument = core.arguments.find(argument => argument.id === 'zugang');
const expectedInference = core.inferences.find(inference => inference.id === expectedArgument.inferences[0]);
const pcs = response.arguments['zugang'].pcs;
assert.deepEqual(pcs.filter(statement => statement.role === 'premise').map(statement => statement.title), expectedInference.premises);
assert.deepEqual(pcs.filter(statement => statement.role === 'main-conclusion').map(statement => statement.title), [expectedInference.conclusion]);

const relations = response.relations.map(relation => ({
  kind: relation.relationType, source: relation.from?.title, target: relation.to?.title,
}));
// Record the actual discrepancy instead of treating parsing as losslessness.
assert.deepEqual(relations, [{ kind: 'attack', source: 'personal', target: 'sonntag' }]);
const missingRelations = core.relations.filter(relation => !relations.some(parsed =>
  parsed.kind === relation.kind && parsed.source === relation.source && parsed.target === relation.target));
assert.deepEqual(missingRelations.map(relation => relation.id), ['r-zugang-support-sonntag']);
console.log(JSON.stringify({
  parser: '@argdown/core@2.0.1',
  profile: 'plain inline statements; unique titles; one inference; support/attack relation trees',
  lexerErrors: 0, parserErrors: 0,
  statements: expectedStatements,
  pcs: pcs.map(statement => ({ entity: statement.title, role: statement.role })),
  expectedAssertedRelations: core.relations,
  actualModelRelations: relations,
  missingAssertedRelations: missingRelations,
  sourceOmissions: sample.omissions,
  conclusion: 'Syntax and the one-step PCS match. The full asserted model does not round-trip through 2.x.',
}, null, 2));
