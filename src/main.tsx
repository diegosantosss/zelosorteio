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
        <p className="hint">Seu nome e a descrição da compra aparecem no painel da Zêlo.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button disabled={busy || !!loadError}>{busy ? 'Enviando…' : 'Enviar solicitação'}</button>
      </form>}
    </section>}
    {receipt && <div className="card receipt" role="status">
      <h2 tabIndex={-1} ref={receiptRef}>Solicitação enviada · {formatNumber(receipt.number)}</h2>
      <p>Que legal ter você no sorteio! A Zêlo Desapego já recebeu sua solicitação e tem até 24 horas para confirmar seu número.</p>
      {contact && <a className="button whatsapp" href={contact} target="_blank" rel="noopener noreferrer">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path fill="currentColor" d="M12.05 2a9.91 9.91 0 0 0-8.59 14.86L2 22l5.28-1.38A9.96 9.96 0 1 0 12.05 2Zm0 18.15a8.19 8.19 0 0 1-4.17-1.14l-.3-.18-3.13.82.83-3.05-.2-.31a8.28 8.28 0 1 1 6.97 3.86Zm4.55-6.19c-.25-.13-1.47-.73-1.7-.81-.22-.08-.39-.13-.55.13-.17.25-.64.8-.79.97-.14.16-.29.18-.54.06-.25-.13-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.39-1.72-.14-.25 0-.38.11-.51.12-.11.25-.29.37-.43.13-.15.17-.25.25-.42.09-.16.04-.31-.02-.43-.06-.13-.56-1.36-.77-1.86-.2-.49-.41-.43-.56-.44h-.48c-.17 0-.44.06-.67.31-.22.25-.87.86-.87 2.08 0 1.23.89 2.41 1.02 2.57.12.17 1.76 2.69 4.26 3.77.59.26 1.06.41 1.42.53.6.19 1.14.16 1.58.1.48-.08 1.47-.61 1.68-1.19.2-.58.2-1.08.14-1.18-.06-.11-.23-.17-.48-.3Z" />
        </svg>
        Se quiser, comente sua compra com a Zêlo no WhatsApp
      </a>}
    </div>}
  </>;
}

const isAdmin = window.location.pathname.replace(/\/$/, '') === `${website}admin`;
createRoot(document.getElementById('root')!).render(<StrictMode>
  <div className="layout">
    <header className="top"><a href={website} aria-label="Zêlo, início"><img src={image('logo.png')} alt="Zêlo" /></a>
      <span>NÚMERO DA SORTE</span>
    </header>
    <main>{isAdmin ? <Admin /> : <PublicPage />}</main>
    <footer><span>Zêlo Desapego</span><a href={isAdmin ? website : `${website}admin`}>{isAdmin ? 'Página do sorteio' : 'Painel da Zêlo'}</a></footer>
  </div>
</StrictMode>);
