import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { parseAppHashRoute } from '../src/utils/destinationModel.ts';

/** What fills a blank is not known here, so any real type of record, any page under About and any other text stand in for it. */
function opensPage(address: string): boolean {
  const filled = address.replace(/\$\{[^}]*archetype[^}]*\}/g, 'country').replace('#/about/${route.page}', '#/about/use-ai').replace(/\$\{[^}]*\}/g, 'x');
  const route = parseAppHashRoute(filled);
  return route !== null && route.kind !== 'not-found';
}

test('every address of our own that is written in the code opens a page', () => {
  const broken = fs
    .readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .flatMap((file) =>
      [...fs.readFileSync(path.join('src', file), 'utf8').matchAll(/(['"`])(#\/(?:\$\{[^}]*\}|(?!\1).)*)\1/g)]
        .map((match) => match[2])
        // Comments write a pattern as `#/...` or with a <name> in it.
        .filter((address) => !/\.\.\.|<|^#\/not-found$/.test(address) && !opensPage(address))
        .map((address) => `${file}: ${address}`)
    );
  assert.deepEqual(broken, []);
  assert.equal(opensPage('#/sources/${guide.id}'), false);
});
