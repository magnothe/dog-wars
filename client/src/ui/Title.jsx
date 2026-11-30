import React, { useEffect, useRef, useState } from 'react';
import { ui, useStore, toast } from '../state/store.js';
import {
  profile, cloudState, checkAccounts, registerAccount, loginAccount, loginWithGoogle, resetPassword,
  logout, newGame, hasProgress, exportSave, exportFile, importSave, saveNow, setName, isAdmin,
} from '../state/profile.js';
import { DOG_MAP } from '../../../shared/data/dogs.js';
import { WEAPON_MAP } from '../../../shared/data/weapons.js';
import { Btn, Bones, Portrait, WeaponIcon, Icon } from './common.jsx';
import { VolumeSliders, FireModePicker } from './Hud.jsx';
import { initAudio, sfx } from '../game/audio.js';
import { frameURL } from '../game/atlas.js';

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

// ------------------------------------------------------------ tela inicial
export function TitleScreen({ engine }) {
  const p = useStore(profile);
  const cloud = useStore(cloudState);
  const [dlg, setDlg] = useState(null);
  useEffect(() => { checkAccounts(); }, []);
  const can = !!p.name;
  const go = () => { initAudio(); sfx('bark'); engine.startHub(); };
  return (
    <div className="title2" onMouseDown={() => initAudio()}>
      <div className="title-vignette" />
      <div className="title-left">
        <div className="logo2">
          <div className="logo2-dog"><img src={frameURL('dachshund', 'run', 0, 260)} alt="" /></div>
          <div className="logo2-main"><span>DOG</span><span>WARS</span></div>
          <div className="logo2-sub">A REVOLTA DOS GATOS</div>
        </div>
        <div className="tagline">Sobreviva às hordas felinas, desbloqueie raças e armas absurdas — sozinho ou com amigos online.</div>
        <div className="title-menu">
          {can && (
            <button className="continue" onClick={go}>
              <Portrait id={p.dog} size={64} />
              <div className="cont-info">
                <b>CONTINUAR</b>
                <span>{p.name} • {DOG_MAP[p.dog]?.name}</span>
                <span className="cont-stats"><Bones n={p.bones} /> &nbsp; Onda recorde: {p.stats.bestWave}</span>
              </div>
              <span className="cont-arrow">▶</span>
            </button>
          )}
          <Btn color={can ? 'blue' : 'gold'} className="tm-btn" onClick={() => setDlg('new')}>NOVO JOGO</Btn>
          {p.account ? (
            <div className="tm-row">
              <Btn color="green" className="tm-btn" disabled={cloud.saving} onClick={async () => { const ok = await saveNow(); toast(ok ? 'Progresso salvo na nuvem!' : 'Falha ao salvar na nuvem.', ok ? '#60ff90' : '#ff6060'); }}>
                {cloud.saving ? 'SALVANDO...' : 'SINCRONIZAR SAVE'}
              </Btn>
              <Btn color="red" className="tm-btn" onClick={async () => { await logout(); toast('Você saiu da conta.'); }}>SAIR DA CONTA</Btn>
            </div>
          ) : (
            <div className="tm-row">
              <Btn color="green" className="tm-btn" onClick={() => setDlg('login')}>FAZER LOGIN</Btn>
              <Btn color="green" className="tm-btn" onClick={() => setDlg('register')}>CRIAR CONTA / NUVEM</Btn>
            </div>
          )}
          <div className="tm-row">
            <Btn color="gray" className="tm-btn" onClick={() => setDlg('save')}>EXPORTAR / IMPORTAR SAVE</Btn>
            <Btn color="gray" className="tm-btn" onClick={() => setDlg('settings')}>OPÇÕES</Btn>
          </div>
        </div>
      </div>
      <div className="title-right">
        <SaveCard p={p} cloud={cloud} onLogin={() => setDlg('login')} onRegister={() => setDlg('register')} />
        <div className="title-controls frame-mini">
          <b>CONTROLES</b>
          <div><kbd>WASD</kbd> mover <kbd>MOUSE</kbd> mirar/atirar <kbd>ESPAÇO</kbd> habilidade</div>
          <div><kbd>SHIFT</kbd> esquiva <kbd>E</kbd> interagir <kbd>F</kbd> modo de tiro <kbd>ESC</kbd> menu</div>
        </div>
      </div>
      <div className="title-footer">v1.2 • Saves sincronizados na nuvem com Firebase — jogue em qualquer computador ou celular</div>
      {dlg === 'new' && <NewGameDialog onClose={() => setDlg(null)} onDone={go} />}
      {(dlg === 'login' || dlg === 'register') && <AccountDialog mode={dlg} onClose={() => setDlg(null)} />}
      {dlg === 'save' && <SaveDialog onClose={() => setDlg(null)} />}
      {dlg === 'settings' && <SettingsDialog onClose={() => setDlg(null)} />}
    </div>
  );
}

function SaveCard({ p, cloud, onLogin, onRegister }) {
  if (!p.name) {
    return (
      <div className="save-card frame">
        <div className="sc-title">BEM-VINDO, RECRUTA!</div>
        <p>O mundo dos cachorros está sendo invadido por um exército de gatos organizados em facções.</p>
        <p>Comece como um <b>Dachshund</b> baixinho e corajoso, sobreviva às ondas e acabe com a revolta felina.</p>
        <p className="note">Já tem conta ou quer salvar na nuvem? Clique em <a onClick={onLogin} style={{ color: '#80d0ff', cursor: 'pointer', textDecoration: 'underline' }}>FAZER LOGIN</a> com Google ou E-mail!</p>
      </div>
    );
  }
  return (
    <div className="save-card frame">
      <div className="sc-title">SEU PROGRESSO</div>
      <div className="sc-head">
        <Portrait id={p.dog} size={86} />
        <div>
          <h3>{p.name} {isAdmin(p) && <span className="admin-tag">👑 ADMIN</span>}</h3>
          <div><WeaponIcon id={p.weapon} size={22} /> {WEAPON_MAP[p.weapon]?.name}</div>
          <Bones n={p.bones} big />
        </div>
      </div>
      <div className="sc-grid">
        <div><span>Onda recorde</span><b>{p.stats.bestWave}</b></div>
        <div><span>Cachorros</span><b>{p.dogs.length}</b></div>
        <div><span>Armas</span><b>{Object.keys(p.weapons).length}</b></div>
        <div><span>Gatos derrotados</span><b>{p.stats.kills.toLocaleString('pt-BR')}</b></div>
      </div>
      {p.account ? (
        <div className="cloud ok">
          <Icon name="globe" size={20} />
          <span>Salvo na nuvem: <b>{p.account.email || p.account.username}</b></span>
          {cloud.saving && <span className="note"> (salvando...)</span>}
          {cloud.err && <span className="err-s"> — {cloud.err}</span>}
        </div>
      ) : (
        <div className="cloud warn">
          <Icon name="shield" size={20} /> Salvo só neste navegador.
          <> <a onClick={onRegister}>Criar conta</a> ou <a onClick={onLogin}>entrar com Google/E-mail</a> para salvar na nuvem.</>
        </div>
      )}
    </div>
  );
}

function Dialog({ title, onClose, children }) {
  return (
    <div className="modal-back" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="frame modal dialog">
        <div className="frame-title"><span>{title}</span><button className="x" onClick={onClose}>✕</button></div>
        <div className="frame-body">{children}</div>
      </div>
    </div>
  );
}

function NewGameDialog({ onClose, onDone }) {
  const p = profile.get();
  const [name, setNm] = useState('');
  const risky = hasProgress(p) && !p.account;
  const start = () => {
    newGame(name.trim() || 'Salsicha');
    onClose(); onDone();
  };
  return (
    <Dialog title="NOVO JOGO" onClose={onClose}>
      <div className="dlg-col">
        {risky && <div className="warn-box">Atenção: o progresso atual de <b>{p.name}</b> será substituído. Ele não está salvo numa conta — crie uma conta ou exporte o save antes se quiser guardá-lo.</div>}
        {p.account && <div className="note">Seu progresso de <b>{p.account.email || p.account.username}</b> continua protegido na nuvem; basta fazer login novamente quando quiser recuperá-lo.</div>}
        <label>Como você quer ser chamado?</label>
        <input autoFocus value={name} maxLength={14} placeholder="Seu nome" onChange={e => setNm(e.target.value)} onKeyDown={e => e.key === 'Enter' && start()} />
        <Btn onClick={start}>COMEÇAR A AVENTURA</Btn>
      </div>
    </Dialog>
  );
}

export function AccountDialog({ mode: m0, onClose }) {
  const [mode, setMode] = useState(m0 === 'register' ? 'register' : 'login');
  const [email, setEmail] = useState(profile.get().account?.email || '');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [info, setInfo] = useState(null);
  const p = profile.get();

  const handleGoogle = async () => {
    setErr(null); setInfo(null); setBusy(true);
    const r = await loginWithGoogle(mode);
    setBusy(false);
    if (r.error) { setErr(r.error); sfx('error'); return; }
    sfx('buy');
    toast(r.loadedCloud ? `Save carregado! Bem-vindo de volta, ${r.username}!` : 'Conta Google conectada! Seu save agora fica na nuvem.', '#60ff90');
    onClose();
  };

  const submitEmail = async () => {
    setErr(null); setInfo(null);
    const cleanEmail = email.trim();
    if (!cleanEmail.includes('@')) { setErr('Digite um e-mail válido.'); return; }
    if (pw.length < 6) { setErr('A senha precisa ter pelo menos 6 caracteres.'); return; }
    if (mode === 'register' && pw !== pw2) { setErr('As senhas não conferem.'); return; }
    setBusy(true);
    const r = mode === 'register' ? await registerAccount(cleanEmail, pw) : await loginAccount(cleanEmail, pw);
    setBusy(false);
    if (r.error) { setErr(r.error); sfx('error'); return; }
    sfx('buy');
    toast(mode === 'register' ? 'Conta criada! Seu progresso está salvo na nuvem.' : `Bem-vindo de volta, ${r.username}!`, '#60ff90');
    onClose();
  };

  const handleReset = async () => {
    setErr(null); setInfo(null);
    setBusy(true);
    const r = await resetPassword(email);
    setBusy(false);
    if (r.error) { setErr(r.error); sfx('error'); return; }
    setInfo('Enviamos um link para redefinir sua senha no seu e-mail!');
    sfx('click');
  };

  return (
    <Dialog title={mode === 'register' ? 'CRIAR CONTA E SALVAR NA NUVEM' : 'ENTRAR NA CONTA'} onClose={onClose}>
      <div className="dlg-col">
        {mode === 'register'
          ? <p className="note">Guarde seu progresso{p.name ? ` (${p.name})` : ''} no banco de dados na nuvem para jogar em qualquer dispositivo.</p>
          : <p className="note">Entre para carregar automaticamente seu save da nuvem{hasProgress(p) && !p.account ? ' (o progresso local não salvo será substituído)' : ''}.</p>}

        <button type="button" className="btn btn-google" disabled={busy} onClick={handleGoogle}>
          <GoogleMark />
          <span>{busy ? 'CONECTANDO...' : mode === 'register' ? 'CONECTAR COM GOOGLE (1 CLIQUE)' : 'ENTRAR COM GOOGLE'}</span>
        </button>

        <div className="auth-sep"><span>OU USE E-MAIL E SENHA</span></div>

        <label>E-mail</label>
        <input
          type="email"
          autoFocus
          value={email}
          maxLength={120}
          placeholder="voce@exemplo.com"
          onChange={e => setEmail(e.target.value)}
        />
        <label>Senha</label>
        <input
          type="password"
          value={pw}
          maxLength={100}
          placeholder="Mínimo 6 caracteres"
          onChange={e => setPw(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && mode === 'login' && submitEmail()}
        />
        {mode === 'register' && (
          <>
            <label>Repita a senha</label>
            <input
              type="password"
              value={pw2}
              maxLength={100}
              placeholder="Confirme a senha"
              onChange={e => setPw2(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && submitEmail()}
            />
          </>
        )}
        {err && <div className="err-s">{err}</div>}
        {info && <div className="note" style={{ color: '#80ffa8' }}>{info}</div>}
        <Btn disabled={busy || !email.includes('@') || pw.length < 6} onClick={submitEmail}>
          {busy ? 'AGUARDE...' : mode === 'register' ? 'CRIAR CONTA E SALVAR' : 'ENTRAR COM E-MAIL'}
        </Btn>
        <div className="auth-links">
          <a className="switch" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr(null); setInfo(null); }}>
            {mode === 'login' ? 'Não tem conta? Criar conta grátis' : 'Já tem conta? Fazer login'}
          </a>
          {mode === 'login' && (
            <a className="switch" onClick={handleReset}>Esqueci minha senha</a>
          )}
        </div>
      </div>
    </Dialog>
  );
}

export function SaveDialog({ onClose }) {
  const [code] = useState(() => exportSave());
  const [imp, setImp] = useState('');
  const [msg, setMsg] = useState(null);
  const fileRef = useRef(null);
  const doImport = text => {
    const r = importSave(text);
    if (r.error) { setMsg({ err: true, t: r.error }); sfx('error'); return; }
    sfx('buy'); toast(`Save de ${r.name} carregado!`, '#60ff90'); onClose();
  };
  return (
    <Dialog title="EXPORTAR / IMPORTAR SAVE" onClose={onClose}>
      <div className="dlg-col">
        <b>Exportar (guarde este código ou o arquivo)</b>
        <textarea readOnly value={code} rows={3} onFocus={e => e.target.select()} />
        <div className="tm-row">
          <Btn small color="blue" onClick={() => { navigator.clipboard?.writeText(code); toast('Código copiado!'); }}>COPIAR CÓDIGO</Btn>
          <Btn small color="blue" onClick={exportFile}>BAIXAR ARQUIVO .JSON</Btn>
        </div>
        <b style={{ marginTop: 10 }}>Importar (substitui o progresso deste navegador)</b>
        <textarea value={imp} rows={3} placeholder="Cole aqui o código DOGWARS1:..." onChange={e => setImp(e.target.value)} />
        <div className="tm-row">
          <Btn small disabled={!imp.trim()} onClick={() => doImport(imp)}>IMPORTAR CÓDIGO</Btn>
          <Btn small color="gray" onClick={() => fileRef.current.click()}>ABRIR ARQUIVO...</Btn>
          <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }}
            onChange={e => { const f = e.target.files[0]; if (f) f.text().then(doImport); }} />
        </div>
        {msg && <div className={msg.err ? 'err-s' : 'note'}>{msg.t}</div>}
      </div>
    </Dialog>
  );
}

function SettingsDialog({ onClose }) {
  const s = useStore(profile, q => q.settings);
  return (
    <Dialog title="OPÇÕES" onClose={onClose}>
      <div className="dlg-col"><VolumeSliders settings={s} /><FireModePicker value={s.fireMode} /><Btn onClick={onClose}>OK</Btn></div>
    </Dialog>
  );
}

// Painel de conta usado nas Configurações do lobby
export function AccountPanel({ engine }) {
  const p = useStore(profile);
  const cloud = useStore(cloudState);
  const [dlg, setDlg] = useState(null);
  const [name, setNm] = useState(p.name);
  return (
    <div className="account-panel frame-mini">
      <b>CONTA E SAVE NA NUVEM</b>
      <label className="name-row">Seu nome <input value={name} maxLength={14} onChange={e => setNm(e.target.value)} /><Btn small onClick={() => { setName(name.trim() || 'Cão'); toast('Nome salvo!'); }}>SALVAR</Btn></label>
      {p.account
        ? <div className="cloud ok">Conectado como <b>{p.account.email || p.account.username}</b>{isAdmin(p) && <span className="admin-tag">👑 ADMIN</span>}{cloud.saving ? ' (salvando...)' : cloud.last ? ` (último envio ${new Date(cloud.last).toLocaleTimeString('pt-BR')})` : ''}</div>
        : <div className="cloud warn">Salvo só neste navegador. Faça login para salvar na nuvem!</div>}
      <div className="tm-row">
        {!p.account && <Btn small color="green" onClick={() => setDlg('login')}>ENTRAR (GOOGLE / E-MAIL)</Btn>}
        {!p.account && <Btn small color="green" onClick={() => setDlg('register')}>CRIAR CONTA</Btn>}
        {p.account && <Btn small color="green" disabled={cloud.saving} onClick={async () => { const ok = await saveNow(); toast(ok ? 'Progresso salvo na nuvem!' : 'Erro ao salvar.', ok ? '#60ff90' : '#ff6060'); }}>SALVAR AGORA</Btn>}
        <Btn small color="gray" onClick={() => setDlg('save')}>EXPORTAR / IMPORTAR</Btn>
        {p.account && <Btn small color="red" onClick={async () => { await logout(); engine.startTitle(); }}>SAIR DA CONTA</Btn>}
        <Btn small color="blue" onClick={() => engine.startTitle()}>TELA INICIAL</Btn>
      </div>
      {(dlg === 'login' || dlg === 'register') && <AccountDialog mode={dlg} onClose={() => setDlg(null)} />}
      {dlg === 'save' && <SaveDialog onClose={() => setDlg(null)} />}
    </div>
  );
}
