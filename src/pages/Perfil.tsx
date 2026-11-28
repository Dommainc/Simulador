import { useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { AlterarSenha } from '@/components/perfil/AlterarSenha';

function iniciais(nome: string): string {
  return nome
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

const Perfil = () => {
  const navigate = useNavigate();
  const { profile, perfilNome, signOut } = useAuth();
  const nomeDoPerfil = perfilNome ?? 'Sem perfil de acesso';
  const nome = profile?.full_name || 'Usuário';

  const sair = async () => {
    await signOut();
    navigate('/login');
  };

  const info = [
    { l: 'E-mail', v: profile?.email || '—' },
    { l: 'Telefone', v: profile?.phone || 'Não informado' },
    { l: 'Nível de acesso', v: nomeDoPerfil },
  ];

  return (
    <section className="mx-auto max-w-[760px] animate-fade-in">
      <div className="text-[13px] font-medium text-[#5a6f92]">Conta</div>
      <h1 className="mb-6 mt-1 text-[28px] font-bold leading-[1.15] tracking-[-0.02em] text-[#14223d]">Meu perfil</h1>

      <div className="flex items-center gap-5 rounded-[18px] border border-[#d6e3f5] bg-white px-7 py-6">
        <div className="grid h-[72px] w-[72px] flex-none place-items-center rounded-full bg-gradient-to-br from-[#2c5fb3] to-[#3b7ae0] text-[24px] font-bold text-white">
          {iniciais(nome) || 'U'}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[22px] font-bold tracking-[-0.01em] text-[#14223d]">{nome}</div>
          <div className="mt-0.5 font-medium text-[#44587c]">{nomeDoPerfil}</div>
        </div>
        <span className="flex-none rounded-full bg-[#e3f6ec] px-3 py-1 text-[12.5px] font-semibold text-[#0f6b43]">Conta ativa</span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        {info.map((i) => (
          <div key={i.l} className="rounded-2xl border border-[#d6e3f5] bg-white px-5 py-4">
            <div className="text-[12.5px] font-medium text-[#5a6f92]">{i.l}</div>
            <div className="mt-1 break-words font-semibold text-[#14223d]">{i.v}</div>
          </div>
        ))}
      </div>

      <AlterarSenha />

      <button
        type="button"
        onClick={sair}
        className="mt-6 flex h-11 items-center gap-2 rounded-[12px] border border-[#d6e3f5] bg-white px-5 text-[14px] font-semibold text-[#44587c] hover:border-[#f0b9b4] hover:bg-[#fdf3f2] hover:text-[#b42318]"
      >
        <LogOut className="h-4 w-4" />
        Sair da conta
      </button>
    </section>
  );
};

export default Perfil;
