import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Lock, CheckCircle } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import dommaLogo from '@/assets/domma-logo.png';

const ResetPassword = () => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isValidSession, setIsValidSession] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    let resolved = false;

    // Listen for the PASSWORD_RECOVERY event from Supabase
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (event === 'PASSWORD_RECOVERY' && session) {
          resolved = true;
          setIsValidSession(true);
          setIsChecking(false);
        } else if (event === 'SIGNED_IN' && session) {
          // Recovery tokens also trigger SIGNED_IN — check URL hash for type=recovery
          const hash = window.location.hash;
          if (hash.includes('type=recovery')) {
            resolved = true;
            setIsValidSession(true);
            setIsChecking(false);
          }
        }
      }
    );

    // Check if there's already a session (user may have been redirected with tokens in hash)
    const hash = window.location.hash;
    const hasRecoveryHash = hash.includes('type=recovery') || hash.includes('access_token');

    // Give Supabase client time to process hash fragments before checking session
    const timeout = setTimeout(async () => {
      if (resolved) return;
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        setIsValidSession(true);
      }
      setIsChecking(false);
    }, hasRecoveryHash ? 2000 : 500);

    return () => {
      subscription.unsubscribe();
      clearTimeout(timeout);
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (password !== confirmPassword) {
      toast({ variant: 'destructive', title: 'Erro', description: 'As senhas não coincidem.' });
      return;
    }

    if (password.length < 6) {
      toast({ variant: 'destructive', title: 'Erro', description: 'A senha deve ter no mínimo 6 caracteres.' });
      return;
    }

    setIsLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        toast({ variant: 'destructive', title: 'Erro', description: error.message || 'Não foi possível atualizar a senha.' });
      } else {
        toast({ title: 'Senha atualizada!', description: 'Sua senha foi alterada com sucesso.' });
        await supabase.auth.signOut();
        setTimeout(() => navigate('/login'), 1500);
      }
    } catch {
      toast({ variant: 'destructive', title: 'Erro', description: 'Ocorreu um erro inesperado.' });
    } finally {
      setIsLoading(false);
    }
  };

  if (isChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!isValidSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <div className="w-full max-w-sm text-center space-y-4">
          <div className="flex justify-center mb-6">
            <div className="rounded-2xl p-3 bg-primary shadow-lg">
              <img src={dommaLogo} alt="Domma" className="h-14 w-auto object-contain" />
            </div>
          </div>
          <h2 className="text-xl font-bold text-foreground">Link inválido ou expirado</h2>
          <p className="text-sm text-muted-foreground">
            O link de recuperação de senha é inválido ou já foi utilizado. Solicite um novo na tela de login.
          </p>
          <Button onClick={() => navigate('/login')} className="w-full">
            Voltar ao Login
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-6">
      <div className="w-full max-w-sm">
        <div className="flex justify-center mb-8">
          <div className="rounded-2xl p-3 bg-primary shadow-lg">
            <img src={dommaLogo} alt="Domma" className="h-14 w-auto object-contain" />
          </div>
        </div>

        <div className="text-center mb-8">
          {/* Mesma página serve o primeiro acesso e a redefinição — "definir"
              é a palavra que funciona nos dois casos, sem supor qual é. */}
          <h2 className="text-xl font-bold text-foreground">Defina sua senha</h2>
          <p className="text-sm text-muted-foreground mt-1">Para acessar o Simulador Domma</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="password" className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Senha *
            </Label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/60" />
              <Input
                id="password"
                type="password"
                placeholder="Mínimo 6 caracteres"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pl-10 h-11 bg-muted/30 border-border/60 focus:bg-background transition-colors"
                required
                minLength={6}
                disabled={isLoading}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="confirm-password" className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Confirmar Senha *
            </Label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/60" />
              <Input
                id="confirm-password"
                type="password"
                placeholder="Repita a senha"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="pl-10 h-11 bg-muted/30 border-border/60 focus:bg-background transition-colors"
                required
                minLength={6}
                disabled={isLoading}
              />
            </div>
          </div>

          <Button type="submit" className="w-full h-11 font-semibold text-sm gap-2" disabled={isLoading}>
            {isLoading ? (
              <><Loader2 className="h-4 w-4 animate-spin" />Salvando...</>
            ) : (
              <><CheckCircle className="h-4 w-4" />Salvar e acessar</>
            )}
          </Button>
        </form>

        <div className="mt-10 text-center">
          <p className="text-[11px] text-muted-foreground/60">
            © {new Date().getFullYear()} Domma Incorporações Imobiliárias
          </p>
        </div>
      </div>
    </div>
  );
};

export default ResetPassword;
