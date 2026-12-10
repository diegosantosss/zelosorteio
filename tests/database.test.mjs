import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('campaign, approval and rejection, expiration, isolation, and authorization', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as
        'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/20261210184221_numero_da_sorte.sql', import.meta.url), 'utf8'));
    async function call(sql, params) {
      return (await db.query(sql, params)).rows[0].result;
    }
    const adminId = '44444444-4444-4444-8444-444444444444';
    const admin = (action, campaign, request = null, title = null, count = 1) =>
      call('select public.zelo_admin($1, $2, $3, $4, $5) as result', [action, campaign, request, title, count]);
    const board = () => call('select public.zelo_board() as result');
    const reserve = (campaign, number, name, code) =>
      call('select public.zelo_request($1, $2, $3, $4) as result', [campaign, number, name, code]);

    await db.query('insert into auth.users values ($1)', [adminId]);
    await db.query('insert into zelo.admins values ($1)', [adminId]);
    await db.exec('set role anon');
    assert.equal(await board(), null);
    await assert.rejects(admin('view', null), /permission denied/);
    await assert.rejects(db.query('select name from zelo.requests'), /permission denied/);
    await db.exec('set role authenticated');
    await assert.rejects(admin('view', null), /não tem acesso/);
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [adminId]);

    const { id } = await admin('create', null, null, 'Campanha teste');
    const codes = await admin('codes', id, null, null, 5);
    assert.equal(new Set(codes).size, 5);
    await db.exec('set role anon');
    const duplicateNumber = await Promise.allSettled([
      reserve(id, 1, 'Ana Teste', codes[0]),
      reserve(id, 1, 'Outra Teste', codes[1]),
    ]);
    assert.equal(duplicateNumber.filter(result => result.status === 'fulfilled').length, 1);
    const firstWon = duplicateNumber[0].status === 'fulfilled';
    const firstName = firstWon ? 'Ana Teste' : 'Outra Teste';
    const firstCode = firstWon ? codes[0] : codes[1];
    const secondCode = firstWon ? codes[1] : codes[0];
    const first = await reserve(id, 1, firstName, firstCode);
    assert.equal(first.state, 'pending');
    assert.deepEqual(await reserve(id, 1, firstName, firstCode), first);
    await assert.rejects(reserve(id, 2, firstName, firstCode), /já utilizado/);
    const second = await reserve(id, 2, 'Bia Teste', secondCode);
    const pendingBoard = await board();
    assert.deepEqual(pendingBoard, { title: 'Campanha teste', id, numbers: { 1: 'pending', 2: 'pending' } });

    await db.exec('set role authenticated');
    assert.ok((await admin('view', id)).requests.some(request => request.name === firstName));
    await admin('approve', id, first.reference);
    await admin('reject', id, second.reference);
    assert.deepEqual((await board()).numbers, { 1: 'approved' });
    await admin('release', id, first.reference);
    assert.deepEqual((await board()).numbers, {});
    await assert.rejects(reserve(id, 2, firstName, firstCode), /já utilizado/);
    const third = await reserve(id, 1, 'Cris Teste', codes[2]);
    await db.exec('reset role');
    await db.query("update zelo.requests set expires_at = now() - interval '1 second' where id = $1", [third.reference]);
    await db.exec('set role authenticated');
    assert.deepEqual((await board()).numbers, {});
    await assert.rejects(admin('approve', id, third.reference), /expirou/);
    assert.equal((await reserve(id, 1, 'Dani Teste', codes[3])).state, 'pending');
    const { id: next } = await admin('reset', id);
    assert.notEqual(next, id);
    assert.deepEqual((await board()).numbers, {});
    await assert.rejects(reserve(id, 3, 'Eva Teste', codes[4]), /campanha mudou/i);
    await assert.rejects(reserve(next, 3, 'Eva Teste', codes[4]), /Código inválido/);
    assert.equal((await admin('view', id)).requests.length, 4);
  } finally {
    await db.close();
  }
});
