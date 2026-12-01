// Minigames da Praça (Parquinho ao sul da Vila Canina): futebol com bolinha de tênis, pega-pega e pista de dança.
// A bola é simulada em cada navegador a partir do último chute (quem chuta manda o novo estado para a praça);
// quem deu o último toque é quem avisa o gol. Sem praça online, tudo funciona só localmente.
import { createStore, toast } from '../state/store.js';
import { drawText } from './pixel.js';
import { sfx } from './audio.js';

export const FIELD = { x: 170, y: 444, w: 280, h: 150, goalH: 46 };
export const STAGE = { x: 34, y: 452, w: 112, h: 120 };
export const TAG_STONE = { x: 535, y: 518, r: 15 };
const BALL_R = 3.2;

export const mgState = createStore({ score: [0, 0], it: null, hearts: {}, stageDancers: [] });
const ball = { x: FIELD.x + FIELD.w / 2, y: FIELD.y + FIELD.h / 2, vx: 0, vy: 0, seq: 0, by: null, scored: false };
let send = () => {};
let myId = 'me';
let kickCd = 0, tagCd = 0, heartCd = 0;

export function mgBind(sender, id) { send = sender || (() => {}); myId = id || 'me'; }
export const mgOnline = () => send.online === true;

// ------------------------------------------------------------ mensagens da praça
export function mgOnMsg(m) {
  if (m.t === 'pz_ball') {
    if (m.seq > ball.seq) Object.assign(ball, { x: m.x, y: m.y, vx: m.vx, vy: m.vy, seq: m.seq, by: m.by, scored: false });
  } else if (m.t === 'pz_mg') {
    const st = {};
    if (m.score) st.score = m.score;
    if (m.it !== undefined) st.it = m.it;
    if (m.hearts) st.hearts = m.hearts;
    mgState.set(st);
    if (m.ball && m.ball.seq >= ball.seq) Object.assign(ball, m.ball, { scored: false });
    if (m.goal) { toast(`GOOOL de ${m.goal}!`, '#ffd040'); sfx('levelup'); }
    if (m.tagger) toast(`${m.tagger} pegou ${m.tagged}! Agora é ele(a) o pegador!`, '#ff8080');
    if (m.heartTo) sfx('coin');
  }
}

function resetBall() { Object.assign(ball, { x: FIELD.x + FIELD.w / 2, y: FIELD.y + FIELD.h / 2, vx: 0, vy: 0, scored: false }); }

// ------------------------------------------------------------ simulação local (a cada quadro do lobby)
export function mgUpdate(dt, me, others) {
  kickCd -= dt; tagCd -= dt; heartCd -= dt;
  // bola
  ball.x += ball.vx * dt; ball.y += ball.vy * dt;
  const k = Math.exp(-dt * 1.3); ball.vx *= k; ball.vy *= k;
  const F = FIELD, gy0 = F.y + F.h / 2 - F.goalH / 2, gy1 = F.y + F.h / 2 + F.goalH / 2;
  if (ball.y < F.y + BALL_R) { ball.y = F.y + BALL_R; ball.vy = Math.abs(ball.vy) * 0.8; }
  if (ball.y > F.y + F.h - BALL_R) { ball.y = F.y + F.h - BALL_R; ball.vy = -Math.abs(ball.vy) * 0.8; }
  const inMouth = ball.y > gy0 && ball.y < gy1;
  for (const side of [0, 1]) {
    const crossed = side === 0 ? ball.x < F.x - 4 : ball.x > F.x + F.w + 4;
    if (crossed && inMouth && !ball.scored) {
      ball.scored = true;
      // gol na trave da ESQUERDA conta ponto para o lado DIREITO e vice-versa
      const team = side === 0 ? 1 : 0;
      if (mgOnline()) { if (ball.by === myId) send({ t: 'pz_goal', team, seq: ball.seq }); }
      else { const sc = [...mgState.get().score]; sc[team]++; mgState.set({ score: sc }); toast('GOOOL!', '#ffd040'); sfx('levelup'); setTimeout(resetBall, 900); }
    }
  }
  if (!inMouth || ball.scored) {
    if (ball.x < F.x + BALL_R && !ball.scored) { ball.x = F.x + BALL_R; ball.vx = Math.abs(ball.vx) * 0.8; }
    if (ball.x > F.x + F.w - BALL_R && !ball.scored) { ball.x = F.x + F.w - BALL_R; ball.vx = -Math.abs(ball.vx) * 0.8; }
  }
  // chute: o meu cachorro encostou na bola
  const dx = ball.x - me.x, dy = ball.y - (me.y - 2), d = Math.hypot(dx, dy);
  if (d < 9 && kickCd <= 0 && !ball.scored) {
    kickCd = 0.22;
    const sp = 150 + Math.hypot(me.vx || 0, me.vy || 0) * 0.7;
    const nx = dx / (d || 1) + (me.vx || 0) / 250, ny = dy / (d || 1) + (me.vy || 0) / 250, l = Math.hypot(nx, ny) || 1;
    Object.assign(ball, { vx: (nx / l) * sp, vy: (ny / l) * sp, seq: ball.seq + 1, by: myId });
    send({ t: 'pz_ball', x: Math.round(ball.x), y: Math.round(ball.y), vx: Math.round(ball.vx), vy: Math.round(ball.vy), seq: ball.seq });
    sfx('bonk', { x: ball.x, y: ball.y });
  }
  // pega-pega: pisar na pedra quando ninguém é o pegador; o pegador encosta em alguém para passar
  const st = mgState.get();
  if (mgOnline()) {
    if (!st.it && Math.hypot(me.x - TAG_STONE.x, me.y - TAG_STONE.y) < TAG_STONE.r && tagCd <= 0) { tagCd = 1; send({ t: 'pz_itjoin' }); }
    if (st.it === myId && tagCd <= 0) {
      for (const o of others) if (o.pzId && Math.hypot(o.x - me.x, o.y - me.y) < 13) { tagCd = 1.2; send({ t: 'pz_tag', to: o.pzId }); break; }
    }
  }
  // quem está dançando na pista (para o concurso de corações)
  const inStage = p => p.x > STAGE.x && p.x < STAGE.x + STAGE.w && p.y > STAGE.y && p.y < STAGE.y + STAGE.h && (p.dance || p.dn);
  const dancers = others.filter(inStage).map(o => ({ id: o.pzId, name: o.name.replace(/^★ /, '') }));
  const near = Math.hypot(me.x - (STAGE.x + STAGE.w / 2), me.y - (STAGE.y + STAGE.h / 2)) < 140;
  const list = near ? dancers : [];
  const prev = st.stageDancers;
  if (list.length !== prev.length || list.some((x, i) => !prev[i] || prev[i].id !== x.id)) mgState.set({ stageDancers: list });
}

export function mgHeart(to) {
  if (heartCd > 0 || !mgOnline()) return;
  heartCd = 2;
  send({ t: 'pz_heart', to });
}

// ------------------------------------------------------------ desenho
export function mgDrawFloor(ctx, time) {
  const F = FIELD;
  // campo
  ctx.fillStyle = '#3f8a3a'; ctx.fillRect(F.x - 8, F.y - 8, F.w + 16, F.h + 16);
  for (let i = 0; i < 7; i++) { ctx.fillStyle = i % 2 ? '#469640' : '#3f8a3a'; ctx.fillRect(F.x + (F.w / 7) * i, F.y, F.w / 7, F.h); }
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.2;
  ctx.strokeRect(F.x, F.y, F.w, F.h);
  ctx.beginPath(); ctx.moveTo(F.x + F.w / 2, F.y); ctx.lineTo(F.x + F.w / 2, F.y + F.h); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(F.x + F.w / 2, F.y + F.h / 2, 22, 18, 0, 0, Math.PI * 2); ctx.stroke();
  const gy = F.y + F.h / 2 - F.goalH / 2;
  ctx.strokeRect(F.x, gy - 10, 26, F.goalH + 20); ctx.strokeRect(F.x + F.w - 26, gy - 10, 26, F.goalH + 20);
  // traves
  ctx.fillStyle = '#f4f4f4';
  for (const gx of [F.x - 7, F.x + F.w + 1]) { ctx.fillRect(gx, gy - 1, 6, 2); ctx.fillRect(gx, gy + F.goalH - 1, 6, 2); ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(gx, gy, 6, F.goalH); ctx.fillStyle = '#f4f4f4'; }
  // pista de dança
  const S = STAGE, cols = ['#ff4f8b', '#ffd040', '#40d0ff', '#80ff70', '#b070ff'], beat = Math.floor(time * 3);
  ctx.fillStyle = '#20142c'; ctx.fillRect(S.x - 4, S.y - 4, S.w + 8, S.h + 8);
  for (let gx = 0; gx < S.w; gx += 14) for (let gy2 = 0; gy2 < S.h; gy2 += 14) {
    ctx.fillStyle = cols[(gx / 14 * 3 + gy2 / 14 * 5 + beat) % cols.length];
    ctx.globalAlpha = 0.55; ctx.fillRect(S.x + gx + 1, S.y + gy2 + 1, 12, 12);
  }
  ctx.globalAlpha = 1;
  // pedra do pega-pega
  ctx.fillStyle = '#8a8478'; ctx.beginPath(); ctx.ellipse(TAG_STONE.x, TAG_STONE.y, TAG_STONE.r, TAG_STONE.r * 0.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#a8a294'; ctx.beginPath(); ctx.ellipse(TAG_STONE.x, TAG_STONE.y - 2, TAG_STONE.r * 0.8, TAG_STONE.r * 0.45, 0, 0, Math.PI * 2); ctx.fill();
}

export function mgDrawOverlay(ctx, time, positions) {
  // bola
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(ball.x, ball.y + 2, BALL_R, 1.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d8f040'; ctx.beginPath(); ctx.arc(ball.x, ball.y - 1, BALL_R, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#f8fff0'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.arc(ball.x - 1, ball.y - 1, BALL_R * 0.7, -0.6, 1.2); ctx.stroke();
  const st = mgState.get();
  const label = (x, y, s, c, sc = 0.7) => { ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc); drawText(ctx, s, 0, 0, c, 1, '#120a18', 'center'); ctx.restore(); };
  label(FIELD.x + FIELD.w / 2, FIELD.y - 16, `FUTEBOL  ${st.score[0]} x ${st.score[1]}`, '#ffffff', 0.8);
  label(STAGE.x + STAGE.w / 2, STAGE.y - 14, 'PISTA DE DANÇA', '#ff9ad0');
  label(TAG_STONE.x, TAG_STONE.y - 22, st.it ? 'PEGA-PEGA!' : 'PISE P/ SER O PEGADOR', '#ffb0a0', 0.6);
  // pegador e rei da pista
  if (st.it) { const p = positions(st.it); if (p) label(p.x, p.y - 34 + Math.sin(time * 8) * 1.5, 'PEGADOR!', '#ff5050', 0.65); }
  let king = null, best = 0;
  for (const [id, n] of Object.entries(st.hearts || {})) if (n > best) { best = n; king = id; }
  if (king) { const p = positions(king); if (p) label(p.x, p.y - 44, `<3 REI DA PISTA (${best})`, '#ff80c0', 0.55); }
}
