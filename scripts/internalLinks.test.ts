import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { parseAppHashRoute } from '../src/utils/destinationModel.ts';

test('every address of our own that is written in the code opens a page', () => {
  const broken = fs
    .readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .flatMap((file) =>
      [...fs.readFileSync(path.join('src', file), 'utf8').matchAll(/(['"`])(#\/(?:\$\{[^}]*\}|(?!\1).)*)\1/g)]
        .map((match) => match[2])
        // What fills a blank is not known here, so any text stands in for it.
        .filter((address) => !parseAppHashRoute(address.replace(/\$\{[^}]*\}/g, 'x')))
        .map((address) => `${file}: ${address}`)
    );
  assert.deepEqual(broken, []);
});
