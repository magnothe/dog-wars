import React, { useEffect, useState } from 'react';
import { ui, useStore, toast } from '../state/store.js';
import { profile, getProg, seasonLevel, claimSeasonReward, setClanLocal, masteryOf, toggleGoldSkin } from '../state/profile.js';
import { SEASON_LEVELS, SEASON_XP_PER_LEVEL, SEASON_REWARDS, seasonName, seasonEndsAt, MASTERY_PERKS, MASTERY_MAX, MASTERY_XP } from '../../../shared/data/progression.js';
import { MODES, MODE_MAP, MUTATORS, MUTATOR_MAP, dailySetup } from '../../../shared/data/modes.js';
import { MAP_MAP } from '../../../shared/data/maps.js';
import { DANCE_MAP } from '../../../shared/data/dances.js';
import { HAT_MAP } from '../../../shared/data/meta.js';
import { cloudUserId, fetchDailyRanking, createClan, getClan, setClanMember, leaveClanCloud, fetchClanMembers, fetchClanRanking } from '../state/firebase.js';
import { Bar, Bones, Btn, Frame } from './common.jsx';
import { sfx } from '../game/audio.js';

const close = () => ui.set({ menu: null });
const rewardLabel = r => (r.dance ? `💃 Dança: ${DANCE_MAP[r.dance]?.name}` : r.hat ? `🎩 Chapéu: ${HAT_MAP[r.hat]?.name}` : '') + (r.bones ? `${r.dance || r.hat ? ' + ' : ''}🦴 ${r.bones}` : '');

// ---------------------------------------------------------------- escolha de modo + mutadores (solo e sala online)
export function ModePicker({ mode, setMode, mutators, setMutators, online = false, disabled = false }) {
  const list = MODES.filter(m => (online ? m.online : m.solo));
  const bonus = mutators.reduce((a, id) => a + (MUTATOR_MAP[id]?.bonus || 0), 0);
  const daily = mode === 'daily';
  return (
    <div className="mode-picker">
      <div className="mode-list">
        {list.map(m => (
          <button key={m.id} disabled={disabled} className={`mode-card ${mode === m.id ? 'sel' : ''}`} onClick={() => { sfx('click'); setMode(m.id); }}>
            <span className="mi">{m.icon}</span><b>{m.name}</b><span className="md">{m.desc}</span>
          </button>
        ))}
      </div>
      {!daily && (
        <div className="mut-list">
          <b>Mutadores</b> <span className="note">mais difícil, mais ossinhos{bonus ? <> — <span style={{ color: '#ffd040' }}>+{Math.round(bonus * 100)}% de ossinhos</span></> : null}</span>
          <div className="mut-grid">
            {MUTATORS.map(m => {
              const on = mutators.includes(m.id);
              return (
                <button key={m.id} disabled={disabled} className={`mut ${on ? 'on' : ''}`} title={m.desc} onClick={() => { sfx('click'); setMutators(on ? mutators.filter(x => x !== m.id) : [...mutators, m.id]); }}>
                  {m.icon} {m.name} <span>+{Math.round(m.bonus * 100)}%</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Desafio Diário
export function DailyPanel() {
  const d = dailySetup();
  const prog = useStore(profile, p => p.prog);
  const best = getProg({ prog }).daily;
  const [rows, setRows] = useState(null);
  useEffect(() => { let dead = false; fetchDailyRanking(d.day).then(r => { if (!dead) setRows(r); }).catch(() => { if (!dead) setRows([]); }); return () => { dead = true; }; }, [d.day]);
  return (
    <div className="daily-panel frame-mini">
      <b>📅 Desafio de hoje ({d.day.split('-').reverse().join('/')})</b>
      <div>Mapa: <b>{MAP_MAP[d.mapId]?.name}</b> • Mutadores: {d.mutators.map(id => <span key={id} className="chip">{MUTATOR_MAP[id].icon} {MUTATOR_MAP[id].name}</span>)}</div>
      {best && best.day === d.day && <div>Seu melhor hoje: <b>onda {best.wave}</b> ({best.score.toLocaleString('pt-BR')} pts)</div>}
      {!cloudUserId() && <div className="note">Faça login (Config. → Conta) para entrar no ranking do dia.</div>}
      <div className="daily-rank">
        {rows === null ? <span className="note">Carregando ranking...</span> : rows.length === 0 ? <span className="note">Ninguém jogou ainda hoje. Seja o primeiro!</span> :
          rows.slice(0, 10).map((r, i) => <div key={r.uid} className={r.uid === cloudUserId() ? 'me' : ''}><b>{i + 1}º</b> {r.name} <span>onda {r.wave} • {r.score.toLocaleString('pt-BR')}</span></div>)}
      </div>
    </div>
  );
}

export function DailyResult({ s }) {
  const [rows, setRows] = useState(null);
  useEffect(() => { const t = setTimeout(() => fetchDailyRanking(s.daily).then(setRows).catch(() => setRows([])), 1500); return () => clearTimeout(t); }, [s.daily]);
  const me = cloudUserId();
  const pos = rows && me ? rows.findIndex(r => r.uid === me) : -1;
  return (
    <div className="go-daily">
      📅 Desafio Diário — {!me ? 'faça login para entrar no ranking do dia' : rows === null ? 'enviando para o ranking...' : pos >= 0 ? <>você está em <b>{pos + 1}º lugar</b> hoje!</> : 'ranking atualizado.'}
    </div>
  );
}

// ---------------------------------------------------------------- Passe de Temporada
export function SeasonPass() {
  const p = useStore(profile);
  const g = getProg(p);
  const lv = seasonLevel(p);
  const xpIn = g.season.xp - lv * SEASON_XP_PER_LEVEL;
  const days = Math.max(0, Math.ceil((seasonEndsAt() - Date.now()) / 86400000));
  return (
    <Frame title={`PASSE DE TEMPORADA — ${seasonName(g.season.id).toUpperCase()}`} onClose={close} wide>
      <div className="season-head">
        <div className="season-lv">NÍVEL <b>{lv}</b> / {SEASON_LEVELS}</div>
        <div style={{ flex: 1 }}>
          <Bar value={lv >= SEASON_LEVELS ? 1 : xpIn} max={lv >= SEASON_LEVELS ? 1 : SEASON_XP_PER_LEVEL} color="linear-gradient(180deg,#ffd040,#c08010)" h={14} label={lv >= SEASON_LEVELS ? 'PASSE COMPLETO!' : `${xpIn} / ${SEASON_XP_PER_LEVEL} XP`} />
          <div className="note">Ganhe XP jogando qualquer modo (vencer, derrotar chefes e o Desafio Diário dão mais). Termina em {days} dia(s) — depois começa uma nova temporada.</div>
        </div>
      </div>
      <div className="season-track">
        {SEASON_REWARDS.map(r => {
          const got = g.season.claimed.includes(r.lv);
          const can = r.lv <= lv && !got;
          const special = !!(r.hat || r.dance);
          return (
            <div key={r.lv} className={`season-cell ${special ? 'special' : ''} ${got ? 'got' : ''} ${r.lv <= lv ? 'reached' : ''}`}>
              <div className="sl">{r.lv}</div>
              <div className="sr">{rewardLabel(r)}</div>
              {got ? <span className="maxed">OK</span> : <Btn small color={can ? 'green' : 'gray'} disabled={!can} onClick={() => { if (claimSeasonReward(r.lv)) { sfx('coins'); toast(`Recompensa do nível ${r.lv} resgatada!`, '#60ff90'); } }}>PEGAR</Btn>}
            </div>
          );
        })}
      </div>
    </Frame>
  );
}

// ---------------------------------------------------------------- Maestria (usado no Canil)
export function MasteryBox({ dogId }) {
  const p = useStore(profile);
  const m = masteryOf(dogId, p);
  const g = getProg(p);
  const next = m.lv < MASTERY_MAX ? MASTERY_XP[m.lv] : null;
  const prev = MASTERY_XP[m.lv - 1] || 0;
  return (
    <div className="mastery frame-mini">
      <b>⭐ MAESTRIA {m.lv}/{MASTERY_MAX}</b>
      <Bar value={next ? m.xp - prev : 1} max={next ? next - prev : 1} color="#b070ff" h={10} label={next ? `${m.xp - prev} / ${next - prev} XP` : 'MÁXIMA!'} />
      <div className="mastery-perks">{MASTERY_PERKS.map(k => <span key={k.lv} className={m.lv >= k.lv ? 'on' : ''}>Nv {k.lv}: {k.desc}</span>)}</div>
      {m.lv >= 10 && <label className="check"><input type="checkbox" checked={!!g.goldOn[dogId]} onChange={() => toggleGoldSkin(dogId)} /> Usar pelagem dourada</label>}
    </div>
  );
}

// ---------------------------------------------------------------- Matilhas (clãs)
export function Clans() {
  const p = useStore(profile);
  const clan = getProg(p).clan;
  const [tab, setTab] = useState(clan ? 'mine' : 'join');
  const [name, setName] = useState(''); const [tag, setTag] = useState(''); const [code, setCode] = useState('');
  const [members, setMembers] = useState(null); const [ranking, setRanking] = useState(null); const [busy, setBusy] = useState(false);
  const logged = !!cloudUserId();
  const myStats = () => ({ name: p.name, bestWave: p.stats.bestWave, score: p.stats.bestScore });
  useEffect(() => { if (tab === 'mine' && clan) fetchClanMembers(clan.id).then(setMembers).catch(() => setMembers([])); }, [tab, clan && clan.id]);
  useEffect(() => { if (tab === 'rank') fetchClanRanking().then(setRanking).catch(() => setRanking([])); }, [tab]);
  const run = async fn => { setBusy(true); try { await fn(); } catch (e) { toast(String(e.message || e), '#ff6060'); } setBusy(false); };
  return (
    <Frame title="MATILHAS" onClose={close} wide>
      <div className="tabs">{[['mine', 'Minha Matilha'], ['join', 'Criar / Entrar'], ['rank', 'Ranking das Matilhas']].map(([k, l]) => <Btn key={k} small color={tab === k ? 'gold' : 'gray'} onClick={() => setTab(k)}>{l}</Btn>)}</div>
      {!logged && <div className="note" style={{ color: '#ff9a50' }}>Matilhas ficam salvas na nuvem: faça login em Config. → Conta para criar ou entrar em uma.</div>}
      {tab === 'mine' && (clan ? (
        <div className="clan-box">
          <h2>[{clan.tag}] {clan.name}</h2>
          <div>Código para convidar: <b className="clan-code">{clan.id}</b> <Btn small color="blue" onClick={() => { navigator.clipboard?.writeText(clan.id); toast('Código copiado!'); }}>COPIAR</Btn></div>
          <div className="clan-members">
            {members === null ? <span className="note">Carregando...</span> : members.map((m, i) => <div key={m.uid}><b>{i + 1}º</b> {m.name} <span>onda {m.bestWave} • {m.score.toLocaleString('pt-BR')} pts</span></div>)}
          </div>
          <div className="note">A pontuação da matilha é a soma do melhor resultado de cada membro. Ela atualiza sozinha no fim de cada partida.</div>
          <Btn color="red" disabled={busy} onClick={() => run(async () => { await leaveClanCloud(); setClanLocal(null); setTab('join'); toast('Você saiu da matilha.'); })}>SAIR DA MATILHA</Btn>
        </div>
      ) : <div className="note">Você ainda não está em uma matilha. Crie uma ou entre com o código de um amigo.</div>)}
      {tab === 'join' && (
        <div className="clan-forms">
          <div className="frame-mini">
            <b>Criar matilha</b>
            <input value={name} maxLength={20} placeholder="Nome (ex.: Os Salsichas)" onChange={e => setName(e.target.value)} />
            <input value={tag} maxLength={4} placeholder="Sigla (2-4)" onChange={e => setTag(e.target.value.toUpperCase())} />
            <Btn disabled={!logged || busy || name.trim().length < 3 || tag.trim().length < 2} onClick={() => run(async () => { const c = await createClan(name, tag); await setClanMember(c.id, myStats()); setClanLocal(c); setTab('mine'); toast(`Matilha [${c.tag}] criada!`, '#60ff90'); })}>CRIAR</Btn>
          </div>
          <div className="frame-mini">
            <b>Entrar com código</b>
            <input value={code} maxLength={6} placeholder="Código (6 letras)" onChange={e => setCode(e.target.value.toUpperCase())} />
            <Btn disabled={!logged || busy || code.trim().length !== 6} onClick={() => run(async () => { const c = await getClan(code.trim()); if (!c) throw new Error('Matilha não encontrada.'); await setClanMember(c.id, myStats()); setClanLocal(c); setTab('mine'); toast(`Você entrou na matilha [${c.tag}] ${c.name}!`, '#60ff90'); })}>ENTRAR</Btn>
          </div>
        </div>
      )}
      {tab === 'rank' && (
        <div className="clan-members">
          {ranking === null ? <span className="note">Carregando...</span> : ranking.length === 0 ? <span className="note">Nenhuma matilha ainda.</span> :
            ranking.map((c, i) => <div key={c.clanId} className={clan && clan.id === c.clanId ? 'me' : ''}><b>{i + 1}º</b> [{c.tag}] {c.name} <span>{c.members} membro(s) • {c.score.toLocaleString('pt-BR')} pts</span></div>)}
        </div>
      )}
    </Frame>
  );
}
