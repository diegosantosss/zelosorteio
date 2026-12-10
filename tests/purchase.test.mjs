import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('public purchase reaches the admin, and deleting a campaign clears its data', async () => {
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
    for (const file of ['20261210184221_numero_da_sorte', '20261210190422_solicitacao_sem_codigo', '20261210192000_desfazer_aprovacao']) {
      await db.exec(await readFile(new URL(`../supabase/migrations/${file}.sql`, import.meta.url), 'utf8'));
    }
    const id = '44444444-4444-4444-8444-444444444444';
    await db.query('insert into auth.users values ($1)', [id]);
    await db.query('insert into zelo.admins values ($1)', [id]);

    const row = async (sql, args) => (await db.query(sql, args)).rows[0].result;
    const manage = (action, campaign = null, request = null, title = null) =>
      row('select zelo_manage_campaign($1,$2,$3,$4) as result', [action, campaign, request, title]);
    const board = () => row('select zelo_board() as result');
    const send = (campaign, name, purchase) =>
      row('select zelo_submit_purchase($1,42,$2,$3) as result', [campaign, name, purchase]);

    await db.exec('set role authenticated');
    await assert.rejects(manage('view'), /não tem acesso/);
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    await manage('create', null, null, 'Primeiro sorteio');
    const campaign = (await board()).id;
    await assert.rejects(manage('create', campaign, null, 'Duplicado'), /Apague/);
    await db.exec('set role anon');
    await assert.rejects(manage('view'), /permission denied/);
    await assert.rejects(send(campaign, 'Ana Teste', ' '), /Confira/);
    const { reference } = await send(campaign, 'Ana Teste', '   Uma blusa   e uma bolsa  ');
    await assert.rejects(send(campaign, 'Bia Teste', 'Sapato'), /aguardando aprovação/);
    assert.deepEqual(await board(), { id: campaign, title: 'Primeiro sorteio', numbers: { 42: 'pending' } });

    await db.exec('set role authenticated');
    const [request] = (await manage('view')).requests;
    assert.equal(request.name, 'Ana Teste');
    assert.equal(request.purchase, 'Uma blusa e uma bolsa');
    await manage('reject', campaign, reference);
    const next = await send(campaign, 'Bia Teste', 'Sapato');
    await manage('approve', campaign, next.reference);
    assert.deepEqual((await board()).numbers, { 42: 'approved' });
    await assert.rejects(send(campaign, 'Cris Teste', 'Casaco'), /já foi confirmado/);
    await manage('undo_approval', campaign, next.reference);
    assert.deepEqual((await board()).numbers, { 42: 'pending' });
    assert.equal((await manage('view')).requests[0].name, 'Bia Teste');
    await manage('approve', campaign, next.reference);
    await manage('delete', campaign);
    assert.equal(await board(), null);
    await db.exec('reset role');
    assert.equal(await row('select count(*)::int as result from zelo.requests'), 0);
    await db.exec('set role authenticated');
    await manage('create', null, null, 'Novo sorteio');
    assert.deepEqual((await board()).numbers, {});
    await assert.rejects(send(campaign, 'Cris Teste', 'Casaco'), /campanha mudou/i);
  } finally {
    await db.close();
  }
});
