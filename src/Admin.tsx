import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { db, errorMessage, formatNumber, rpc } from './api';

const invite = new URLSearchParams(location.hash.slice(1)).get('type') === 'invite';

type Campaign = { id: string; title: string };
type Request = { id: string; name: string; purchase: string | null; number: number; state: 'pending' | 'approved' };
type Overview = { campaign: Campaign | null; requests: Request[] };

export function Admin() {
  const [session, setSession] = useState<Session | null>();
  const [recovery, setRecovery] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!db) return;
    const { data: { subscription } } = db.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && invite)) {
        setRecovery(true);
      }
      setSession(next);
    });
    return () => subscription.unsubscribe();
  }, []);

  async function authentication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db) return;
    const forms = new FormData(event.currentTarget);
    const mode = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
    const email = String(forms.get('email')).trim();
    const password = String(forms.get('password'));
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (recovery) {
        const result = await db.auth.updateUser({ password });
        if (result.error) throw result.error;
        setRecovery(false);
      } else if (mode === 'reset') {
        if (!email || !email.includes('@')) throw new Error('Informe seu e-mail.');
        const result = await db.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
        if (result.error) throw result.error;
        setNotice('Se este e-mail estiver cadastrado, você receberá um link para definir sua senha.');
      } else {
        const result = await db.auth.signInWithPassword({ email, password });
        if (result.error) throw new Error('Confira o e-mail e a senha.');
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  if (!db) return <section className="card"><h1>Painel da Verônica</h1><p>O painel está em configuração.</p></section>;
  if (session === undefined) return <p role="status">Verificando acesso…</p>;
  if (session && !recovery) return <Dashboard key={session.user.id} email={session.user.email} />;

  return <section className="card auth">
    <h1>{recovery ? 'Defina sua senha' : 'Painel da Verônica'}</h1>
    <form onSubmit={authentication}>
      {!recovery && <label>E-mail<input name="email" type="email" autoComplete="username" required /></label>}
      <label>{recovery ? 'Nova senha' : 'Senha'}<input name="password" type="password" required
        minLength={recovery ? 12 : undefined} autoComplete={recovery ? 'new-password' : 'current-password'} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <div className="actions"><button disabled={busy}>{recovery ? 'Salvar senha' : 'Entrar'}</button>
        {!recovery && <button className="secondary" disabled={busy} formNoValidate value="reset">Esqueci minha senha</button>}</div>
    </form>
  </section>;
}

function Dashboard({ email }: { email?: string }) {
  const [overview, setOverview] = useState<Overview>();
  const [confirmDelete, setConfirmDelete] = useState<string>();
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      try {
        const data = await rpc<Overview>('zelo_manage_campaign', { p_action: 'view' });
        if (alive) setOverview(data);
      } catch (failure) {
        if (alive) setError(errorMessage(failure));
      }
    };
    void refresh();
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 15000);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);

  async function action(name: string, values: Record<string, unknown> = {}) {
    if (!overview || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await rpc('zelo_manage_campaign', { p_action: name, p_campaign: overview.campaign?.id ?? null, ...values });
      setConfirmDelete(undefined);
      setOverview(await rpc<Overview>('zelo_manage_campaign', { p_action: 'view' }));
      setNotice(name === 'delete' ? 'Campanha apagada. Você já pode criar outra.'
        : name === 'create' ? 'Campanha criada.' : 'Alteração salva.');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void action('create', { p_title: String(form.get('title')) });
  }

  const pending = overview?.requests.filter(request => request.state === 'pending').length ?? 0;
  const matches = overview?.requests.filter(request =>
    request.name.toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR')) ||
    formatNumber(request.number).includes(query.trim()) || request.id.includes(query.trim())) ?? [];

  return <>
    <div className="admin-heading"><div><h1>Painel da Verônica</h1><p>{email}</p></div>
      <button className="secondary" onClick={() => void db?.auth.signOut()}>Sair</button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!overview && !error && <p role="status">Carregando painel…</p>}
    {overview && <div className="admin">
      <section className="card"><h2>Campanha</h2>
        {overview.campaign ? <div className="campaign-controls">
          <p className="campaign">{overview.campaign.title}</p>
          <button className="secondary" disabled={busy} onClick={() => setConfirmDelete(overview.campaign?.id)}>Apagar campanha</button>
          {confirmDelete === overview.campaign.id && <div className="delete-confirm">
            <p>Todos os nomes, compras e números desta campanha serão apagados definitivamente.</p>
            <div className="actions">
              <button disabled={busy} onClick={() => void action('delete', { p_campaign: confirmDelete })}>Confirmar exclusão</button>
              <button className="secondary" disabled={busy} onClick={() => setConfirmDelete(undefined)}>Cancelar</button>
            </div>
          </div>}
        </div> : <form className="inline" onSubmit={create}>
          <label>Nome da nova campanha<input name="title" placeholder="Ex. Sorteio de dezembro" required maxLength={80} /></label>
          <button disabled={busy}>Criar campanha</button>
        </form>}
      </section>
      {overview.campaign && <section className="card"><h2>Solicitações</h2>
        <div className="inline">
          <label>Buscar<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Nome, número ou protocolo" /></label>
        </div>
        <p className="campaign">{pending} {pending === 1 ? 'solicitação pendente' : 'solicitações pendentes'}</p>
        {matches.length === 0 && <p>Nenhuma solicitação encontrada.</p>}
        <ul className="requests">{matches.map(request => <li key={request.id}>
          <div><strong>{formatNumber(request.number)} · {request.name}</strong>
            {request.purchase && <span>Compra informada: {request.purchase}</span>}
            <span>{request.state === 'pending' ? 'Pendente' : 'Confirmado'}</span>
            <small>{request.id}</small>
          </div>
          {request.state === 'pending' && <div className="actions">
            <button disabled={busy} onClick={() => void action('approve', { p_request: request.id })}>Aprovar</button>
            <button className="secondary" disabled={busy} onClick={() => void action('reject', { p_request: request.id })}>Rejeitar</button>
          </div>}
          {request.state === 'approved' && <div className="actions">
            <button className="secondary" disabled={busy}
              onClick={() => void action('undo_approval', { p_request: request.id })}>Desfazer aprovação</button>
            <button className="secondary" disabled={busy}
              onClick={() => { if (window.confirm('Liberar o número para outra pessoa?')) void action('release', { p_request: request.id }); }}>Liberar número</button>
          </div>}
        </li>)}</ul>
      </section>}
    </div>}
  </>;
}
