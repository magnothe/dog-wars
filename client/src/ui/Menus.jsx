import React, { useEffect, useState } from 'react';
import { ui, useStore, toast } from '../state/store.js';
import {
  profile, buyDog, buySkin, buyWeapon, upgradeWeapon, buyPerm, buyHat, buyMap, mapUnlocked, openChest, claimMission, claimAchievement,
  achievementProgress, eventState, claimEvent, setSetting, setName, dogStatus, claimDogChallenge, update, ensureDaily, fetchLeaderboard,
  isAdmin, adminUnlockAll, adminGiveBones, adminCompleteMissions, adminResetTestMode, buyDance, ownedDances } from '../state/profile.js';
import { DOGS, DOG_MAP, DOG_CHALLENGES } from '../../../shared/data/dogs.js';
import { WEAPONS, WEAPON_MAP, weaponUpgradeCost, WEAPON_MAX_LEVEL, weaponStats } from '../../../shared/data/weapons.js';
import { PERMS, permCost, HATS, HAT_MAP, CHESTS, ACHIEVEMENTS, EVENTS } from '../../../shared/data/meta.js';
import { MAPS } from '../../../shared/data/maps.js';
import { CATS, BOSSES } from '../../../shared/data/cats.js';
import { RARITIES, RARITY_ORDER } from '../../../shared/data/rarity.js';
import { Frame, Btn, Rarity, Bones, Icon, Portrait, WeaponIcon, Bar, Stat, PetPreview, ConfirmModal, fmtTime } from './common.jsx';
import { VolumeSliders, FireModePicker } from './Hud.jsx';
import { AccountPanel } from './Title.jsx';
import { hatURL } from '../game/sprites.js';
import { frameURL } from '../game/atlas.js';
import { catArt } from '../game/art.js';
import { sfx } from '../game/audio.js';
import { DANCES, DANCE_MAP } from '../../../shared/data/dances.js';
import { DancePreview } from './Dance.jsx';
import { ModePicker, DailyPanel, SeasonPass, MasteryBox, Clans } from './Progress.jsx';
import { MODE_MAP, dailySetup, PLAYABLE_BOSSES, PLAYABLE_BOSS_MAP } from '../../../shared/data/modes.js';
import { netState, connect, createRoom, joinRoom, leaveRoom, setReady, setRoomMap, setRoomBossType, startRoom, pushLoadout } from '../game/net.js';

const close = () => ui.set({ menu: null });
const buyFx = ok => sfx(ok ? 'buy' : 'error');

export function Menus({ engine }) {
  const menu = useStore(ui, s => s.menu);
  switch (menu) {
    case 'kennel': return <Kennel />;
    case 'arsenal': return <Arsenal />;
    case 'shop': return <Shop />;
    case 'upgrades': return <Academy />;
    case 'missions': return <Missions />;
    case 'stats': return <Stats />;
    case 'multiplayer': return <Multiplayer engine={engine} />;
    case 'events': return <Events engine={engine} />;
    case 'customize': return <Salon />;
    case 'play': return <PlayMenu engine={engine} />;
    case 'season': return <SeasonPass />;
    case 'clans': return <Clans />;
    case 'settings': return <Settings engine={engine} />;
    case 'admin': return <AdminMenu engine={engine} />;
    default: return null;
  }
}

// ------------------------------------------------------------ CANIL
function Kennel() {
  const p = useStore(profile);
  const [sel, setSel] = useState(p.dog);
  const [selSkin, setSelSkin] = useState(p.skinSel[p.dog] || 0);
  const [confirm, setConfirm] = useState(null);
  const d = DOG_MAP[sel];
  const st = dogStatus(sel);
  const owned = st === 'owned';
  const ch = DOG_CHALLENGES[sel];
  const maxHp = 190, maxSp = 112;
  const skinObj = d.skins[selSkin] || d.skins[0];
  const haveSkin = (p.skins[d.id] || [0]).includes(selSkin);
  const equippedSkin = (p.skinSel[d.id] || 0) === selSkin;
  const pickDog = id => {
    sfx('click');
    setSel(id);
    setSelSkin(p.skinSel[id] || 0);
  };
  return (
    <Frame title="CANIL — SELEÇÃO DE CACHORROS" onClose={close} wide>
      <div className="split">
        <div className="grid dogs">
          {DOGS.map(dg => {
            const o = p.dogs.includes(dg.id);
            return (
              <button key={dg.id} className={`tile ${sel === dg.id ? 'sel' : ''} ${o ? '' : 'locked'} ${dg.art ? '' : 'soon'}`} style={{ '--rc': RARITIES[dg.rarity].color }} onClick={() => pickDog(dg.id)}>
                {dg.art ? <Portrait id={dg.id} size={62} /> : <div className="soon-box">?</div>}
                <div className="tile-name">{dg.name}</div>
                {p.dog === dg.id && <div className="tag-eq">EM USO</div>}
              </button>
            );
          })}
        </div>
        <div className="detail">
          <div className="detail-head kennel-head">
            {d.art ? (
              <PetPreview
                dogId={d.id} skin={selSkin} hat={p.hat} collar={p.collar}
                weaponId={p.weapon} weaponLevel={p.weapons[p.weapon] || 1} size={148}
                badge={!owned ? 'PRÉVIA' : !haveSkin ? `PRÉVIA: ${skinObj.name}` : null}
              />
            ) : <div className="soon-box big">?</div>}
            <div>
              <h2>{d.name}</h2>
              <div className="nick">"{d.nick}"</div>
              <Rarity r={d.rarity} />
              <div className="note" style={{ marginTop: 6 }}>Toque nas pelagens abaixo para ver como ficam no pet antes de comprar.</div>
            </div>
          </div>
          <p className="desc">{d.desc}</p>
          {owned && <MasteryBox dogId={d.id} />}
          <Stat label="Vida" value={d.hp} max={maxHp} color="#4ae070" />
          <Stat label="Velocidade" value={d.speed} max={maxSp} color="#40c0ff" />
          <Stat label="Dano" value={d.dmg} max={1.3} color="#ff6060" />
          <Stat label="Cadência" value={d.fireRate} max={1.3} color="#ffd040" />
          <div className="ability frame-mini">
            {d.art && <Portrait id={d.id} anim="special" size={48} />}
            <div><b>{d.ability.name}</b> <span className="cd">recarga {d.ability.cd}s</span><div>{d.ability.desc}</div></div>
          </div>
          {d.art && (
            <div className="skin-picker">
              <h3>Pelagens (prévia ao vivo)</h3>
              <div className="skins">
                {d.skins.map((s, i) => {
                  const have = (p.skins[d.id] || [0]).includes(i);
                  const on = selSkin === i;
                  const eq = owned && (p.skinSel[d.id] || 0) === i;
                  return (
                    <button key={i} type="button" className={`skin-chip ${on ? 'sel' : ''} ${have ? 'owned' : ''}`} onClick={() => { sfx('click'); setSelSkin(i); }}>
                      <span className="skin-dot" style={{ background: `linear-gradient(135deg, ${s.fur} 50%, ${s.belly || s.fur2} 50%)` }} />
                      <span>{s.name}</span>
                      {eq ? <em className="chip-tag">EM USO</em> : have ? <em className="chip-tag ok">SEU</em> : s.price ? <Bones n={s.price} /> : null}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {!d.art ? <div className="note">Esta raça chega numa próxima atualização da coleção (falta a sprite sheet).</div>
            : owned ? (
              <div className="buy-row">
                {!haveSkin ? (
                  <Btn color="green" disabled={p.bones < (skinObj.price || 0)} onClick={() => setConfirm({
                    title: `Pelagem "${skinObj.name}" (${d.name})`,
                    subtitle: 'Desbloqueia e equipa esta pelagem no seu cachorro.',
                    price: skinObj.price || 0,
                    preview: <PetPreview dogId={d.id} skin={selSkin} hat={p.hat} collar={p.collar} weaponId={p.weapon} weaponLevel={p.weapons[p.weapon] || 1} size={140} controls={false} />,
                    run: () => { const ok = buySkin(d.id, selSkin); buyFx(ok); if (ok) { pushLoadout(); toast(`Pelagem ${skinObj.name} adquirida!`, '#60ff90'); } },
                  })}>COMPRAR PELAGEM <Bones n={skinObj.price || 0} /></Btn>
                ) : !equippedSkin ? (
                  <Btn color="blue" onClick={() => { buyFx(buySkin(d.id, selSkin)); pushLoadout(); toast(`Pelagem ${skinObj.name} equipada!`); }}>USAR PELAGEM "{skinObj.name.toUpperCase()}"</Btn>
                ) : null}
                <Btn disabled={p.dog === d.id} onClick={() => { update(q => { q.dog = d.id; }); pushLoadout(); sfx('bark'); toast(`${d.name} selecionado!`); }}>{p.dog === d.id ? 'RAÇA EM USO' : 'SELECIONAR RAÇA'}</Btn>
              </div>
            ) : (
              <div className="buy-row">
                <Btn disabled={p.bones < d.price} onClick={() => setConfirm({
                  title: `Desbloquear ${d.name}`,
                  subtitle: `"${d.nick}" entrará para a sua matilha.`,
                  price: d.price,
                  preview: <PetPreview dogId={d.id} skin={0} hat={p.hat} collar={p.collar} weaponId={p.weapon} weaponLevel={p.weapons[p.weapon] || 1} size={140} controls={false} />,
                  run: () => { const ok = buyDog(d.id); buyFx(ok); if (ok) { setSelSkin(0); toast(`${d.name} entrou para a matilha!`, '#60ff90'); pushLoadout(); } },
                })}>COMPRAR <Bones n={d.price} /></Btn>
                {ch && <Btn color={st === 'challenge' ? 'green' : 'gray'} disabled={st !== 'challenge'} onClick={() => buyFx(claimDogChallenge(d.id))}>DESAFIO: {ch.text} ({Math.min(ch.goal, Math.floor(p.stats[ch.stat] || 0))}/{ch.goal})</Btn>}
              </div>
            )}
        </div>
      </div>
      <ConfirmModal info={confirm} bones={p.bones} onCancel={() => setConfirm(null)} onConfirm={() => { const fn = confirm?.run; setConfirm(null); if (fn) fn(); }} />
    </Frame>
  );
}

// ------------------------------------------------------------ ARSENAL
function Arsenal() {
  const p = useStore(profile);
  const [sel, setSel] = useState(p.weapon);
  const [filter, setFilter] = useState('todas');
  const [confirm, setConfirm] = useState(null);
  const w = WEAPON_MAP[sel];
  const lv = p.weapons[sel] || 0;
  const s = weaponStats(sel, Math.max(1, lv));
  const list = WEAPONS.filter(x => filter === 'todas' || x.type === filter || (filter === 'minhas' && p.weapons[x.id]));
  const specials = [];
  if (s.pierce) specials.push(`Atravessa ${s.pierce >= 99 ? 'todos' : s.pierce}`); if (s.bounce) specials.push(`Ricocheteia ${s.bounce}x`);
  if (s.explode) specials.push(`Explode (raio ${s.explode.r})`); if (s.slip) specials.push('Faz escorregar'); if (s.bubble) specials.push('Prende em bolhas');
  if (s.boomerang) specials.push('Vai e volta'); if (s.cloud) specials.push('Nuvem tóxica'); if (s.burn) specials.push('Queima'); if (s.homing) specials.push('Teleguiado');
  if (s.burst) specials.push(`Rajada de ${s.burst.n}`); if (s.spinup) specials.push('Precisa aquecer');
  const upCost = lv && lv < WEAPON_MAX_LEVEL ? weaponUpgradeCost(w, lv) : 0;
  return (
    <Frame title="ARSENAL" onClose={close} wide>
      <div className="tabs">{[['todas', 'Todas'], ['criativa', 'Engraçadas'], ['real', 'Reais'], ['minhas', 'Minhas']].map(([k, l]) => <Btn key={k} small color={filter === k ? 'gold' : 'gray'} onClick={() => setFilter(k)}>{l}</Btn>)}<span className="spacer" /><Bones n={p.bones} big /></div>
      <div className="split">
        <div className="grid weapons">
          {list.map(x => (
            <button key={x.id} className={`tile ${sel === x.id ? 'sel' : ''} ${p.weapons[x.id] ? '' : 'locked'}`} style={{ '--rc': RARITIES[x.rarity].color }} onClick={() => { sfx('click'); setSel(x.id); }}>
              <WeaponIcon id={x.id} size={54} />
              <div className="tile-name">{x.name}</div>
              {p.weapons[x.id] ? <div className="stars">{'★'.repeat(p.weapons[x.id])}</div> : <div className="price-sm"><Bones n={x.price} /></div>}
              {p.weapon === x.id && <div className="tag-eq">EQUIPADA</div>}
            </button>
          ))}
        </div>
        <div className="detail">
          <div className="detail-head">
            <PetPreview dogId={p.dog} skin={p.skinSel[p.dog] || 0} hat={p.hat} collar={p.collar} weaponId={w.id} weaponLevel={Math.max(1, lv)} size={132} controls={false} badge={!lv ? 'PRÉVIA' : null} />
            <div>
              <WeaponIcon id={w.id} size={68} />
              <h2>{w.name}</h2>
              <Rarity r={w.rarity} /> <span className="type">{w.type === 'real' ? 'Arma real' : 'Arma criativa'}</span>
            </div>
          </div>
          <p className="desc">{w.desc}</p>
          <div className="wstats">
            <div>Dano <b>{s.dmg.toFixed(1)}{s.count > 1 ? ` x${s.count}` : ''}</b></div>
            <div>Cadência <b>{s.rate.toFixed(1)}/s</b></div>
            <div>Alcance <b>{s.range}</b></div>
            <div>Velocidade <b>{s.speed}</b></div>
          </div>
          {specials.length > 0 && <div className="specials">{specials.map(x => <span key={x}>{x}</span>)}</div>}
          <div className="variants">
            {RARITY_ORDER.map((r, i) => <div key={r} className={`variant ${lv >= i + 1 ? 'on' : ''}`} title={i < 5 ? `Visual no nível ${i + 1}` : 'Visual da evolução'}><WeaponIcon id={w.id} variant={r} size={40} /></div>)}
          </div>
          {w.evo && <div className="ability frame-mini"><Icon name="evo" size={36} /><div><b>Evolução: {w.evo.name}</b><div>{w.evo.desc}</div><div className="cd">Aparece como carta durante a partida (a partir da onda 3).</div></div></div>}
          {lv ? (
            <div className="buy-row">
              <Btn disabled={p.weapon === w.id} onClick={() => { update(q => { q.weapon = w.id; }); pushLoadout(); toast(`${w.name} equipada!`); }}>{p.weapon === w.id ? 'EQUIPADA' : 'EQUIPAR'}</Btn>
              {lv < WEAPON_MAX_LEVEL ? (
                <Btn color="green" disabled={p.bones < upCost} onClick={() => setConfirm({
                  title: `Melhorar ${w.name} para Nível ${lv + 1}`,
                  subtitle: 'Aumenta o dano, atributos e evolui o visual da arma.',
                  price: upCost,
                  preview: <WeaponIcon id={w.id} variant={RARITY_ORDER[Math.min(4, lv)]} size={96} />,
                  confirmLabel: 'CONFIRMAR MELHORIA',
                  run: () => { const ok = upgradeWeapon(w.id); buyFx(ok); if (ok) { toast(`${w.name} subiu para o nível ${lv + 1}!`, '#60ff90'); pushLoadout(); } },
                })}>MELHORAR NV {lv + 1} <Bones n={upCost} /></Btn>
              ) : <span className="maxed">NÍVEL MÁXIMO</span>}
            </div>
          ) : (
            <Btn disabled={p.bones < w.price} onClick={() => setConfirm({
              title: `Desbloquear ${w.name}`,
              subtitle: w.desc,
              price: w.price,
              preview: <PetPreview dogId={p.dog} skin={p.skinSel[p.dog] || 0} hat={p.hat} collar={p.collar} weaponId={w.id} weaponLevel={1} size={136} controls={false} />,
              run: () => { const ok = buyWeapon(w.id); buyFx(ok); if (ok) { toast(`${w.name} desbloqueada!`, '#60ff90'); pushLoadout(); } },
            })}>DESBLOQUEAR <Bones n={w.price} /></Btn>
          )}
        </div>
      </div>
      <ConfirmModal info={confirm} bones={p.bones} onCancel={() => setConfirm(null)} onConfirm={() => { const fn = confirm?.run; setConfirm(null); if (fn) fn(); }} />
    </Frame>
  );
}

const CHEST_SPRITE = {
  chest_basic: { closed: 'crate_wood', open: 'crate_open' },
  chest_gold: { closed: 'chest_gold', open: 'chest_open_gold' },
  chest_myth: { closed: 'chest_royal', open: 'chest_open_royal' },
};

// ------------------------------------------------------------ LOJA
function Shop() {
  const p = useStore(profile);
  const [tab, setTab] = useState('chests');
  const [selHat, setSelHat] = useState(p.hat || 'none');
  const [selDance, setSelDance] = useState(DANCES[1]?.id || DANCES[0].id);
  const [reveal, setReveal] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const hatObj = HAT_MAP[selHat] || HATS[0];
  const haveHat = p.hats.includes(hatObj.id);
  const usingHat = p.hat === hatObj.id;
  return (
    <Frame title="LOJA DO SEU ZÉ" onClose={close} wide>
      <div className="tabs">{[['chests', 'Baús de Armas'], ['hats', 'Chapéus'], ['dances', 'Danças'], ['maps', 'Mapas']].map(([k, l]) => <Btn key={k} small color={tab === k ? 'gold' : 'gray'} onClick={() => setTab(k)}>{l}</Btn>)}<span className="spacer" /><Bones n={p.bones} big /></div>
      {tab === 'chests' && (
        <div className="row-cards">
          {CHESTS.map(c => {
            const sp = CHEST_SPRITE[c.id] || CHEST_SPRITE.chest_basic;
            const closedUrl = frameURL('items', sp.closed, 0, 180);
            const openUrl = frameURL('items', sp.open, 0, 200);
            return (
              <div key={c.id} className="shop-card frame-mini">
                {closedUrl ? <img className="chest-art" src={closedUrl} alt="" /> : <Icon name="chest" size={64} />}
                <h3>{c.name}</h3>
                <p>{c.desc}</p>
                <div className="odds">{Object.entries(c.weights).map(([r, v]) => <span key={r} style={{ color: RARITIES[r].color }}>{RARITIES[r].name} {Math.round(v / Object.values(c.weights).reduce((a, b) => a + b, 0) * 100)}%</span>)}</div>
                <Btn disabled={p.bones < c.price} onClick={() => setConfirm({
                  title: `Abrir ${c.name}`,
                  subtitle: c.desc,
                  price: c.price,
                  preview: openUrl ? <img className="chest-art big" src={openUrl} alt="" /> : <Icon name="chest" size={72} />,
                  confirmLabel: 'ABRIR BAÚ',
                  run: () => { const r = openChest(c.id); buyFx(!!r); if (r) setReveal({ ...r, chestId: c.id }); },
                })}>ABRIR <Bones n={c.price} /></Btn>
              </div>
            );
          })}
        </div>
      )}
      {tab === 'hats' && (
        <div className="split">
          <div className="grid hats">
            {HATS.map(h => {
              const have = p.hats.includes(h.id);
              return (
                <button key={h.id} className={`tile ${selHat === h.id ? 'sel' : ''} ${have ? '' : 'locked-soft'}`} onClick={() => { sfx('click'); setSelHat(h.id); }}>
                  {h.id !== 'none' ? <img className="px" src={hatURL(h.id, 6)} alt="" /> : <div className="soon-box" style={{ width: 48, height: 42 }}>—</div>}
                  <div className="tile-name">{h.name}</div>
                  {p.hat === h.id && <div className="tag-eq">USANDO</div>}
                  {have ? <div className="stars">{p.hat === h.id ? 'EM USO' : 'ADQUIRIDO'}</div> : <div className="price-sm"><Bones n={h.price} /></div>}
                </button>
              );
            })}
          </div>
          <div className="detail shop-preview-pane">
            <PetPreview
              dogId={p.dog} skin={p.skinSel[p.dog] || 0} hat={hatObj.id} collar={p.collar}
              weaponId={p.weapon} weaponLevel={p.weapons[p.weapon] || 1} size={185}
              badge={!haveHat ? 'PRÉVIA NO SEU PET' : usingHat ? 'EQUIPADO' : 'JÁ ADQUIRIDO'}
            />
            <h2>{hatObj.name}</h2>
            <div className="note">Visualizando em <b>{p.name || DOG_MAP[p.dog]?.name}</b> ({DOG_MAP[p.dog]?.name}). Toque nos chapéus ao lado para experimentar antes de comprar!</div>
            {haveHat ? (
              <Btn color={usingHat ? 'gray' : 'blue'} disabled={usingHat} onClick={() => { buyFx(buyHat(hatObj.id)); pushLoadout(); toast(hatObj.id === 'none' ? 'Chapéu removido.' : `${hatObj.name} equipado!`); }}>
                {usingHat ? 'EM USO NO SEU PET' : hatObj.id === 'none' ? 'TIRAR CHAPÉU' : 'EQUIPAR NO PET'}
              </Btn>
            ) : (
              <Btn color="green" disabled={p.bones < hatObj.price} onClick={() => setConfirm({
                title: `Comprar ${hatObj.name}`,
                subtitle: ` Fica disponível para todos os seus cachorros no lobby e nas partidas.`,
                price: hatObj.price,
                preview: <PetPreview dogId={p.dog} skin={p.skinSel[p.dog] || 0} hat={hatObj.id} collar={p.collar} weaponId={p.weapon} weaponLevel={p.weapons[p.weapon] || 1} size={145} controls={false} />,
                run: () => { const ok = buyHat(hatObj.id); buyFx(ok); if (ok) { pushLoadout(); toast(`${hatObj.name} comprado e equipado!`, '#60ff90'); } },
              })}>COMPRAR CHAPÉU <Bones n={hatObj.price} /></Btn>
            )}
          </div>
        </div>
      )}
      {tab === 'dances' && (() => {
        const owned = ownedDances(p);
        const d = DANCE_MAP[selDance] || DANCES[0];
        const have = owned.includes(d.id);
        const skin = p.skinSel[p.dog] || 0;
        return (
          <div className="split">
            <div className="grid hats">
              {DANCES.map(x => {
                const hv = owned.includes(x.id);
                return (
                  <button key={x.id} className={`tile ${selDance === x.id ? 'sel' : ''} ${hv ? '' : 'locked-soft'}`} onClick={() => { sfx('click'); setSelDance(x.id); }}>
                    <div className="dance-tile-icon">{x.icon}</div>
                    <div className="tile-name">{x.name}</div>
                    {hv ? <div className="stars">{x.price ? 'ADQUIRIDA' : 'GRÁTIS'}</div> : <div className="price-sm"><Bones n={x.price} /></div>}
                  </button>
                );
              })}
            </div>
            <div className="detail shop-preview-pane">
              <DancePreview dogId={p.dog} skin={skin} danceId={d.id} size={200} />
              <h2>{d.icon} {d.name}</h2>
              <div className="note">{d.desc} Funciona em todos os seus cachorros. No jogo, aperte <b>B</b> (ou o botão DANÇAR no celular) para escolher a dança; andar ou atirar para de dançar.</div>
              {have ? (
                <Btn color="gray" disabled>JÁ É SUA</Btn>
              ) : (
                <Btn color="green" disabled={p.bones < d.price} onClick={() => setConfirm({
                  title: `Comprar ${d.name}`,
                  subtitle: ' Fica disponível para todos os seus cachorros no lobby, na Praça e nas partidas.',
                  price: d.price,
                  preview: <DancePreview dogId={p.dog} skin={skin} danceId={d.id} size={150} />,
                  run: () => { const ok = buyDance(d.id); buyFx(ok); if (ok) toast(`${d.name} comprada! Aperte B para dançar.`, '#60ff90'); },
                })}>COMPRAR DANÇA <Bones n={d.price} /></Btn>
              )}
            </div>
          </div>
        );
      })()}
      {tab === 'maps' && (
        <div className="row-cards">
          {MAPS.map(m => {
            const un = mapUnlocked(m.id);
            return (
              <div key={m.id} className="shop-card frame-mini">
                <div className={`map-thumb t-${m.layout}`} style={{ width: '100%' }} />
                <h3>{m.name}</h3><p>{m.desc}</p>
                {un ? <span className="maxed">DESBLOQUEADO</span> : (
                  <>
                    <div className="note">Alcance a onda {m.unlockWave} ou compre:</div>
                    <Btn disabled={p.bones < m.price} onClick={() => setConfirm({
                      title: `Desbloquear mapa: ${m.name}`,
                      subtitle: m.desc,
                      price: m.price,
                      run: () => { const ok = buyMap(m.id); buyFx(ok); if (ok) toast(`Mapa ${m.name} desbloqueado!`, '#60ff90'); },
                    })}>COMPRAR <Bones n={m.price} /></Btn>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
      {reveal && (
        <div className="reveal" onClick={() => setReveal(null)}>
          <div className="reveal-box" style={{ '--rc': RARITIES[reveal.weapon.rarity].color }}>
            <div className="reveal-rays" />
            {frameURL('items', (CHEST_SPRITE[reveal.chestId] || CHEST_SPRITE.chest_gold).open, 0, 200) && (
              <img className="chest-art reveal-chest" src={frameURL('items', (CHEST_SPRITE[reveal.chestId] || CHEST_SPRITE.chest_gold).open, 0, 200)} alt="" />
            )}
            <WeaponIcon id={reveal.weapon.id} size={140} />
            <h2>{reveal.weapon.name}</h2>
            <Rarity r={reveal.weapon.rarity} />
            <p>{reveal.dup ? <>Repetida! Você recebeu <Bones n={reveal.refund} /> de volta (e talvez um nível extra).</> : 'Nova arma desbloqueada no Arsenal!'}</p>
            <Btn onClick={() => setReveal(null)}>OBA!</Btn>
          </div>
        </div>
      )}
      <ConfirmModal info={confirm} bones={p.bones} onCancel={() => setConfirm(null)} onConfirm={() => { const fn = confirm?.run; setConfirm(null); if (fn) fn(); }} />
    </Frame>
  );
}

// ------------------------------------------------------------ ACADEMIA
function Academy() {
  const p = useStore(profile);
  const [confirm, setConfirm] = useState(null);
  return (
    <Frame title="ACADEMIA CANINA — MELHORIAS PERMANENTES" onClose={close} wide>
      <div className="tabs"><span className="note">Melhorias permanentes valem para todos os seus cachorros.</span><span className="spacer" /><Bones n={p.bones} big /></div>
      <div className="perm-list">
        {PERMS.map(pm => {
          const lv = p.perms[pm.id] || 0;
          const cost = permCost(pm, lv);
          return (
            <div key={pm.id} className="perm frame-mini">
              <Icon name={pm.icon} size={40} />
              <div className="perm-info"><b>{pm.name}</b><div>{pm.desc}</div>
                <div className="pips">{Array.from({ length: pm.max }, (_, i) => <i key={i} className={i < lv ? 'on' : ''} />)}</div></div>
              {lv < pm.max ? (
                <Btn disabled={p.bones < cost} onClick={() => setConfirm({
                  title: `Treinar ${pm.name} (Nível ${lv + 1}/${pm.max})`,
                  subtitle: pm.desc,
                  price: cost,
                  preview: <Icon name={pm.icon} size={64} />,
                  confirmLabel: 'CONFIRMAR TREINO',
                  run: () => { const ok = buyPerm(pm.id); buyFx(ok); if (ok) { pushLoadout(); toast(`${pm.name} nível ${lv + 1}!`, '#60ff90'); } },
                })}>TREINAR <Bones n={cost} /></Btn>
              ) : <span className="maxed">MÁXIMO</span>}
            </div>
          );
        })}
      </div>
      <ConfirmModal info={confirm} bones={p.bones} onCancel={() => setConfirm(null)} onConfirm={() => { const fn = confirm?.run; setConfirm(null); if (fn) fn(); }} />
    </Frame>
  );
}

// ------------------------------------------------------------ MISSÕES
function Missions() {
  const p = useStore(profile);
  useEffect(() => { ensureDaily(); }, []);
  const [tab, setTab] = useState('daily');
  return (
    <Frame title="MURAL DE MISSÕES" onClose={close} wide>
      <div className="tabs">{[['daily', 'Missões Diárias'], ['ach', 'Conquistas']].map(([k, l]) => <Btn key={k} small color={tab === k ? 'gold' : 'gray'} onClick={() => setTab(k)}>{l}</Btn>)}</div>
      {tab === 'daily' && (
        <div className="mission-list">
          <div className="note">Novas missões todos os dias. Progresso conta ao final de cada partida.</div>
          {(p.daily?.missions || []).map((m, i) => (
            <div key={i} className={`mission frame-mini ${m.claimed ? 'done' : ''}`}>
              <Icon name="scroll" size={36} />
              <div className="m-info"><b>{m.text}</b><Bar value={m.progress} max={m.goal} color="#ffd040" h={10} label={`${Math.floor(m.progress)}/${m.goal}`} /></div>
              {m.claimed ? <span className="maxed">RESGATADA</span> : <Btn disabled={m.progress < m.goal} onClick={() => buyFx(claimMission(i))}>RESGATAR <Bones n={m.reward} /></Btn>}
            </div>
          ))}
        </div>
      )}
      {tab === 'ach' && (
        <div className="mission-list">
          {ACHIEVEMENTS.map(a => {
            const st = p.achievements[a.id];
            const prog = achievementProgress(a, p);
            return (
              <div key={a.id} className={`mission frame-mini ${st === 'claimed' ? 'done' : ''}`}>
                <Icon name="trophy" size={36} />
                <div className="m-info"><b>{a.name}</b> <span className="cd">{a.desc}</span><Bar value={prog} max={a.goal} color="#b070ff" h={8} label={`${Math.floor(prog)}/${a.goal}`} /></div>
                {st === 'claimed' ? <span className="maxed">OK</span> : <Btn disabled={st !== 'ready'} onClick={() => buyFx(claimAchievement(a.id))}><Bones n={a.reward} /></Btn>}
              </div>
            );
          })}
        </div>
      )}
    </Frame>
  );
}

// ------------------------------------------------------------ ESTATÍSTICAS
function Stats() {
  const p = useStore(profile);
  const s = p.stats;
  const [tab, setTab] = useState('geral');
  const [board, setBoard] = useState(null);
  useEffect(() => { if (tab === 'rank') fetchLeaderboard().then(rows => setBoard(rows)).catch(() => setBoard([])); }, [tab]);
  const fav = Object.entries(s.dogRuns || {}).sort((a, b) => b[1] - a[1])[0];
  return (
    <Frame title="SALA DE TROFÉUS — ESTATÍSTICAS" onClose={close} wide>
      <div className="tabs">{[['geral', 'Geral'], ['bestiario', 'Bestiário Felino'], ['rank', 'Ranking Global']].map(([k, l]) => <Btn key={k} small color={tab === k ? 'gold' : 'gray'} onClick={() => setTab(k)}>{l}</Btn>)}</div>
      {tab === 'geral' && (
        <div className="stats-grid">
          {[['Partidas', s.runs], ['Melhor onda', s.bestWave], ['Melhor pontuação', s.bestScore.toLocaleString('pt-BR')], ['Gatos derrotados', s.kills.toLocaleString('pt-BR')],
            ['Chefes derrotados', s.bossKills], ['Mini-chefes + chefes', s.bosses], ['Rainha derrotada', s.queenKills], ['Partidas co-op', s.coopRuns],
            ['Aliados revividos', s.revives], ['Habilidades usadas', s.abilities], ['Esquivas', s.dodges], ['Cartas escolhidas', s.cards],
            ['Tempo jogado', fmtTime(s.minutes * 60)], ['Ossinhos ganhos', s.bonesTotal.toLocaleString('pt-BR')], ['Dano causado', Math.round(s.dmgDealt).toLocaleString('pt-BR')],
            ['Cachorro favorito', fav ? DOG_MAP[fav[0]]?.name : '—']].map(([l, v]) => <div key={l} className="stat-box frame-mini"><span>{l}</span><b>{v}</b></div>)}
          <div className="stat-box frame-mini wide2"><span>Melhor onda por mapa</span>{MAPS.map(m => <div key={m.id} className="kv">{m.name}<b>{s.bestWaveByMap[m.id] || 0}</b></div>)}</div>
        </div>
      )}
      {tab === 'bestiario' && (
        <div className="grid bestiary">
          {[...CATS, ...BOSSES].map(c => {
            const k = s.killsByType[c.id] || 0;
            const art = catArt(c.id).id;
            return (
              <div key={c.id} className={`tile ${k ? '' : 'locked'}`}>
                <Portrait id={art} size={58} />
                <div className="tile-name">{c.name}</div>
                <div className="price-sm">{k} derrotados</div>
                {k > 0 && c.desc && <div className="tip">{c.desc}</div>}
              </div>
            );
          })}
        </div>
      )}
      {tab === 'rank' && (
        <div className="board">
          {!board ? <div className="note">Carregando...</div> : board.length === 0 ? <div className="note">Nenhuma partida registrada ainda (ou servidor indisponível).</div> : (
            <table><thead><tr><th>#</th><th>Jogador</th><th>Onda</th><th>Pontos</th><th>Cachorro</th></tr></thead>
              <tbody>{board.map((r, i) => <tr key={i}><td>{i + 1}</td><td>{r.name}</td><td>{r.wave}</td><td>{r.score.toLocaleString('pt-BR')}</td><td>{DOG_MAP[r.dog]?.name || r.dog}</td></tr>)}</tbody></table>
          )}
        </div>
      )}
    </Frame>
  );
}

// ------------------------------------------------------------ MULTIPLAYER
function Multiplayer() {
  const net = useStore(netState);
  const p = useStore(profile);
  const [code, setCode] = useState('');
  useEffect(() => { connect(); }, []);
  const room = net.room;
  if (net.status !== 'online') {
    return (
      <Frame title="PORTAL ONLINE — MULTIPLAYER" onClose={close}>
        <div className="mp-center">
          <p>{net.status === 'connecting' ? 'Conectando ao servidor...' : 'Sem conexão com o servidor multiplayer.'}</p>
          {net.error && <p className="err">{net.error}</p>}
          <Btn onClick={connect}>TENTAR NOVAMENTE</Btn>
          <p className="note">{net.mode === 'p2p' ? 'O co-op usa conexão direta entre navegadores. Verifique sua internet.' : 'Para jogar com um amigo pela internet, os dois precisam abrir o jogo pelo mesmo servidor (ex.: http://IP-DO-SERVIDOR:3000).'}</p>
        </div>
      </Frame>
    );
  }
  if (!room) {
    return (
      <Frame title="PORTAL ONLINE — MULTIPLAYER" onClose={close}>
        <div className="mp-center">
          <p>Jogue em dupla (até 4 cães!) contra as mesmas hordas de gatos. A dificuldade aumenta com o número de jogadores.</p>
          {net.mode === 'p2p' && <p className="note">Neste site o co-op é direto entre navegadores: quem cria a sala hospeda a partida — mantenha a aba do jogo aberta e em primeiro plano.</p>}
          <Btn onClick={createRoom}>CRIAR SALA</Btn>
          <div className="join-row">
            <input value={code} maxLength={5} placeholder="CÓDIGO" onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} onKeyDown={e => { if (e.key === 'Enter' && code.length === 5) joinRoom(code); }} />
            <Btn color="blue" disabled={code.length !== 5} onClick={() => joinRoom(code)}>ENTRAR NA SALA</Btn>
          </div>
          <div className="ping-line">Sua conexão: <b style={{ color: net.ping < 80 ? '#60ff80' : net.ping < 160 ? '#ffd040' : '#ff6060' }}>{net.ping} ms</b></div>
        </div>
      </Frame>
    );
  }
  const me = room.players.find(x => x.id === net.id);
  const host = room.hostId === net.id;
  const allReady = room.players.every(x => x.id === room.hostId || x.ready || !x.connected);
  return (
    <Frame title={`SALA ${room.code}`} onClose={close} wide>
      <div className="room">
        <div className="room-code frame-mini">
          <span>Código da sala</span><b>{room.code}</b>
          <Btn small color="blue" onClick={() => { navigator.clipboard?.writeText(room.code); toast('Código copiado! Mande para o seu amigo.'); }}>COPIAR</Btn>
          <div className="note">Seu amigo deve abrir o jogo, ir ao Portal Online e digitar este código.</div>
        </div>
        <div className="room-players">
          {room.players.map(x => (
            <div key={x.id} className={`room-player frame-mini ${x.ready || x.id === room.hostId ? 'ready' : ''}`}>
              <Portrait id={x.loadout.dogId} size={64} />
              <div className="rp-info">
                <b>{x.name}{x.id === room.hostId ? ' 👑' : ''}{x.id === net.id ? ' (você)' : ''}</b>
                <div>{DOG_MAP[x.loadout.dogId]?.name} • {WEAPON_MAP[x.loadout.weaponId]?.name} {'★'.repeat(x.loadout.weaponLevel)}</div>
                <div className="rp-status">{!x.connected ? <span style={{ color: '#ff6060' }}>DESCONECTADO</span> : x.id === room.hostId ? <span style={{ color: '#ffd040' }}>ANFITRIÃO</span> : x.ready ? <span style={{ color: '#60ff80' }}>PRONTO</span> : <span style={{ color: '#aaa' }}>ESCOLHENDO...</span>}
                  <span className="ping-sm" style={{ color: x.ping < 80 ? '#60ff80' : x.ping < 160 ? '#ffd040' : '#ff6060' }}> ● {x.ping}ms</span></div>
              </div>
              <WeaponIcon id={x.loadout.weaponId} size={46} />
            </div>
          ))}
          {Array.from({ length: room.max - room.players.length }, (_, i) => <div key={'e' + i} className="room-player frame-mini empty">Aguardando jogador...</div>)}
        </div>
        <div className="room-side">
          <div className="note">Troque de cachorro e arma no Canil e no Arsenal — sua escolha aparece aqui automaticamente. Você pode andar pelo lobby com os outros jogadores.</div>
          <div className="room-map">
            <b>Mapa:</b>
            {host ? (
              <select value={room.mapId} onChange={e => setRoomMap(e.target.value, room.eventId, room.mode, room.mutators)}>
                {MAPS.map(m => <option key={m.id} value={m.id} disabled={!mapUnlocked(m.id)}>{m.name}{mapUnlocked(m.id) ? '' : ' (bloqueado)'}</option>)}
              </select>
            ) : <span>{MAPS.find(m => m.id === room.mapId)?.name}</span>}
          </div>
          <ModePicker online disabled={!host} mode={room.mode || 'classic'} setMode={m => setRoomMap(room.mapId, room.eventId, m, room.mutators || [], room.bossId, room.bossType)}
            mutators={room.mutators || []} setMutators={mu => setRoomMap(room.mapId, room.eventId, room.mode || 'classic', mu, room.bossId, room.bossType)} />
          {room.mode === 'versus' && <div className="note" style={{ color: '#ff9a50' }}>No Versus, o anfitrião ({room.players.find(x => x.id === room.hostId)?.name}) é o Rei dos Gatos e os outros são os cachorros.</div>}
          {room.mode === 'catboss' && (() => {
            const effBossId = room.bossId || room.hostId;
            const canPickBoss = host || effBossId === net.id;
            const curBoss = PLAYABLE_BOSS_MAP[room.bossType] || PLAYABLE_BOSS_MAP.rei_maine;
            const bArt = id => (id === 'persa_gordo' ? 'persa' : id === 'siames_sombra' ? 'siames' : id);
            return (
              <div className="room-boss-box frame-mini">
                <div className="rbb-head">😾 <b>MODO SEJA O CHEFÃO</b> — uma pessoa controla um Gato Chefão gigante e tenta matar os cachorros!</div>
                <div className="rbb-who">
                  <span>Quem será o Chefão:</span>
                  {room.players.map(pl => (
                    <button key={pl.id} type="button" disabled={!host} className={`rbb-pl ${effBossId === pl.id ? 'sel' : ''}`}
                      onClick={() => { sfx('click'); setRoomMap(room.mapId, room.eventId, room.mode, room.mutators || [], pl.id, room.bossType); }}>
                      {effBossId === pl.id ? '😾 ' : '🐶 '}{pl.name}
                    </button>
                  ))}
                </div>
                <div className="boss-picker">
                  {PLAYABLE_BOSSES.map(b => (
                    <button key={b.id} type="button" disabled={!canPickBoss} className={`bp-card ${curBoss.id === b.id ? 'sel' : ''}`}
                      onClick={() => { sfx('click'); setRoomBossType(b.id); }}>
                      <Portrait id={bArt(b.id)} size={42} />
                      <b>{b.name}</b>
                      <small>{b.role}</small>
                    </button>
                  ))}
                </div>
                <div className="note">Poderes de <b>{curBoss.name}</b>: Tiro <b>{curBoss.primary}</b> • ESPAÇO <b>{curBoss.s1.name}</b> • SHIFT <b>{curBoss.s2.name}</b> • E <b>{curBoss.s3.name}</b></div>
              </div>
            );
          })()}
          {host && <label className="check"><input type="checkbox" checked={!!room.eventId} onChange={e => setRoomMap(room.mapId, e.target.checked ? eventState().ev.id : null, room.mode, room.mutators, room.bossId, room.bossType)} /> Jogar o evento da semana ({eventState().ev.name})</label>}
          {!host && room.eventId && <div className="note" style={{ color: '#ff80c0' }}>Evento ativo: {EVENTS.find(e => e.id === room.eventId)?.name}</div>}
          <div className="room-buttons">
            {!host && <Btn color={me?.ready ? 'gray' : 'green'} onClick={() => setReady(!me?.ready)}>{me?.ready ? 'CANCELAR PRONTO' : 'ESTOU PRONTO!'}</Btn>}
            {host && <Btn disabled={!allReady} onClick={startRoom}>{allReady ? 'INICIAR PARTIDA' : 'AGUARDANDO TODOS FICAREM PRONTOS'}</Btn>}
            <Btn color="red" onClick={leaveRoom}>SAIR DA SALA</Btn>
          </div>
          {room.players.length === 1 && host && <div className="note">Você pode iniciar sozinho também, mas é mais divertido com um amigo!</div>}
          {host && netState.get().mode === 'p2p' && (('ontouchstart' in window) || navigator.maxTouchPoints > 0) && <div className="note" style={{ color: '#ff9a50' }}>Você está no celular e é o anfitrião: a partida roda no seu aparelho. Não minimize o jogo nem bloqueie a tela, senão a sala cai para todos. Se possível, deixe alguém no PC criar a sala.</div>}
        </div>
      </div>
      {void p}
    </Frame>
  );
}

// ------------------------------------------------------------ EVENTOS
function Events({ engine }) {
  useStore(profile);
  const s = eventState();
  const ms = 7 * 86400000 - (Date.now() % (7 * 86400000));
  return (
    <Frame title="ÁREA DE EVENTOS" onClose={close}>
      <div className="event">
        <Icon name="star" size={64} />
        <h2>{s.ev.name}</h2>
        <p>{s.ev.desc}</p>
        <div className="note">Termina em {Math.floor(ms / 86400000)}d {Math.floor(ms / 3600000) % 24}h. Objetivo: alcançar a onda {s.ev.goalWave} no evento.</div>
        <Bar value={s.best} max={s.ev.goalWave} color="#ff80c0" h={14} label={`Melhor: onda ${s.best} / ${s.ev.goalWave}`} />
        <div className="buy-row">
          <Btn onClick={() => { ui.set({ menu: 'play', playEvent: true }); }}>JOGAR O EVENTO (SOLO)</Btn>
          <Btn color="green" disabled={s.claimed || s.best < s.ev.goalWave} onClick={() => buyFx(claimEvent())}>{s.claimed ? 'RECOMPENSA RESGATADA' : <>RESGATAR <Bones n={s.ev.reward} /></>}</Btn>
        </div>
        <div className="note">No co-op, o anfitrião pode ativar o evento na sala do Portal Online.</div>
        <h3>Próximos eventos</h3>
        <div className="next-events">{EVENTS.filter(e => e.id !== s.ev.id).map(e => <span key={e.id}>{e.name}</span>)}</div>
      </div>
      {void engine}
    </Frame>
  );
}

// ------------------------------------------------------------ SALÃO (personalização)
function Salon() {
  const p = useStore(profile);
  const d = DOG_MAP[p.dog];
  const [selSkin, setSelSkin] = useState(p.skinSel[p.dog] || 0);
  const [selHat, setSelHat] = useState(p.hat || 'none');
  const [confirm, setConfirm] = useState(null);
  const skinObj = d.skins[selSkin] || d.skins[0];
  const haveSkin = (p.skins[d.id] || [0]).includes(selSkin);
  const eqSkin = (p.skinSel[d.id] || 0) === selSkin;
  const hatObj = HAT_MAP[selHat] || HATS[0];
  const haveHat = p.hats.includes(hatObj.id);
  const eqHat = p.hat === hatObj.id;
  const isPreview = !haveSkin || !haveHat || !eqSkin || !eqHat;
  return (
    <Frame title="SALÃO DE BELEZA CANINO" onClose={close} wide>
      <div className="split">
        <div className="detail shop-preview-pane">
          <PetPreview
            dogId={p.dog} skin={selSkin} hat={selHat} collar={p.collar}
            weaponId={p.weapon} weaponLevel={p.weapons[p.weapon] || 1} size={200}
            badge={!haveSkin || !haveHat ? 'PRÉVIA NO SEU PET' : isPreview ? 'TESTANDO VISUAL' : 'VISUAL ATUAL'}
          />
          <h2>{p.name || d.name}</h2>
          <div className="note">{d.name} • Pelagem <b>{skinObj.name}</b> • Chapéu <b>{hatObj.name}</b></div>
          <Bones n={p.bones} big />
          <div className="buy-row" style={{ justifyContent: 'center' }}>
            {!haveSkin && (
              <Btn color="green" disabled={p.bones < (skinObj.price || 0)} onClick={() => setConfirm({
                title: `Comprar pelagem "${skinObj.name}" (${d.name})`,
                subtitle: 'Aplica esta pelagem ao seu pet.',
                price: skinObj.price || 0,
                preview: <PetPreview dogId={p.dog} skin={selSkin} hat={selHat} collar={p.collar} weaponId={p.weapon} weaponLevel={p.weapons[p.weapon] || 1} size={145} controls={false} />,
                run: () => { const ok = buySkin(d.id, selSkin); buyFx(ok); if (ok) { pushLoadout(); toast(`Pelagem ${skinObj.name} comprada!`, '#60ff90'); } },
              })}>COMPRAR PELAGEM <Bones n={skinObj.price || 0} /></Btn>
            )}
            {haveSkin && !eqSkin && (
              <Btn color="blue" small onClick={() => { buyFx(buySkin(d.id, selSkin)); pushLoadout(); toast(`Pelagem ${skinObj.name} aplicada!`); }}>USAR PELAGEM</Btn>
            )}
            {!haveHat && (
              <Btn color="green" disabled={p.bones < hatObj.price} onClick={() => setConfirm({
                title: `Comprar ${hatObj.name}`,
                subtitle: 'Disponível para todos os seus cachorros.',
                price: hatObj.price,
                preview: <PetPreview dogId={p.dog} skin={selSkin} hat={selHat} collar={p.collar} weaponId={p.weapon} weaponLevel={p.weapons[p.weapon] || 1} size={145} controls={false} />,
                run: () => { const ok = buyHat(hatObj.id); buyFx(ok); if (ok) { pushLoadout(); toast(`${hatObj.name} comprado e equipado!`, '#60ff90'); } },
              })}>COMPRAR CHAPÉU <Bones n={hatObj.price} /></Btn>
            )}
            {haveHat && !eqHat && (
              <Btn color="blue" small onClick={() => { buyFx(buyHat(hatObj.id)); pushLoadout(); toast(hatObj.id === 'none' ? 'Chapéu removido.' : `${hatObj.name} equipado!`); }}>{hatObj.id === 'none' ? 'TIRAR CHAPÉU' : 'USAR CHAPÉU'}</Btn>
            )}
            {isPreview && (
              <Btn color="gray" small onClick={() => { sfx('click'); setSelSkin(p.skinSel[p.dog] || 0); setSelHat(p.hat || 'none'); }}>RESETAR PRÉVIA</Btn>
            )}
          </div>
        </div>
        <div className="detail">
          <h3>Pelagem de {d.name}</h3>
          <div className="skins">
            {d.skins.map((s, i) => {
              const have = (p.skins[d.id] || [0]).includes(i);
              const eq = (p.skinSel[d.id] || 0) === i;
              return (
                <button key={i} type="button" className={`skin-chip ${selSkin === i ? 'sel' : ''} ${have ? 'owned' : ''}`} onClick={() => { sfx('click'); setSelSkin(i); }}>
                  <span className="skin-dot" style={{ background: `linear-gradient(135deg, ${s.fur} 50%, ${s.belly || s.fur2} 50%)` }} />
                  <span>{s.name}</span>
                  {eq ? <em className="chip-tag">EM USO</em> : have ? <em className="chip-tag ok">SEU</em> : s.price ? <Bones n={s.price} /> : null}
                </button>
              );
            })}
          </div>
          <h3>Chapéu</h3>
          <div className="grid hats small">
            {HATS.map(h => {
              const have = p.hats.includes(h.id);
              return (
                <button key={h.id} className={`tile ${selHat === h.id ? 'sel' : ''} ${have ? '' : 'locked-soft'}`} onClick={() => { sfx('click'); setSelHat(h.id); }}>
                  {h.id !== 'none' ? <img className="px" src={hatURL(h.id, 5)} alt="" /> : <span>—</span>}
                  <div className="tile-name">{h.name}</div>
                  {p.hat === h.id && <div className="tag-eq">USANDO</div>}
                  {!have ? <div className="price-sm"><Bones n={h.price} /></div> : <div className="stars">{p.hat === h.id ? 'EM USO' : 'SEU'}</div>}
                </button>
              );
            })}
          </div>
          <div className="note">Toque em qualquer item para ver como fica no seu pet antes de confirmar a compra. Os cosméticos aparecem para os seus amigos no co-op!</div>
        </div>
      </div>
      <ConfirmModal info={confirm} bones={p.bones} onCancel={() => setConfirm(null)} onConfirm={() => { const fn = confirm?.run; setConfirm(null); if (fn) fn(); }} />
    </Frame>
  );
}

// ------------------------------------------------------------ JOGAR (seleção de mapa)
function PlayMenu({ engine }) {
  const p = useStore(profile);
  const fromEvent = useStore(ui, s => s.playEvent);
  const [mapId, setMapId] = useState(MAPS.filter(m => mapUnlocked(m.id)).slice(-1)[0]?.id || 'park');
  const [ev, setEv] = useState(!!fromEvent);
  const [gmode, setGmode] = useState('classic');
  const [muts, setMuts] = useState([]);
  const [bossType, setBossType] = useState('rei_maine');
  const s = eventState();
  const daily = gmode === 'daily';
  const isCatBoss = gmode === 'catboss';
  const curBoss = PLAYABLE_BOSS_MAP[bossType] || PLAYABLE_BOSS_MAP.rei_maine;
  const bArt = id => (id === 'persa_gordo' ? 'persa' : id === 'siames_sombra' ? 'siames' : id);
  const go = () => {
    ui.set({ menu: null, playEvent: false });
    if (daily) { const d = dailySetup(); engine.startSolo(d.mapId, null, { mode: 'daily', seed: d.seed, mutators: d.mutators, day: d.day }); }
    else engine.startSolo(mapId, ev && !isCatBoss ? s.ev.id : null, { mode: gmode, mutators: muts, bossType });
  };
  return (
    <Frame title="ESCOLHA O MODO E A ARENA" onClose={() => ui.set({ menu: null, playEvent: false })} wide>
      <ModePicker mode={gmode} setMode={setGmode} mutators={muts} setMutators={setMuts} />
      {isCatBoss && (
        <div className="room-boss-box frame-mini" style={{ marginBottom: 10 }}>
          <div className="rbb-head">😾 <b>ESCOLHA QUAL GATO CHEFÃO VOCÊ VAI CONTROLAR</b> <span className="note">(No modo solo você enfrenta 3 Cães Heróis IA; no Portal Online você joga contra seus amigos!)</span></div>
          <div className="boss-picker">
            {PLAYABLE_BOSSES.map(b => (
              <button key={b.id} type="button" className={`bp-card ${bossType === b.id ? 'sel' : ''}`} onClick={() => { sfx('click'); setBossType(b.id); }}>
                <Portrait id={bArt(b.id)} size={44} />
                <b>{b.name}</b>
                <small>{b.role}</small>
              </button>
            ))}
          </div>
          <div className="note">Poderes de <b>{curBoss.name}</b>: Tiro <b>{curBoss.primary}</b> • ESPAÇO <b>{curBoss.s1.name}</b> • SHIFT <b>{curBoss.s2.name}</b> • E <b>{curBoss.s3.name}</b></div>
        </div>
      )}
      {daily ? <DailyPanel /> : (
      <div className="maps">
        {MAPS.map(m => {
          const un = mapUnlocked(m.id);
          return (
            <button key={m.id} className={`map-card frame-mini ${mapId === m.id ? 'sel' : ''} ${un ? '' : 'locked'}`} onClick={() => { if (un) { setMapId(m.id); sfx('click'); } else sfx('error'); }}>
              <div className={`map-thumb t-${m.layout}`} />
              <h3>{m.name}</h3>
              <p>{m.desc}</p>
              <div className="note">{m.hazard}</div>
              {un ? <div className="kv">Recorde<b>onda {p.stats.bestWaveByMap[m.id] || 0}</b></div> : <div className="kv locked-txt">Alcance a onda {m.unlockWave} ou compre na Loja</div>}
            </button>
          );
        })}
      </div>
      )}
      <div className="play-row">
        <div className="loadout-sum frame-mini">
          {isCatBoss ? (
            <><Portrait id={bArt(curBoss.id)} size={48} /><b>😾 {curBoss.name}</b><span className="note">({curBoss.role})</span></>
          ) : (
            <><Portrait id={p.dog} size={48} /><b>{DOG_MAP[p.dog].name}</b><WeaponIcon id={p.weapon} size={42} /><b>{WEAPON_MAP[p.weapon].name} {'★'.repeat(p.weapons[p.weapon] || 1)}</b></>
          )}
        </div>
        {!daily && !isCatBoss && <label className="check"><input type="checkbox" checked={ev} onChange={e => setEv(e.target.checked)} /> Evento da semana: {s.ev.name}</label>}
        <Btn onClick={go}>{daily ? 'JOGAR O DESAFIO!' : isCatBoss ? 'CAÇAR OS CACHORROS!' : `JOGAR ${MODE_MAP[gmode].name.toUpperCase()}!`}</Btn>
      </div>
    </Frame>
  );
}

// ------------------------------------------------------------ CONFIGURAÇÕES
function Settings({ engine }) {
  const p = useStore(profile);
  const s = p.settings;
  return (
    <Frame title="CONFIGURAÇÕES" onClose={close}>
      <div className="pause">
        <AccountPanel engine={engine} />
        <VolumeSliders settings={s} />
        <FireModePicker value={s.fireMode} />
        <div className="fire-modes">
          <b>Controles na tela (celular / tablet)</b>
          {[['auto', 'Automático (detecta toque)'], ['on', 'Sempre mostrar'], ['off', 'Ocultar']].map(([k, l]) => (
            <label key={k} className="check"><input type="radio" name="touchmode" checked={(s.touchControls || 'auto') === k} onChange={() => setSetting('touchControls', k)} /> {l}</label>
          ))}
        </div>
        <div className="fire-modes">
          <b>Qualidade gráfica</b>
          {[['auto', 'Automática (ajusta sozinha se travar)'], ['high', 'Alta (PC bom)'], ['low', 'Leve (celular / PC fraco)']].map(([k, l]) => (
            <label key={k} className="check"><input type="radio" name="gfxq" checked={(s.quality || 'auto') === k} onChange={() => setSetting('quality', k)} /> {l}</label>
          ))}
        </div>
        {[['autoAim', 'Mira automática no gato mais próximo'], ['shake', 'Tremor de tela'], ['lights', 'Iluminação dinâmica'], ['showNames', 'Mostrar nomes dos aliados']].map(([k, l]) => (
          <label key={k} className="check"><input type="checkbox" checked={!!s[k]} onChange={e => setSetting(k, e.target.checked)} /> {l}</label>
        ))}
        <div className="note">Seu progresso é salvo automaticamente neste navegador (ID: {p.id.slice(0, 8)}).</div>
      </div>
    </Frame>
  );
}

// ------------------------------------------------------------ PAINEL DE ADMINISTRAÇÃO
function AdminMenu({ engine }) {
  const p = useStore(profile);
  if (!isAdmin(p)) return null;
  return (
    <Frame title="👑 PAINEL DE ADMIN — CONTROLE TOTAL" onClose={close} wide>
      <div className="admin-panel">
        <div className="cloud ok">
          <span>Conta Administradora verificada: <b>{p.account?.email}</b></span>
        </div>
        <div className="admin-sec frame-mini">
          <b>DESBLOQUEIO E RECURSOS</b>
          <p className="note">Libera todas as 20 raças + skins, todas as 25 armas no nível ★5, todas as melhorias da Academia no máximo, todos os chapéus, todas as 6 arenas e 999.999 ossinhos na nuvem.</p>
          <div className="tm-row">
            <Btn color="gold" onClick={() => { adminUnlockAll(); sfx('buy'); toast('👑 TUDO DESBLOQUEADO NO MÁXIMO!', '#ffd040'); }}>👑 LIBERAR TUDO NO MÁXIMO</Btn>
            <Btn color="green" onClick={() => { adminGiveBones(100000); sfx('buy'); toast('+100.000 ossinhos adicionados!', '#60ff90'); }}>+100.000 OSSINHOS</Btn>
            <Btn color="green" onClick={() => { adminGiveBones(1000000); sfx('buy'); toast('+1.000.000 ossinhos adicionados!', '#60ff90'); }}>+1.000.000 OSSINHOS</Btn>
          </div>
          <div className="tm-row">
            <Btn small color="blue" onClick={() => { adminCompleteMissions(); sfx('buy'); toast('Missões diárias concluídas!', '#80e8ff'); }}>COMPLETAR MISSÕES DIÁRIAS</Btn>
            <Btn small color="red" onClick={() => { adminResetTestMode(); sfx('click'); toast('Modo teste iniciante aplicado (clique em Liberar Tudo quando quiser restaurar!).', '#ffb060'); }}>SIMULAR CONTA INICIANTE (TESTE)</Btn>
          </div>
        </div>

        <div className="admin-sec frame-mini">
          <b>EQUIPAMENTO RÁPIDO DO ADMIN</b>
          <div className="admin-selects">
            <label>
              Raça atual
              <select value={p.dog} onChange={e => { const id = e.target.value; update(q => { if (!q.dogs.includes(id)) q.dogs.push(id); q.dog = id; }); sfx('click'); }}>
                {DOGS.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
            <label>
              Arma atual (★5)
              <select value={p.weapon} onChange={e => { const id = e.target.value; update(q => { q.weapons[id] = WEAPON_MAX_LEVEL; q.weapon = id; }); sfx('click'); }}>
                {WEAPONS.map(w => <option key={w.id} value={w.id}>{w.name} ({w.rarity})</option>)}
              </select>
            </label>
            <label>
              Entrar direto na Arena
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {MAPS.map(m => (
                  <Btn key={m.id} small color="blue" onClick={() => { close(); engine.startSolo(m.id, null); }}>{m.name}</Btn>
                ))}
              </div>
            </label>
          </div>
          <p className="note">💡 <b>Dentro da partida</b>: clique no botão dourado <b>👑 ADMIN</b> no topo direito (ou aperte <kbd>F2</kbd>) para ativar Modo Deus, Super Dano, Habilidade Infinita, Evoluir Arma, Pular Ondas e Invocar Chefes!</p>
        </div>
      </div>
    </Frame>
  );
}
