import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Mail, Lock, ArrowLeft, Building2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import dommaLogo from '@/assets/domma-logo.png';
import loginBg from '@/assets/login-bg.png';

const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [isResetting, setIsResetting] = useState(false);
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
    <div className="min-h-screen flex">
      {/* Left panel - branding */}
      <div className="hidden lg:flex lg:w-[45%] relative overflow-hidden items-center justify-center">
        {/* Background image */}
        <img
          src={loginBg}
          alt=""
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        {/* Overlay for readability */}
        <div className="absolute inset-0 bg-black/30" />

        <div className="relative z-10 px-12 text-center w-full flex flex-col items-center justify-between h-full py-16">
          <div className="mt-8 text-center">
            <h1 className="text-3xl font-bold text-white tracking-tight drop-shadow-lg">
              Simulador de Pagamento
            </h1>
            <p className="text-white/70 text-sm mt-3 max-w-xs mx-auto leading-relaxed drop-shadow">
              Plataforma integrada para simulação de fluxo de pagamento e aprovação de propostas imobiliárias.
            </p>
          </div>
          <div className="mb-24 flex items-center justify-center gap-6 text-white/60 text-xs">
            <span>Simulação</span>
            <span className="w-1 h-1 rounded-full bg-white/40" />
            <span>Fluxo de Pagamento</span>
            <span className="w-1 h-1 rounded-full bg-white/40" />
            <span>Propostas</span>
          </div>
        </div>
      </div>

      {/* Right panel - form */}
      <div className="flex-1 flex items-center justify-center bg-background p-6 sm:p-12">
        <div className="w-full max-w-sm">
          {/* Logo */}
          <div className="flex justify-center mb-8">
            <div className="rounded-2xl p-3 bg-primary shadow-lg">
              <img src={dommaLogo} alt="Domma Incorporações" className="h-14 w-auto object-contain" />
            </div>
          </div>

          {/* Title (mobile-only since desktop has left panel) */}
          <div className="text-center mb-8 lg:mb-6">
            <h2 className="text-xl font-bold text-foreground lg:hidden">Simulador de Pagamento</h2>
            <p className="text-sm text-muted-foreground mt-1">
              {isForgotPassword ? 'Recupere sua senha' : 'Acesse sua conta para continuar'}
            </p>
          </div>

          {isForgotPassword ? (
            <form onSubmit={handleResetPassword} className="space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor="reset-email" className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  E-mail cadastrado
                </Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/60" />
                  <Input id="reset-email" type="email" placeholder="seu@email.com" value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)} className="pl-10 h-11 bg-muted/30 border-border/60 focus:bg-background transition-colors" required disabled={isResetting} />
                </div>
              </div>
              <Button type="submit" className="w-full h-11 font-semibold text-sm" disabled={isResetting}>
                {isResetting ? (<><Loader2 className="mr-2 h-4 w-4 animate-spin" />Enviando...</>) : 'Enviar E-mail de Recuperação'}
              </Button>
              <Button type="button" variant="ghost" className="w-full gap-2 text-sm" onClick={() => { setIsForgotPassword(false); setResetEmail(''); }}>
                <ArrowLeft className="h-4 w-4" />Voltar ao login
              </Button>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  E-mail
                </Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/60" />
                  <Input id="email" type="email" placeholder="seu@email.com" value={email}
                    onChange={(e) => setEmail(e.target.value)} className="pl-10 h-11 bg-muted/30 border-border/60 focus:bg-background transition-colors" required disabled={isLoading} />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password" className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Senha
                </Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/60" />
                  <Input id="password" type="password" placeholder="••••••••" value={password}
                    onChange={(e) => setPassword(e.target.value)} className="pl-10 h-11 bg-muted/30 border-border/60 focus:bg-background transition-colors" required disabled={isLoading} />
                </div>
              </div>

              <Button type="submit" className="w-full h-11 font-semibold text-sm" disabled={isLoading}>
                {isLoading ? (<><Loader2 className="mr-2 h-4 w-4 animate-spin" />Acessando...</>) : 'Acessar'}
              </Button>

              <div className="text-center">
                <button type="button" onClick={() => setIsForgotPassword(true)}
                  className="text-xs text-muted-foreground hover:text-primary transition-colors">
                  Esqueci minha senha
                </button>
              </div>
            </form>
          )}

          <div className="mt-10 text-center">
            <p className="text-[11px] text-muted-foreground/60">
              © {new Date().getFullYear()} Domma Incorporações Imobiliárias
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;
