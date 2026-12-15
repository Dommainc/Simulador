import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from 'lucide-react';
import { SENHA_MINIMA, traduzirErroSenha, validarTrocaSenha } from '@/lib/trocaSenha';

const VAZIO = { atual: '', nova: '', confirmacao: '' };

/**
 * Troca de senha em Meu perfil. Confere a senha atual (entrando de novo com ela)
 * antes de gravar a nova: quem pegar o computador com a sessão aberta não troca
 * a senha sem saber a atual.
 */
export function AlterarSenha() {
  const { profile, user } = useAuth();
  const { toast } = useToast();
  const [campos, setCampos] = useState(VAZIO);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const mudar = (campo: keyof typeof VAZIO) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setCampos((c) => ({ ...c, [campo]: e.target.value }));
    setErro(null);
  };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    const problema = validarTrocaSenha(campos);
    if (problema) { setErro(problema); return; }
    const email = profile?.email || user?.email;
    if (!email) { setErro('Não foi possível identificar o seu e-mail. Entre novamente.'); return; }

    setSalvando(true);
    try {
      const { error: erroAtual } = await supabase.auth.signInWithPassword({ email, password: campos.atual });
      if (erroAtual) { setErro('Senha atual incorreta.'); return; }

      const { error } = await supabase.auth.updateUser({ password: campos.nova });
      if (error) { setErro(traduzirErroSenha(error.message)); return; }

      setCampos(VAZIO);
      toast({ title: 'Senha alterada', description: 'Use a nova senha no próximo acesso.' });
    } catch {
      setErro('Não foi possível alterar a senha. Tente novamente.');
    } finally {
      setSalvando(false);
    }
  };

  const campo = (id: keyof typeof VAZIO, rotulo: string, autoComplete: string) => (
    <label className="block">
      <span className="text-[13px] font-bold text-[#74849c]">{rotulo}</span>
      <input
        type="password"
        value={campos[id]}
        onChange={mudar(id)}
        autoComplete={autoComplete}
        disabled={salvando}
        className="mt-1 h-12 w-full rounded-[10px] border border-[#e6ecf5] px-4 text-[#0d1b33] outline-none focus:border-[#2c4f9e] disabled:opacity-60"
      />
    </label>
  );

  return (
    <form onSubmit={salvar} className="mt-4 rounded-xl border border-[#e6ecf5] px-[22px] py-[20px]">
      <div className="font-bold text-[#0d1b33]">Alterar senha</div>
      <div className="mb-4 text-[13px] text-[#74849c]">A nova senha precisa ter pelo menos {SENHA_MINIMA} caracteres.</div>
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        {campo('atual', 'Senha atual', 'current-password')}
        {campo('nova', 'Nova senha', 'new-password')}
        {campo('confirmacao', 'Confirmar nova senha', 'new-password')}
      </div>
      {erro && <p role="alert" className="mt-3 text-sm font-semibold text-[#b42323]">{erro}</p>}
      <button
        type="submit"
        disabled={salvando}
        className="mt-4 flex items-center gap-2 rounded-[10px] bg-[#2c4f9e] px-[26px] py-3 font-bold text-white hover:bg-[#213f7f] disabled:opacity-60"
      >
        {salvando && <Loader2 className="h-4 w-4 animate-spin" />}
        Alterar senha
      </button>
    </form>
  );
}
