import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { db, errorMessage, formatNumber, rpc } from './api';

const invite = new URLSearchParams(location.hash.slice(1)).get('type') === 'invite';

type Campaign = { id: string; title: string; active: boolean; created_at: string };
type State = 'pending' | 'approved' | 'rejected' | 'released' | 'expired';
type Request = { id: string; name: string; number: number; state: State; created_at: string };
type Overview = { campaigns: Campaign[]; activeId: string | null; requests: Request[] };
const status: Record<State, string> = {
  pending: 'Pendente', approved: 'Confirmado', rejected: 'Rejeitado', released: 'Liberado', expired: 'Expirado',
};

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
  const [campaign, setCampaign] = useState('');
  const [codes, setCodes] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      try {
        const data = await rpc<Overview>('zelo_admin', { p_action: 'view', p_campaign: campaign || null });
        if (alive) setOverview(data);
      } catch (failure) {
        if (alive) setError(errorMessage(failure));
      }
    };
    void refresh();
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 15000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [campaign]);

  async function action(name: string, values: Record<string, unknown> = {}) {
    if (!overview || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await rpc<unknown>('zelo_admin', { p_action: name, p_campaign: overview.activeId, ...values });
      if (name === 'codes') setCodes(result as string[]);
      if (name === 'create' || name === 'reset') {
        setCodes([]);
        setCampaign('');
      }
      setOverview(await rpc<Overview>('zelo_admin', {
        p_action: 'view', p_campaign: name === 'create' || name === 'reset' ? null : campaign || null,
      }));
      setNotice(name === 'codes' ? 'Códigos gerados.' : 'Alteração salva.');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void action('codes', { p_count: Number(form.get('count')) });
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!overview?.activeId || window.confirm('Encerrar a campanha atual e abrir uma nova?')) {
      void action('create', { p_title: String(form.get('title')) });
    }
  }

  const current = !!overview?.activeId && (!campaign || campaign === overview.activeId);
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
      <section className="card"><h2>Campanhas</h2>
        <form className="inline" onSubmit={create}>
          <label>Nome da nova campanha<input name="title" placeholder="Ex. Sorteio de dezembro" required maxLength={80} /></label>
          <button disabled={busy}>Criar campanha</button>
        </form>
        {overview.activeId && <button className="secondary" disabled={busy}
          onClick={() => { if (window.confirm('Reiniciar a campanha com todos os números livres? O histórico ficará arquivado.')) void action('reset'); }}>
          Reiniciar campanha atual
        </button>}
      </section>
      {overview.activeId && <section className="card"><h2>Códigos de autorização</h2>
        <p>Envie um código por participação. Cada código vale por sete dias e aceita uma única solicitação.</p>
        <form className="inline" onSubmit={generate}>
          <label>Quantidade<input type="number" name="count" min={1} max={25} required defaultValue={1} /></label>
          <button disabled={busy}>Gerar códigos</button>
        </form>
        {codes.length > 0 && <div className="codes"><p>Copie os códigos antes de sair do painel.</p>
          {codes.map(code => <code key={code}>{code}</code>)}
          <button className="secondary" onClick={async () => {
            try { await navigator.clipboard.writeText(codes.join('\n')); setNotice('Códigos copiados.'); }
            catch { setError('Selecione e copie os códigos manualmente.'); }
          }}>Copiar códigos</button>
        </div>}
      </section>}
      <section className="card"><h2>Solicitações</h2>
        <div className="inline">
          <label>Campanha<select value={campaign} disabled={busy} onChange={event => {
            setOverview({ ...overview, requests: [] });
            setCampaign(event.target.value);
          }}>
            <option value="">Campanha atual</option>
            {overview.campaigns.map(item => <option key={item.id} value={item.id}>{item.title} · {new Date(item.created_at).toLocaleString('pt-BR')}</option>)}
          </select></label>
          <label>Buscar<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Nome, número ou protocolo" /></label>
        </div>
        {current && <p className="campaign">{pending} {pending === 1 ? 'solicitação pendente' : 'solicitações pendentes'}</p>}
        {matches.length === 0 && <p>Nenhuma solicitação encontrada.</p>}
        <ul className="requests">{matches.map(request => <li key={request.id}>
          <div><strong>{formatNumber(request.number)} · {request.name}</strong>
            <span>{status[request.state]} · {new Date(request.created_at).toLocaleString('pt-BR')}</span>
            <small>{request.id}</small>
          </div>
          {current && request.state === 'pending' && <div className="actions">
            <button disabled={busy} onClick={() => void action('approve', { p_request: request.id })}>Aprovar</button>
            <button className="secondary" disabled={busy} onClick={() => void action('reject', { p_request: request.id })}>Rejeitar</button>
          </div>}
          {current && request.state === 'approved' && <button className="secondary" disabled={busy}
            onClick={() => { if (window.confirm('Liberar o número para outra pessoa?')) void action('release', { p_request: request.id }); }}>Liberar número</button>}
        </li>)}</ul>
      </section>
    </div>}
  </>;
}
