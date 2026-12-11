import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const db = url && key ? createClient(url, key) : null;

export const formatNumber = (number: number) => String(number).padStart(2, '0');
export const image = (name: string) => import.meta.env.BASE_URL + name;
export const website = import.meta.env.BASE_URL;

export function whatsapp(name: string, number: number, reference: string) {
  const phone = import.meta.env.VITE_WHATSAPP_NUMBER;
  if (!phone || !/^\d{10,15}$/.test(phone)) return null;
  const message = `Oi, equipe da Zêlo Desapego! Aqui é ${name}. Solicitei o número ${formatNumber(number)} no Zêlo Número da Sorte. Meu protocolo é ${reference}.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  if (!db) throw new Error('O sorteio está em configuração.');
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(error.code === 'P0001' || error.code === '42501'
    ? error.message : 'Não foi possível conectar. Tente novamente.');
  return data as T;
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Não foi possível concluir.';
}
