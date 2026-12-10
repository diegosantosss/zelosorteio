import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Admin } from './Admin';
import { errorMessage, formatNumber, image, rpc, website, whatsapp } from './api';
import './style.css';

type Board = { id: string; title: string; numbers: Record<string, 'pending' | 'approved'> };
type Receipt = { reference: string; name: string; number: number };

function PublicPage() {
  const [board, setBoard] = useState<Board | null>();
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [selected, select] = useState<number>();
  const [pendingNotice, setPendingNotice] = useState<number>();
  const [receipt, setReceipt] = useState<Receipt>();
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const receiptRef = useRef<HTMLHeadingElement>(null);
  const pendingRef = useRef<HTMLParagraphElement>(null);

  const load = useCallback(async () => {
    try {
      setBoard(await rpc<Board | null>('zelo_board'));
      setLoadError('');
    } catch (failure) {
      setLoadError(errorMessage(failure));
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 15000);
    window.addEventListener('focus', load);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', load);
    };
  }, [load]);

  useEffect(() => {
    if (selected) {
      formRef.current?.scrollIntoView({ block: 'nearest' });
      nameRef.current?.focus({ preventScroll: true });
    }
  }, [selected]);

  useEffect(() => {
    if (receipt) receiptRef.current?.focus();
  }, [receipt]);

  useEffect(() => {
    if (pendingNotice) pendingRef.current?.focus();
  }, [pendingNotice]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!board || !selected || busy) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name')).trim().replace(/\s+/g, ' ');
    setBusy(true);
    setError('');
    try {
      const result = await rpc<Pick<Receipt, 'reference'>>('zelo_submit_purchase', {
        p_campaign: board.id, p_number: selected, p_name: name, p_purchase: String(form.get('purchase')),
      });
      setReceipt({ ...result, name, number: selected });
      select(undefined);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
      void load();
    }
  }

  const contact = receipt && whatsapp(receipt.name, receipt.number, receipt.reference);
  return <>
    <section className="hero">
      <div>
        <p className="eyebrow">ZÊLO DESAPEGO</p>
        <h1>Escolha seu <em>número.</em></h1>
        <p>Escolha um número livre, informe seu nome e conte o que você comprou no bazar.</p>
        {board && <p className="campaign">{board.title}</p>}
      </div>
      <img className="mascot" src={image('boneca.png')} alt="" />
    </section>
    {loadError && <div className="card" role="alert"><p>{loadError}</p><button onClick={load}>Tentar novamente</button></div>}
    {board === undefined && !loadError && <p role="status">Carregando números…</p>}
    {board === null && !loadError && <div className="card"><h2>Volte em breve</h2><p>Ainda não há uma campanha aberta.</p></div>}
    {receipt && <div className="card receipt" role="status">
      <h2 tabIndex={-1} ref={receiptRef}>Solicitação enviada · {formatNumber(receipt.number)}</h2>
      <p>A Verônica já recebeu sua solicitação no painel. Aguarde a confirmação em até 24 horas.</p>
      {contact && <a href={contact} target="_blank" rel="noopener noreferrer">Falar com a Verônica no WhatsApp ↗</a>}
    </div>}
    {board && <section className="card board">
      <div className="board-head">
        <div><h2>Números da sorte</h2><p>{100 - Object.keys(board.numbers).length} disponíveis</p></div>
        <div className="legend"><span>Livre</span><span>Pendente</span><span>Confirmado</span></div>
      </div>
      <div className="numbers" aria-label="Números de 01 a 100">
        {Array.from({ length: 100 }, (_, index) => {
          const number = index + 1;
          const status = board.numbers[number];
          const label = status === 'pending' ? 'pendente' : status === 'approved' ? 'confirmado' : 'livre';
          return <button key={number} type="button" className={status ?? 'available'}
            aria-label={`${formatNumber(number)}, ${label}`} aria-pressed={selected === number}
            disabled={status === 'approved' || busy || !!loadError}
            onClick={() => {
              setError('');
              setReceipt(undefined);
              if (status === 'pending') {
                select(undefined);
                setPendingNotice(number);
                pendingRef.current?.focus();
              } else {
                setPendingNotice(undefined);
                select(number);
              }
            }}>
            {formatNumber(number)}
          </button>;
        })}
      </div>
      {pendingNotice && board.numbers[pendingNotice] === 'pending' && <p className="pending-notice" role="status" tabIndex={-1} ref={pendingRef}>
        O número {formatNumber(pendingNotice)} está aguardando aprovação da Zêlo Desapego. Escolha outro número livre.
      </p>}
      {selected && <form className="choice" ref={formRef} onSubmit={submit}>
        <h2>Solicitar o número {formatNumber(selected)}</h2>
        <label>Seu nome<input ref={nameRef} name="name" autoComplete="name" required minLength={2} maxLength={100} /></label>
        <label>O que você comprou?<textarea name="purchase" placeholder="Ex. Uma blusa e uma bolsa" required minLength={2} maxLength={240} rows={2} /></label>
        <p className="hint">Seu nome e a descrição da compra aparecem no painel da Verônica.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button disabled={busy || !!loadError}>{busy ? 'Enviando…' : 'Enviar solicitação'}</button>
      </form>}
    </section>}
  </>;
}

const isAdmin = window.location.pathname.replace(/\/$/, '') === `${website}admin`;
createRoot(document.getElementById('root')!).render(<StrictMode>
  <div className="layout">
    <header className="top"><a href={website} aria-label="Zêlo, início"><img src={image('logo.png')} alt="Zêlo" /></a>
      <span>NÚMERO DA SORTE</span>
    </header>
    <main>{isAdmin ? <Admin /> : <PublicPage />}</main>
    <footer><span>Zêlo Desapego</span><a href={isAdmin ? website : `${website}admin`}>{isAdmin ? 'Página do sorteio' : 'Painel da Verônica'}</a></footer>
  </div>
</StrictMode>);
