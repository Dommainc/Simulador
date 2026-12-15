/** AAAA-MM-DD → DD/MM/AAAA (para mostrar na tela). Texto inválido volta como está. */
export function formatarData(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}
