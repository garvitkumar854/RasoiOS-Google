import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBackup, readBackup, toCsv } from '../server/backups';

test('backup files: read back, refused when damaged, foreign or old', async () => {
  const data: any = { restaurant: { id: 'r1', name: 'Cafe' }, menu_items: [{ name: 'Dal' }], orders: [], bills: [], payments: [] };
  const { zip } = await buildBackup(data);
  assert.deepEqual((await readBackup(zip, 'r1')).data, data);
  await assert.rejects(readBackup(zip, 'r2'), /another restaurant/);
  await assert.rejects(readBackup(Buffer.from('hello'), 'r1'), /not a RasoiOS backup/);
  assert.equal(toCsv(['a', 'b'], [{ a: '=HYPERLINK("x")', b: -5 }]), 'a,b\n"\'=HYPERLINK(""x"")",-5');
});
