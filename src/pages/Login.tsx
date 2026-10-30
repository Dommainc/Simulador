import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import fotoEmpreendimento from '@/assets/login/empreendimento.jpg';
import logoBranca from '@/assets/login/logo_branca_horizontal.png';
import simbolo from '@/assets/login/simbolo-domma.png';
import './Login.css';

type Modo = 'login' | 'reset' | 'sent';
type Status = 'idle' | 'loading' | 'success';
type CampoErro = '' | 'email' | 'pass' | 'cred' | 'reset';

const EASE = 'cubic-bezier(.16,1,.3,1)';
const MODOS: Modo[] = ['login', 'reset', 'sent'];

const emailValido = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
const reduzMovimento = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function mensagemDeLogin(error: Error): string {
  // O Supabase responde em inglês; a mensagem de conta bloqueada já vem em português.
  if (/invalid login credentials/i.test(error.message)) return 'E-mail ou senha inválidos';
  return error.message || 'E-mail ou senha inválidos';
}

const Login = () => {
  const [modo, setModo] = useState<Modo>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [erro, setErro] = useState('');
  const [campoErro, setCampoErro] = useState<CampoErro>('');
  const [erroSeq, setErroSeq] = useState(0);
  const [caps, setCaps] = useState(false);
  const [btnHover, setBtnHover] = useState(false);

  const { signIn } = useAuth();
  const navigate = useNavigate();

  const raiz = useRef<HTMLDivElement>(null);
  const anims = useRef<Animation[]>([]);
  const px = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const raf = useRef(0);
  const timerFoco = useRef<ReturnType<typeof setTimeout>>();
  const timerSucesso = useRef<ReturnType<typeof setTimeout>>();
  const anterior = useRef({ modo, showPass, caps, erroSeq, status });

  const q = (seletor: string) => Array.from(raiz.current?.querySelectorAll<HTMLElement>(seletor) ?? []);
  const animar = (el: HTMLElement | undefined, frames: Keyframe[], opts: KeyframeAnimationOptions, guardar = false) => {
    if (!el?.animate) return null;
    const a = el.animate(frames, opts);
    if (guardar) anims.current.push(a);
    return a;
  };

  // Entrada da tela + fundo que acompanha o mouse
  useEffect(() => {
    if (reduzMovimento()) return;

    const foto = animar(q('[data-enter="photo"]')[0],
      [{ opacity: 0, transform: 'scale(1.14)' }, { opacity: 1, transform: 'scale(1)' }],
      { duration: 3000, easing: EASE, fill: 'both' }, true);
    if (foto) {
      // Só começa quando a foto estiver decodificada, para a animação não engasgar.
      foto.pause();
      const iniciar = () => { if (foto.playState === 'paused') foto.play(); };
      const img = new Image();
      img.src = fotoEmpreendimento;
      (img.decode ? img.decode() : Promise.resolve()).then(iniciar, iniciar);
      setTimeout(iniciar, 3500);
    }
    q('[data-enter="logo"]').forEach((el) => animar(el,
      [{ opacity: 0, transform: 'translateY(-12px)', filter: 'blur(8px)' }, { opacity: 1, transform: 'none', filter: 'blur(0px)' }],
      { duration: 1000, delay: 200, easing: EASE, fill: 'backwards' }, true));
    q('[data-enter="card"]').forEach((el) => animar(el,
      [{ opacity: 0, transform: 'translateY(36px) scale(0.96)', filter: 'blur(10px)' }, { opacity: 1, transform: 'none', filter: 'blur(0px)' }],
      { duration: 1100, delay: 320, easing: EASE, fill: 'backwards' }, true));
    q('[data-enter="item"]').forEach((el, i) => animar(el,
      [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }],
      { duration: 800, delay: 560 + i * 65, easing: EASE, fill: 'backwards' }, true));
    q('[data-enter="footer"]').forEach((el) => animar(el,
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: 1000, delay: 1100, easing: 'ease-out', fill: 'backwards' }, true));
    q('[data-drift]').forEach((el) => animar(el,
      [{ transform: 'scale(1.03) translate3d(0,0,0)' }, { transform: 'scale(1.09) translate3d(-1.2%,-1.4%,0)' }],
      { duration: 45000, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' }, true));

    const parallax = q('[data-parallax]')[0];
    const passo = () => {
      const p = px.current;
      p.x += (p.tx - p.x) * 0.05;
      p.y += (p.ty - p.y) * 0.05;
      if (parallax) parallax.style.transform = `translate3d(${p.x.toFixed(2)}px,${p.y.toFixed(2)}px,0)`;
      raf.current = Math.abs(p.tx - p.x) + Math.abs(p.ty - p.y) > 0.08 ? requestAnimationFrame(passo) : 0;
    };
    const aoMover = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      px.current.tx = (e.clientX / window.innerWidth - 0.5) * -20;
      px.current.ty = (e.clientY / window.innerHeight - 0.5) * -14;
      if (!raf.current) raf.current = requestAnimationFrame(passo);
    };
    window.addEventListener('pointermove', aoMover, { passive: true });

    return () => {
      window.removeEventListener('pointermove', aoMover);
      cancelAnimationFrame(raf.current);
      raf.current = 0;
      anims.current.forEach((a) => a.cancel());
      anims.current = [];
    };
  }, []);

  useEffect(() => () => {
    clearTimeout(timerFoco.current);
    clearTimeout(timerSucesso.current);
  }, []);

  // Pequenas animações de resposta às mudanças de estado
  useEffect(() => {
    const antes = anterior.current;
    anterior.current = { modo, showPass, caps, erroSeq, status };
    const animado = !reduzMovimento();
    if (antes.modo !== modo) {
      const alvo = { login: '#dm-email', reset: '#dm-reset', sent: '#dm-back' }[modo];
      clearTimeout(timerFoco.current);
      timerFoco.current = setTimeout(() => q(alvo)[0]?.focus({ preventScroll: true }), 60);
      if (modo === 'sent' && animado) animar(q('[data-sent-icon]')[0],
        [{ opacity: 0, transform: 'scale(0.5) rotate(-8deg)' }, { opacity: 1, transform: 'none' }],
        { duration: 700, delay: 140, easing: EASE, fill: 'backwards' });
    }
    if (antes.showPass !== showPass && animado) animar(q('[data-eye]')[0],
      [{ opacity: 0, transform: 'scale(0.6) rotate(-30deg)' }, { opacity: 1, transform: 'none' }],
      { duration: 260, easing: EASE });
    if (!antes.caps && caps && animado) animar(q('[data-caps]')[0],
      [{ opacity: 0, transform: 'translateY(3px)' }, { opacity: 1, transform: 'none' }],
      { duration: 240, easing: EASE });
    if (antes.erroSeq !== erroSeq && erro) {
      const chave = ({ email: 'email', pass: 'pass', cred: 'pass', reset: 'reset' } as const)[campoErro as Exclude<CampoErro, ''>] ?? 'email';
      if (animado) {
        animar(q(`[data-field="${campoErro}"]`)[0],
          [0, -7, 6, -4, 2, 0].map((x) => ({ transform: `translateX(${x}px)` })),
          { duration: 440, easing: 'cubic-bezier(.36,.07,.19,.97)' });
        animar(q(`[data-err="${chave}"]`)[0],
          [{ opacity: 0, transform: 'translateX(6px)' }, { opacity: 1, transform: 'none' }],
          { duration: 300, easing: EASE });
      }
      q({ email: '#dm-email', pass: '#dm-pass', reset: '#dm-reset' }[chave])[0]?.focus({ preventScroll: true });
    }
    if (antes.status !== 'success' && status === 'success' && animado) {
      animar(q('[data-success-fill]')[0],
        [{ clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(80% at 50% 50%)' }],
        { duration: 650, easing: EASE });
      animar(q('[data-check]')[0],
        [{ strokeDashoffset: 22 }, { strokeDashoffset: 0 }],
        { duration: 480, delay: 180, easing: EASE, fill: 'backwards' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo, showPass, caps, erroSeq, status]);

  const falhar = (mensagem: string, campo: CampoErro) => {
    setStatus('idle');
    setErro(mensagem);
    setCampoErro(campo);
    setErroSeq((n) => n + 1);
  };
  const limparErro = () => { setErro(''); setCampoErro(''); };
  const editar = (definir: (v: string) => void) => (e: { target: { value: string } }) => {
    definir(e.target.value);
    limparErro();
    setStatus((s) => (s === 'success' ? 'idle' : s));
  };

  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    if (status !== 'idle') return;
    if (!emailValido(email)) return falhar('Informe um e-mail válido', 'email');
    if (!password) return falhar('Informe sua senha', 'pass');
    setStatus('loading');
    limparErro();
    try {
      const { error } = await signIn(email.trim(), password);
      if (error) return falhar(mensagemDeLogin(error), 'cred');
      setStatus('success');
      // Deixa o "Acesso liberado" aparecer antes de trocar de tela.
      timerSucesso.current = setTimeout(() => navigate('/dashboard'), reduzMovimento() ? 0 : 800);
    } catch {
      falhar('Ocorreu um erro inesperado. Tente novamente.', 'cred');
    }
  };

  const recuperar = async (e: FormEvent) => {
    e.preventDefault();
    if (status !== 'idle') return;
    if (!emailValido(resetEmail)) return falhar('Informe um e-mail válido', 'reset');
    setStatus('loading');
    limparErro();
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(resetEmail.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) return falhar(error.message || 'Não foi possível enviar o e-mail de recuperação.', 'reset');
      setStatus('idle');
      setModo('sent');
    } catch {
      falhar('Ocorreu um erro inesperado. Tente novamente.', 'reset');
    }
  };

  const irParaRecuperar = () => {
    if (status === 'loading') return;
    setModo('reset');
    limparErro();
    setStatus('idle');
    setResetEmail(email);
  };
  const voltarAoLogin = () => { setModo('login'); limparErro(); setStatus('idle'); };

  const aoTeclarSenha = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const ligado = !!e.getModifierState?.('CapsLock');
    if (ligado !== caps) setCaps(ligado);
  };

  const noLogin = modo === 'login';
  const ocupado = status === 'loading';
  const erroEmail = noLogin && campoErro === 'email' ? erro : '';
  const erroSenha = noLogin && (campoErro === 'pass' || campoErro === 'cred') ? erro : '';
  const erroReset = modo === 'reset' && campoErro === 'reset' ? erro : '';
  const emailInvalido = noLogin && (campoErro === 'email' || campoErro === 'cred');
  const senhaInvalida = noLogin && (campoErro === 'pass' || campoErro === 'cred');
  const posicao = (i: number) => {
    const atual = MODOS.indexOf(modo);
    return i === atual ? 'active' : i < atual ? 'before' : 'after';
  };

  return (
    <div ref={raiz} className="dm-login" data-screen-label="Login">
      <div className="dm-bg" aria-hidden="true">
        <div className="dm-bg-photo" data-enter="photo">
          <div className="dm-bg-parallax" data-parallax="">
            <div className="dm-bg-drift" data-drift="" style={{ backgroundImage: `url(${fotoEmpreendimento})` }} />
          </div>
        </div>
        <div className="dm-bg-layer dm-bg-veil" />
        <div className="dm-bg-layer dm-bg-veil-extra" />
        <div className="dm-bg-layer dm-bg-spot" />
        <div className="dm-bg-layer dm-bg-fade" />
      </div>

      <main className="dm-main">
        <img className="dm-logo" data-enter="logo" src={logoBranca} alt="Domma" />

        <div className="dm-card" data-enter="card">
          <div className="dm-stack">

            {/* ── Login ── */}
            <form className="dm-panel dm-panel-login" data-pos={posicao(0)} onSubmit={entrar} noValidate>
              <div className="dm-head" data-enter="item">
                <div className="dm-brand">
                  <img src={simbolo} alt="" />
                  <span>Simulador de Pagamento</span>
                </div>
                <h1 className="dm-title">Bem-vindo de volta</h1>
              </div>

              <div className="dm-fields" data-field="cred">
                <div className="dm-field" data-enter="item" data-field="email">
                  <div className="dm-label-row">
                    <label className="dm-label" htmlFor="dm-email">E-mail</label>
                    <span className="dm-err" id="dm-email-err" data-err="email" role="alert">{erroEmail}</span>
                  </div>
                  <input
                    id="dm-email" className="dm-input" name="email" type="email" autoComplete="email"
                    placeholder="nome@email.com" value={email} onChange={editar(setEmail)} disabled={ocupado}
                    aria-invalid={emailInvalido} aria-describedby="dm-email-err"
                  />
                </div>

                <div className="dm-field" data-enter="item" data-field="pass">
                  <div className="dm-label-row">
                    <label className="dm-label" htmlFor="dm-pass">Senha</label>
                    <span className="dm-err" id="dm-pass-err" data-err="pass" role="alert">{erroSenha}</span>
                    {noLogin && caps && !erroSenha && (
                      <span className="dm-caps" data-caps="">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}><path d="M12 4 4 12h4.5v4h7v-4H20z" /><path d="M8.5 20h7" /></svg>
                        <span>Caps Lock ativado</span>
                      </span>
                    )}
                  </div>
                  <div className="dm-pass-wrap">
                    <input
                      id="dm-pass" className="dm-input dm-input-pass" name="password" type={showPass ? 'text' : 'password'}
                      autoComplete="current-password" placeholder="Sua senha" value={password} onChange={editar(setPassword)}
                      onKeyDown={aoTeclarSenha} onKeyUp={aoTeclarSenha} onBlur={() => setCaps(false)} disabled={ocupado}
                      aria-invalid={senhaInvalida} aria-describedby="dm-pass-err"
                    />
                    <button
                      type="button" className="dm-eye" onClick={() => setShowPass((v) => !v)}
                      aria-label={showPass ? 'Ocultar senha' : 'Mostrar senha'} aria-pressed={showPass}
                    >
                      {showPass ? (
                        <svg data-eye="" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9.9 4.2A10 10 0 0 1 12 4c6 0 9.5 6 9.5 8a9.6 9.6 0 0 1-2.2 3.2M6.6 6.6C3.9 8.3 2.5 11 2.5 12c0 2 3.5 8 9.5 8a9.7 9.7 0 0 0 5.4-1.6M3 3l18 18M9.9 9.9a3 3 0 0 0 4.2 4.2" /></svg>
                      ) : (
                        <svg data-eye="" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 12S6 4 12 4s9.5 8 9.5 8-3.5 8-9.5 8-9.5-8-9.5-8z" /><circle cx="12" cy="12" r="3" /></svg>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="dm-forgot-row" data-enter="item">
                <button type="button" className="dm-link" onClick={irParaRecuperar}>Esqueci minha senha</button>
              </div>

              <button
                data-enter="item" type="submit" className="dm-btn" disabled={status !== 'idle'}
                onMouseEnter={() => setBtnHover(true)} onMouseLeave={() => setBtnHover(false)}
              >
                {noLogin && status === 'success' && <span className="dm-btn-fill" data-success-fill="" />}
                <span className="dm-btn-content">
                  {(!noLogin || status === 'idle') && (
                    <span className="dm-btn-content">
                      <span>Acessar</span>
                      <svg
                        className="dm-arrow" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                        strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
                        style={{ transform: btnHover && status === 'idle' ? 'translateX(3px)' : 'none' }}
                      ><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                    </span>
                  )}
                  {noLogin && status === 'loading' && (
                    <span className="dm-btn-content">
                      <span className="dm-spinner" />
                      <span>Acessando…</span>
                    </span>
                  )}
                  {noLogin && status === 'success' && (
                    <span className="dm-btn-content">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}><path data-check="" d="M5 12.5l4.2 4.2L19 7" style={{ strokeDasharray: 22 }} /></svg>
                      <span>Acesso liberado</span>
                    </span>
                  )}
                </span>
              </button>
            </form>

            {/* ── Recuperar acesso ── */}
            <form className="dm-panel dm-panel-reset" data-pos={posicao(1)} onSubmit={recuperar} noValidate>
              <button type="button" className="dm-back" onClick={voltarAoLogin}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
                <span>Voltar ao login</span>
              </button>
              <div className="dm-head" style={{ gap: 8, marginBottom: 28 }}>
                <h1 className="dm-title">Recuperar acesso</h1>
                <p className="dm-sub">Insira seu e-mail cadastrado para receber o link de recuperação</p>
              </div>
              <div className="dm-field" data-field="reset">
                <div className="dm-label-row">
                  <label className="dm-label" htmlFor="dm-reset">E-mail</label>
                  <span className="dm-err" id="dm-reset-err" data-err="reset" role="alert">{erroReset}</span>
                </div>
                <input
                  id="dm-reset" className="dm-input" name="email" type="email" autoComplete="email"
                  placeholder="nome@email.com" value={resetEmail} onChange={editar(setResetEmail)} disabled={ocupado}
                  aria-invalid={modo === 'reset' && campoErro === 'reset'} aria-describedby="dm-reset-err"
                />
              </div>
              <button type="submit" className="dm-btn" disabled={ocupado}>
                {modo === 'reset' && ocupado ? (
                  <span className="dm-btn-content">
                    <span className="dm-spinner" />
                    <span>Enviando…</span>
                  </span>
                ) : (
                  <span>Enviar link de recuperação</span>
                )}
              </button>
            </form>

            {/* ── Link enviado ── */}
            <div className="dm-panel dm-panel-sent" data-pos={posicao(2)}>
              <div className="dm-sent-icon" data-sent-icon="">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
              </div>
              <h1 className="dm-title" style={{ marginBottom: 8 }}>Verifique seu e-mail</h1>
              <p className="dm-sent-text">Enviamos o link de recuperação para <strong>{resetEmail.trim()}</strong></p>
              <button id="dm-back" type="button" className="dm-btn-outline" onClick={voltarAoLogin}>Voltar ao login</button>
            </div>

          </div>
        </div>
      </main>

      <p className="dm-footer" data-enter="footer">© {new Date().getFullYear()} Domma Incorporações Imobiliárias</p>
    </div>
  );
};

export default Login;
