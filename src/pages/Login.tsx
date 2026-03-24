import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Mail, Lock, ArrowLeft, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import dommaLogo from '@/assets/domma-logo.png';

const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const { error } = await signIn(email, password);
      if (error) {
        toast({ variant: 'destructive', title: 'Erro ao acessar', description: error.message || 'E-mail ou senha inválidos.' });
      } else {
        toast({ title: 'Bem-vindo!', description: 'Login realizado com sucesso.' });
        navigate('/dashboard');
      }
    } catch {
      toast({ variant: 'destructive', title: 'Erro', description: 'Ocorreu um erro inesperado. Tente novamente.' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetEmail.trim()) {
      toast({ variant: 'destructive', title: 'E-mail obrigatório', description: 'Informe o e-mail cadastrado para recuperar a senha.' });
      return;
    }
    setIsResetting(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(resetEmail, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) {
        toast({ variant: 'destructive', title: 'Erro', description: error.message || 'Não foi possível enviar o e-mail de recuperação.' });
      } else {
        toast({ title: 'E-mail enviado!', description: 'Verifique sua caixa de entrada para redefinir a senha.' });
        setIsForgotPassword(false);
        setResetEmail('');
      }
    } catch {
      toast({ variant: 'destructive', title: 'Erro', description: 'Ocorreu um erro inesperado. Tente novamente.' });
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div className="flex min-h-screen font-jakarta">

      {/* ══ PAINEL ESQUERDO — Formulário ══ */}
      <div className="relative flex w-full flex-col items-center justify-center bg-white px-6 lg:w-[48%] lg:px-0">

        {/* Separador lateral sutil */}
        <div className="pointer-events-none absolute right-0 top-0 hidden h-full w-px bg-gradient-to-b from-transparent via-slate-200 to-transparent lg:block" />

        <div className="w-full max-w-[370px]">

          {/* Logo */}
          <div className="mb-10 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1e3a5f] shadow-lg shadow-[#1e3a5f]/20 overflow-hidden">
              <img src={dommaLogo} alt="Domma" className="h-7 w-7 object-contain" />
            </div>
            <div className="leading-none">
              <p className="text-[15px] font-bold tracking-tight text-slate-900">Domma</p>
              <p className="text-[11px] font-medium text-slate-400">Incorporações Imobiliárias</p>
            </div>
          </div>

          {/* Formulário */}
          <div className="space-y-7">

            {/* Heading */}
            <div className="space-y-1.5">
              <h1 className="text-[22px] font-extrabold leading-tight tracking-[-0.02em] text-slate-900">
                {isForgotPassword ? 'Recuperar acesso' : 'Bem-vindo de volta'}
              </h1>
              <p className="text-[13.5px] leading-relaxed text-slate-400">
                {isForgotPassword
                  ? 'Insira seu e-mail cadastrado para receber o link de recuperação'
                  : 'Insira seus dados para acessar a plataforma'}
              </p>
            </div>

            {isForgotPassword ? (
              /* ── Formulário de recuperação ── */
              <form onSubmit={handleResetPassword} className="space-y-5">
                <div className="space-y-1.5">
                  <Label className="text-[12px] font-semibold uppercase tracking-wider text-slate-500">
                    Endereço de e-mail
                  </Label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 h-[15px] w-[15px] -translate-y-1/2 text-slate-300" />
                    <Input
                      type="email" placeholder="nome@email.com"
                      value={resetEmail} onChange={(e) => setResetEmail(e.target.value)}
                      required disabled={isResetting}
                      className="h-12 rounded-[10px] border-[1.5px] border-slate-200 bg-slate-50 pl-[43px] text-[14px] font-normal text-slate-900 placeholder:text-slate-300 focus:border-[#1e3a5f] focus:bg-white focus:ring-[3px] focus:ring-[rgba(30,58,95,0.09)] transition-all"
                    />
                  </div>
                </div>
                <Button type="submit" disabled={isResetting} className="h-12 w-full rounded-[10px] bg-[#1e3a5f] text-[13.5px] font-semibold text-white shadow-lg shadow-[#1e3a5f]/25 transition-all hover:bg-[#254878] hover:shadow-xl hover:shadow-[#1e3a5f]/30 active:scale-[0.98]">
                  {isResetting ? (
                    <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Enviando...</>
                  ) : (
                    <>Enviar link de recuperação</>
                  )}
                </Button>
                <button type="button" onClick={() => { setIsForgotPassword(false); setResetEmail(''); }}
                  className="flex w-full items-center justify-center gap-2 pt-1 text-[12.5px] font-medium text-slate-400 transition-colors hover:text-slate-700">
                  <ArrowLeft className="h-3.5 w-3.5" /> Voltar ao login
                </button>
              </form>
            ) : (
              /* ── Formulário de login ── */
              <form onSubmit={handleSubmit} className="space-y-5">
                {/* Email */}
                <div className="space-y-1.5">
                  <Label className="text-[12px] font-semibold uppercase tracking-wider text-slate-500">
                    Endereço de e-mail
                  </Label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 h-[15px] w-[15px] -translate-y-1/2 text-slate-300" />
                    <Input
                      type="email" placeholder="nome@email.com"
                      value={email} onChange={(e) => setEmail(e.target.value)}
                      required disabled={isLoading}
                      className="h-12 rounded-[10px] border-[1.5px] border-slate-200 bg-slate-50 pl-[43px] text-[14px] font-normal text-slate-900 placeholder:text-slate-300 focus:border-[#1e3a5f] focus:bg-white focus:ring-[3px] focus:ring-[rgba(30,58,95,0.09)] transition-all"
                    />
                  </div>
                </div>

                {/* Senha */}
                <div className="space-y-1.5">
                  <Label className="text-[12px] font-semibold uppercase tracking-wider text-slate-500">
                    Senha
                  </Label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 h-[15px] w-[15px] -translate-y-1/2 text-slate-300" />
                    <Input
                      type={showPassword ? 'text' : 'password'} placeholder="••••••••"
                      value={password} onChange={(e) => setPassword(e.target.value)}
                      required disabled={isLoading}
                      className="h-12 rounded-[10px] border-[1.5px] border-slate-200 bg-slate-50 pl-[43px] pr-11 text-[14px] font-normal text-slate-900 placeholder:text-slate-300 focus:border-[#1e3a5f] focus:bg-white focus:ring-[3px] focus:ring-[rgba(30,58,95,0.09)] transition-all"
                    />
                    <button type="button" onClick={() => setShowPassword(p => !p)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 transition-colors hover:text-slate-700">
                      {showPassword
                        ? <EyeOff className="h-[17px] w-[17px]" />
                        : <Eye className="h-[17px] w-[17px]" />}
                    </button>
                  </div>
                </div>

                {/* Esqueci senha */}
                <div className="flex justify-end">
                  <button type="button" onClick={() => setIsForgotPassword(true)}
                    className="text-[12.5px] font-medium text-[#1e3a5f] underline-offset-[3px] transition-colors hover:text-[#254878] hover:underline">
                    Esqueci minha senha
                  </button>
                </div>

                {/* CTA */}
                <Button type="submit" disabled={isLoading} className="group h-12 w-full rounded-[10px] bg-[#1e3a5f] text-[13.5px] font-semibold text-white shadow-lg shadow-[#1e3a5f]/25 transition-all hover:bg-[#254878] hover:shadow-xl hover:shadow-[#1e3a5f]/30 active:scale-[0.98]">
                  {isLoading ? (
                    <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Acessando...</>
                  ) : (
                    <>Entrar na plataforma <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-0.5" /></>
                  )}
                </Button>
              </form>
            )}
          </div>

          {/* Copyright — rodapé fixo */}
          <p className="mt-14 text-center text-[11px] text-slate-300">
            © {new Date().getFullYear()} Domma Incorporações Imobiliárias. Todos os direitos reservados.
          </p>

        </div>
      </div>

      {/* ══ PAINEL DIREITO — Visual navy ══ */}
      <div className="relative hidden overflow-hidden lg:flex lg:flex-1 lg:flex-col lg:items-center lg:justify-center">

        {/* Camadas de fundo */}
        <div className="absolute inset-0 bg-gradient-to-br from-[#0f2440] via-[#1a3555] to-[#0d1f38]" />

        {/* Grid de pontos blueprint */}
        <div className="absolute inset-0 opacity-[0.04]" style={{ backgroundImage: 'radial-gradient(circle, #fff 1px, transparent 1px)', backgroundSize: '24px 24px' }} />

        {/* Conteúdo */}
        <div className="relative z-10 flex max-w-md flex-col items-center px-10 text-center">

          {/* Pill de status */}
          <div className="mb-8 flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 py-1.5 text-[11.5px] font-medium text-emerald-300 backdrop-blur-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.6)]" />
            Plataforma operacional
          </div>

          {/* Ilustração SVG */}
          <div className="mb-10 w-[320px]">
            <svg viewBox="0 0 320 240" fill="none" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <linearGradient id="lgA" x1="160" y1="0" x2="160" y2="240">
                  <stop offset="0" stopColor="#1e3a5f" stopOpacity=".3" />
                  <stop offset="1" stopColor="#0f2440" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="lgB" x1="140" y1="60" x2="140" y2="200">
                  <stop offset="0" stopColor="#d4a44a" />
                  <stop offset="1" stopColor="#b8862e" />
                </linearGradient>
                <linearGradient id="lgC" x1="140" y1="60" x2="140" y2="200">
                  <stop offset="0" stopColor="#f0c760" stopOpacity=".15" />
                  <stop offset="1" stopColor="#f0c760" stopOpacity="0" />
                </linearGradient>
              </defs>
              {/* Grid blueprint */}
              <line x1="40" y1="200" x2="280" y2="200" stroke="#ffffff" strokeOpacity=".06" strokeWidth="1" />
              <line x1="40" y1="160" x2="280" y2="160" stroke="#ffffff" strokeOpacity=".04" strokeWidth=".5" strokeDasharray="4 4" />
              <line x1="40" y1="120" x2="280" y2="120" stroke="#ffffff" strokeOpacity=".04" strokeWidth=".5" strokeDasharray="4 4" />
              <line x1="40" y1="80" x2="280" y2="80" stroke="#ffffff" strokeOpacity=".04" strokeWidth=".5" strokeDasharray="4 4" />
              <line x1="140" y1="50" x2="140" y2="200" stroke="#ffffff" strokeOpacity=".03" strokeWidth=".5" strokeDasharray="4 4" />
              <line x1="200" y1="90" x2="200" y2="200" stroke="#ffffff" strokeOpacity=".03" strokeWidth=".5" strokeDasharray="4 4" />
              {/* Glow amber */}
              <ellipse cx="140" cy="200" rx="60" ry="12" fill="url(#lgC)" />
              {/* Prédio principal */}
              <rect x="115" y="70" width="50" height="130" rx="3" fill="#1c3350" stroke="#2a4a6b" strokeWidth="1" />
              <rect x="117" y="72" width="46" height="126" rx="2" fill="url(#lgA)" />
              <rect x="115" y="70" width="50" height="6" rx="2" fill="#2a4a6b" />
              <rect x="118" y="67" width="44" height="5" rx="1.5" fill="#253f5e" />
              <rect x="125" y="64" width="30" height="5" rx="1.5" fill="#1e3a5f" />
              <rect x="135" y="195" width="10" height="5" rx="0" fill="#d4a44a" opacity=".5" />
              {/* Janelas */}
              <rect x="122" y="82" width="8" height="6" rx="1" fill="#d4a44a" opacity=".7" />
              <rect x="133" y="82" width="8" height="6" rx="1" fill="#d4a44a" opacity=".4" />
              <rect x="144" y="82" width="8" height="6" rx="1" fill="#d4a44a" opacity=".6" />
              <rect x="122" y="95" width="8" height="6" rx="1" fill="#d4a44a" opacity=".3" />
              <rect x="133" y="95" width="8" height="6" rx="1" fill="#d4a44a" opacity=".8" />
              <rect x="144" y="95" width="8" height="6" rx="1" fill="#d4a44a" opacity=".5" />
              <rect x="122" y="108" width="8" height="6" rx="1" fill="#d4a44a" opacity=".6" />
              <rect x="133" y="108" width="8" height="6" rx="1" fill="#d4a44a" opacity=".3" />
              <rect x="144" y="108" width="8" height="6" rx="1" fill="#d4a44a" opacity=".7" />
              <rect x="122" y="121" width="8" height="6" rx="1" fill="#d4a44a" opacity=".4" />
              <rect x="133" y="121" width="8" height="6" rx="1" fill="#d4a44a" opacity=".6" />
              <rect x="144" y="121" width="8" height="6" rx="1" fill="#d4a44a" opacity=".5" />
              {/* Topo + antena */}
              <rect x="138" y="52" width="4" height="14" rx="1" fill="#2a4a6b" />
              <circle cx="140" cy="50" r="2.5" fill="#d4a44a" opacity=".8" />
              <circle cx="140" cy="50" r="4" fill="#d4a44a" opacity=".15" />
              {/* Porta + chão */}
              <rect x="133" y="180" width="14" height="20" rx="2" fill="#0f2440" stroke="#2a4a6b" strokeWidth=".5" />
              <line x1="80" y1="200" x2="200" y2="200" stroke="#2a4a6b" strokeWidth="1" />
              <line x1="70" y1="202" x2="210" y2="202" stroke="#ffffff" strokeOpacity=".03" strokeWidth="2" />
              {/* Prédios laterais */}
              <rect x="75" y="120" width="30" height="80" rx="2" fill="#162d48" stroke="#234060" strokeWidth=".5" />
              <rect x="80" y="128" width="6" height="5" rx="1" fill="#d4a44a" opacity=".3" />
              <rect x="89" y="128" width="6" height="5" rx="1" fill="#d4a44a" opacity=".5" />
              <rect x="80" y="140" width="6" height="5" rx="1" fill="#d4a44a" opacity=".4" />
              <rect x="89" y="140" width="6" height="5" rx="1" fill="#d4a44a" opacity=".2" />
              <rect x="175" y="100" width="35" height="100" rx="2" fill="#162d48" stroke="#234060" strokeWidth=".5" />
              <rect x="181" y="108" width="6" height="5" rx="1" fill="#d4a44a" opacity=".4" />
              <rect x="192" y="108" width="6" height="5" rx="1" fill="#d4a44a" opacity=".6" />
              <rect x="181" y="120" width="6" height="5" rx="1" fill="#d4a44a" opacity=".5" />
              <rect x="192" y="120" width="6" height="5" rx="1" fill="#d4a44a" opacity=".3" />
              {/* Card A */}
              <g style={{ animation: 'floatA 4s ease-in-out infinite' }}>
                <rect x="30" y="60" width="52" height="32" rx="6" fill="#ffffff" fillOpacity=".08" stroke="#ffffff" strokeOpacity=".1" strokeWidth=".5" />
                <rect x="37" y="68" width="20" height="3" rx="1.5" fill="#d4a44a" opacity=".6" />
                <rect x="37" y="74" width="30" height="2" rx="1" fill="#ffffff" opacity=".15" />
                <rect x="37" y="79" width="24" height="2" rx="1" fill="#ffffff" opacity=".1" />
                <circle cx="70" cy="70" r="5" fill="#d4a44a" opacity=".15" />
                <path d="M68 70 l2 2 4-4" stroke="#d4a44a" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" opacity=".6" />
              </g>
              {/* Card B */}
              <g style={{ animation: 'floatB 5s ease-in-out infinite .5s' }}>
                <rect x="230" y="70" width="56" height="36" rx="6" fill="#ffffff" fillOpacity=".08" stroke="#ffffff" strokeOpacity=".1" strokeWidth=".5" />
                <rect x="237" y="78" width="16" height="3" rx="1.5" fill="#34d399" opacity=".5" />
                <rect x="237" y="84" width="32" height="2" rx="1" fill="#ffffff" opacity=".15" />
                <rect x="237" y="89" width="26" height="2" rx="1" fill="#ffffff" opacity=".1" />
                <rect x="237" y="94" width="18" height="2" rx="1" fill="#ffffff" opacity=".08" />
                <circle cx="274" cy="82" r="5" fill="#34d399" opacity=".12" />
                <path d="M272 82h4M274 80v4" stroke="#34d399" strokeWidth="1" strokeLinecap="round" opacity=".5" />
              </g>
              {/* Card C */}
              <g style={{ animation: 'floatC 4.5s ease-in-out infinite 1s' }}>
                <rect x="220" y="155" width="50" height="30" rx="6" fill="#ffffff" fillOpacity=".08" stroke="#ffffff" strokeOpacity=".1" strokeWidth=".5" />
                <rect x="227" y="162" width="22" height="3" rx="1.5" fill="#60a5fa" opacity=".5" />
                <rect x="227" y="168" width="28" height="2" rx="1" fill="#ffffff" opacity=".15" />
                <rect x="227" y="173" width="16" height="2" rx="1" fill="#ffffff" opacity=".1" />
                <circle cx="258" cy="166" r="5" fill="#60a5fa" opacity=".12" />
                <path d="M256 166l2 2 3-3" stroke="#60a5fa" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" opacity=".5" />
              </g>
            </svg>
          </div>

          {/* Texto */}
          <div className="space-y-3">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-400/70">
              Simulador de Pagamento MCMV
            </p>
            <h2 className="text-[28px] font-extrabold leading-[1.15] tracking-[-0.02em] text-white">
              Simule. Calcule.<br />
              Feche negócios.
            </h2>
            <p className="mx-auto max-w-[320px] text-[13px] leading-relaxed text-slate-400">
              Fluxo completo de simulação imobiliária com geração de propostas e exportação em PDF.
            </p>
          </div>

          {/* Stats */}
          <div className="mt-10 flex gap-6">
            {[
              { num: '8', unit: ' etapas', label: 'Fluxo\nguiado' },
              { num: 'PDF', unit: '', label: 'Exportação\ninstantânea' },
              { num: '100', unit: '%', label: 'MCMV\nadequado' },
            ].map((s, i) => (
              <div key={i} className="flex flex-col items-center">
                <p className="text-[22px] font-extrabold text-white">
                  {s.num}<span className="text-amber-400">{s.unit}</span>
                </p>
                <p className="mt-1 whitespace-pre-line text-[10.5px] leading-tight text-slate-500">
                  {s.label}
                </p>
              </div>
            ))}
          </div>

        </div>

        {/* Animações keyframes inline */}
        <style>{`
          @keyframes floatA { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-7px)} }
          @keyframes floatB { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-5px)} }
          @keyframes floatC { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-9px)} }
        `}</style>

      </div>
    </div>
  );
};

export default Login;
