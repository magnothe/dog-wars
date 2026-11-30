import React, { useEffect, useRef, useState } from 'react';
import { ui, useStore, toast } from '../state/store.js';
import {
  profile, cloudState, checkAccounts, registerAccount, loginAccount, logout, newGame, hasProgress,
  exportSave, exportFile, importSave, saveNow, setName,
} from '../state/profile.js';
import { DOG_MAP } from '../../../shared/data/dogs.js';
import { WEAPON_MAP } from '../../../shared/data/weapons.js';
import { Btn, Bones, Portrait, WeaponIcon, Icon } from './common.jsx';
import { VolumeSliders, FireModePicker } from './Hud.jsx';
import { initAudio, sfx } from '../game/audio.js';
import { frameURL } from '../game/atlas.js';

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
          <div className="tm-row">
            <Btn color="green" className="tm-btn" onClick={() => setDlg('login')}>ENTRAR NA CONTA</Btn>
            <Btn color="green" className="tm-btn" disabled={!can || !!p.account} onClick={() => setDlg('register')}>SALVAR NA NUVEM</Btn>
          </div>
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
      <div className="title-footer">v1.1 • Progresso salvo automaticamente neste navegador{cloud.accounts ? ' — crie uma conta para jogar em qualquer computador' : ''}</div>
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
        <p className="note">Já jogou em outro computador? Use <b>ENTRAR NA CONTA</b> ou <b>IMPORTAR SAVE</b>.</p>
      </div>
    );
  }
  return (
    <div className="save-card frame">
      <div className="sc-title">SEU PROGRESSO</div>
      <div className="sc-head">
        <Portrait id={p.dog} size={86} />
        <div>
          <h3>{p.name}</h3>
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
        <div className="cloud ok"><Icon name="globe" size={20} /> Salvo na nuvem como <b>{p.account.username}</b>{cloud.err ? <span className="err-s"> — {cloud.err}</span> : ''}</div>
      ) : (
        <div className="cloud warn">
          <Icon name="shield" size={20} /> Salvo só neste navegador.
          {cloud.accounts
            ? <> <a onClick={onRegister}>Criar conta</a> para não perder o progresso, ou <a onClick={onLogin}>entrar</a>.</>
            : <> Use <b>Exportar save</b> para guardar uma cópia.</>}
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
        {risky && <div className="warn-box">Atenção: o progresso atual de <b>{p.name}</b> será substituído. Ele não está salvo numa conta — exporte o save antes se quiser guardá-lo.</div>}
        {p.account && <div className="note">Seu progresso de <b>{p.account.username}</b> continua salvo na nuvem; entre na conta de novo quando quiser.</div>}
        <label>Como você quer ser chamado?</label>
        <input autoFocus value={name} maxLength={14} placeholder="Seu nome" onChange={e => setNm(e.target.value)} onKeyDown={e => e.key === 'Enter' && start()} />
        <Btn onClick={start}>COMEÇAR A AVENTURA</Btn>
      </div>
    </Dialog>
  );
}

export function AccountDialog({ mode: m0, onClose }) {
  const [mode, setMode] = useState(m0);
  const [user, setUser] = useState(profile.get().account?.username || '');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const cloud = useStore(cloudState);
  const p = profile.get();
  const submit = async () => {
    setErr(null);
    if (mode === 'register' && pw !== pw2) { setErr('As senhas não conferem.'); return; }
    setBusy(true);
    const r = mode === 'register' ? await registerAccount(user.trim(), pw) : await loginAccount(user.trim(), pw);
    setBusy(false);
    if (r.error) { setErr(r.error); sfx('error'); return; }
    sfx('buy');
    toast(mode === 'register' ? 'Conta criada! Seu progresso agora fica salvo na nuvem.' : `Bem-vindo de volta, ${r.username}!`, '#60ff90');
    onClose();
  };
  if (!cloud.accounts) {
    return (
      <Dialog title="CONTA" onClose={onClose}>
        <div className="dlg-col"><p>Este servidor não tem contas na nuvem disponíveis no momento.</p><p className="note">Use <b>Exportar / Importar save</b> para levar seu progresso para outro navegador.</p><Btn onClick={onClose}>OK</Btn></div>
      </Dialog>
    );
  }
  return (
    <Dialog title={mode === 'register' ? 'SALVAR PROGRESSO NA NUVEM' : 'ENTRAR NA CONTA'} onClose={onClose}>
      <div className="dlg-col">
        {mode === 'register'
          ? <p className="note">Cria uma conta ligada ao progresso atual ({p.name}). Depois é só entrar com usuário e senha em qualquer computador.</p>
          : <p className="note">Carrega o progresso salvo na conta{hasProgress(p) && !p.account ? ' — o progresso deste navegador será substituído (exporte antes se quiser guardar)' : ''}.</p>}
        <label>Usuário</label>
        <input autoFocus value={user} maxLength={20} onChange={e => setUser(e.target.value.replace(/[^a-zA-Z0-9_.-]/g, ''))} />
        <label>Senha</label>
        <input type="password" value={pw} maxLength={100} onChange={e => setPw(e.target.value)} onKeyDown={e => e.key === 'Enter' && mode === 'login' && submit()} />
        {mode === 'register' && <><label>Repita a senha</label><input type="password" value={pw2} maxLength={100} onChange={e => setPw2(e.target.value)} onKeyDown={e => e.key === 'Enter' && submit()} /></>}
        {err && <div className="err-s">{err}</div>}
        <Btn disabled={busy || user.length < 3 || pw.length < 4} onClick={submit}>{busy ? 'AGUARDE...' : mode === 'register' ? 'CRIAR CONTA E SALVAR' : 'ENTRAR'}</Btn>
        <a className="switch" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr(null); }}>
          {mode === 'login' ? 'Não tem conta? Salvar o progresso atual numa conta nova' : 'Já tem conta? Entrar'}
        </a>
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
      <b>CONTA E SAVE</b>
      <label className="name-row">Seu nome <input value={name} maxLength={14} onChange={e => setNm(e.target.value)} /><Btn small onClick={() => { setName(name.trim() || 'Cão'); toast('Nome salvo!'); }}>SALVAR</Btn></label>
      {p.account
        ? <div className="cloud ok">Salvo na nuvem como <b>{p.account.username}</b>{cloud.last ? ` (último envio ${new Date(cloud.last).toLocaleTimeString('pt-BR')})` : ''}</div>
        : <div className="cloud warn">Salvo só neste navegador.</div>}
      <div className="tm-row">
        {!p.account && <Btn small color="green" onClick={() => setDlg('register')}>SALVAR NA NUVEM</Btn>}
        {!p.account && <Btn small color="green" onClick={() => setDlg('login')}>ENTRAR NA CONTA</Btn>}
        {p.account && <Btn small color="green" onClick={() => { saveNow(); toast('Progresso enviado!', '#60ff90'); }}>SALVAR AGORA</Btn>}
        <Btn small color="gray" onClick={() => setDlg('save')}>EXPORTAR / IMPORTAR</Btn>
        {p.account && <Btn small color="red" onClick={() => { logout(); engine.startTitle(); }}>SAIR DA CONTA</Btn>}
        <Btn small color="blue" onClick={() => engine.startTitle()}>TELA INICIAL</Btn>
      </div>
      {(dlg === 'login' || dlg === 'register') && <AccountDialog mode={dlg} onClose={() => setDlg(null)} />}
      {dlg === 'save' && <SaveDialog onClose={() => setDlg(null)} />}
    </div>
  );
}
