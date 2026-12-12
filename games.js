window.TamagGames = (function () {
  let activeCleanup = null;

  function stopActive() {
    if (activeCleanup) {
      try { activeCleanup(); } catch (_) {}
      activeCleanup = null;
    }
  }

  function launch(kind, app, container, onFinish) {
    stopActive();
    const D = window.TAMAG_DATA;
    const play = (s) => app.snd(s);
    const vib = (m) => window.AudioFX.vibrate(m);

    // 1. Tres en raya
    if (kind === 'tresenraya') {
      let board = Array(9).fill(''), wins = 0, draws = 0, losses = 0, done = false;
      const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
      const winner = () => {
        for (const [a,b,c] of LINES) if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
        return board.every(Boolean) ? 'TIE' : null;
      };
      function aiPick() {
        const empty = board.map((v,i)=>v?null:i).filter(v=>v!==null);
        for (const ch of ['O','X']) {
          for (const i of empty) {
            board[i] = ch;
            const w = winner();
            board[i] = '';
            if (w === ch) return i;
          }
        }
        if (board[4] === '') return 4;
        const cs = [0,2,6,8].filter(i => board[i] === '');
        if (cs.length) return cs[Math.floor(Math.random()*cs.length)];
        return empty[Math.floor(Math.random()*empty.length)];
      }
      function render(msg) {
        container.innerHTML = `
          <div class="note">Tú (❌) vs Tamagtrex (⭕) · V:${wins} E:${draws} D:${losses}</div>
          <div class="ttt-grid">${board.map((v,i)=>`<button class="ttt-cell" data-i="${i}">${v||''}</button>`).join('')}</div>
          <div class="card-line acc" style="text-align:center">${msg || 'Tu turno: toca una casilla.'}</div>
          <div class="btn-row" style="justify-content:center">
            <button class="btn sec" id="ttt-reset">🔄 Nueva partida</button>
            <button class="btn" id="ttt-done">✔ Cobrar premio</button>
          </div>`;
        container.querySelectorAll('.ttt-cell').forEach(b => {
          b.onclick = () => {
            const idx = +b.dataset.i;
            if (done || board[idx]) return;
            board[idx] = 'X'; play('nota1'); vib(15);
            let w = winner();
            if (!w) {
              const ai = aiPick();
              if (ai !== undefined) board[ai] = 'O';
              w = winner();
            }
            if (w === 'X') { done = true; wins++; play('reto'); vib(40); render('🎉 ¡Has ganado! (+40 🪙 base al cobrar)'); }
            else if (w === 'O') { done = true; losses++; play('susto'); render('💀 Ganó Tamagtrex.'); }
            else if (w === 'TIE') { done = true; draws++; play('pop'); render('🤝 Empate.'); }
            else render();
          };
        });
        container.querySelector('#ttt-reset').onclick = () => { board = Array(9).fill(''); done = false; render(); };
        container.querySelector('#ttt-done').onclick = () => { stopActive(); onFinish('tresenraya', wins, 0); };
      }
      activeCleanup = () => {};
      render();
      return;
    }

    // 2. Piedra, Papel o Tijera (Bo5)
    if (kind === 'ppt') {
      let yo = 0, dino = 0, series = 0, last = 'Elige tu jugada (mejor de 5 rondas).';
      const OPTS = ['✊ Piedra', '✋ Papel', '✌ Tijera'];
      function render() {
        container.innerHTML = `
          <div class="note">Rondas: Tú ${yo} - ${dino} T-Rex · Series ganadas: ${series}</div>
          <div class="card-line acc" style="text-align:center;margin:10px 0">${last}</div>
          <div class="btn-row" style="justify-content:center">
            ${OPTS.map((o,i)=>`<button class="btn" data-p="${i}">${o}</button>`).join('')}
          </div>
          <div class="btn-row" style="justify-content:center;margin-top:12px">
            <button class="btn sec" id="ppt-done">✔ Salir y cobrar</button>
          </div>`;
        container.querySelectorAll('[data-p]').forEach(b => b.onclick = () => {
          const p = +b.dataset.p, ai = Math.floor(Math.random()*3);
          let r = '🤝 Empate';
          if ((p===0&&ai===2)||(p===1&&ai===0)||(p===2&&ai===1)) { yo++; r = '✔ ¡Punto para ti!'; play('nota2'); }
          else if (p !== ai) { dino++; r = '✖ Punto para Tamagtrex.'; play('nota1'); }
          else play('pop');
          last = `${OPTS[p]} vs ${OPTS[ai]} → ${r}`;
          if (yo >= 3) { series++; yo = 0; dino = 0; last = '🏆 ¡SERIE GANADA! (+1 victoria).'; play('reto'); vib(40); }
          else if (dino >= 3) { yo = 0; dino = 0; last = '💀 Tamagtrex ganó la serie. ¡Revancha!'; play('susto'); }
          render();
        });
        container.querySelector('#ppt-done').onclick = () => { stopActive(); onFinish('ppt', series, 0); };
      }
      render();
      return;
    }

    // 3. 2048 Jurasico (Swipe + D-pad)
    if (kind === 'g2048') {
      let g = Array.from({length:4},()=>Array(4).fill(0)), score = 0;
      const spawn = () => {
        const emp = [];
        for (let r=0;r<4;r++) for (let c=0;c<4;c++) if (!g[r][c]) emp.push([r,c]);
        if (emp.length) { const [r,c] = emp[Math.floor(Math.random()*emp.length)]; g[r][c] = Math.random()<0.9?2:4; }
      };
      spawn(); spawn();
      function slide(row) {
        let a = row.filter(Boolean), sc = 0;
        for (let i=0;i<a.length-1;i++) if (a[i]===a[i+1]) { a[i]*=2; sc+=a[i]; a.splice(i+1,1); }
        while (a.length<4) a.push(0);
        return [a, sc];
      }
      function move(dir) {
        const before = JSON.stringify(g);
        if (dir === 'L') for (let r=0;r<4;r++) { const [a,s]=slide(g[r]); g[r]=a; score+=s; }
        if (dir === 'R') for (let r=0;r<4;r++) { const [a,s]=slide([...g[r]].reverse()); g[r]=a.reverse(); score+=s; }
        if (dir === 'U') for (let c=0;c<4;c++) { const [a,s]=slide([g[0][c],g[1][c],g[2][c],g[3][c]]); for(let r=0;r<4;r++) g[r][c]=a[r]; score+=s; }
        if (dir === 'D') for (let c=0;c<4;c++) { const [a,s]=slide([g[3][c],g[2][c],g[1][c],g[0][c]]); const rev=a.reverse(); for(let r=0;r<4;r++) g[r][c]=rev[r]; score+=s; }
        if (JSON.stringify(g) !== before) { spawn(); play('nota1'); vib(12); }
        render();
      }
      const COL = {0:'#111a13',2:'#193320',4:'#20472a',8:'#286938',16:'#2f8f46',32:'#3ab557',64:'#4cff7a',128:'#84ff9e',256:'#b4ff5c',512:'#e2ff5c',1024:'#ffd166',2048:'#ff9f43'};
      let sx=0, sy=0;
      function render() {
        container.innerHTML = `
          <div class="note">Puntuación: <b style="color:var(--acc)">${score}</b> (Desliza sobre el tablero o usa flechas)</div>
          <div class="g2048-grid" id="g2048-b">
            ${g.flat().map(v=>`<div class="g2048-cell" style="background:${COL[v]||'#ff5c5c'};color:${v>=64?'#041208':'#e4f7e7'}">${v||''}</div>`).join('')}
          </div>
          <div class="dpad">
            <div></div><button data-d="U">▲</button><div></div>
            <button data-d="L">◀</button><button data-d="D">▼</button><button data-d="R">▶</button>
          </div>
          <div class="btn-row" style="justify-content:center">
            <button class="btn sec" id="g2-new">🔄 Reiniciar</button>
            <button class="btn" id="g2-end">✔ Guardar (${score} pts)</button>
          </div>`;
        const b = container.querySelector('#g2048-b');
        b.ontouchstart = (e) => { sx=e.touches[0].clientX; sy=e.touches[0].clientY; };
        b.ontouchend = (e) => {
          const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
          move(Math.abs(dx) > Math.abs(dy) ? (dx>0?'R':'L') : (dy>0?'D':'U'));
        };
        container.querySelectorAll('[data-d]').forEach(btn => btn.onclick = () => move(btn.dataset.d));
        container.querySelector('#g2-new').onclick = () => { g=Array.from({length:4},()=>Array(4).fill(0)); score=0; spawn(); spawn(); render(); };
        container.querySelector('#g2-end').onclick = () => { stopActive(); onFinish('g2048', score, 0); };
      }
      render();
      return;
    }

    // 4. Buscaminas Fosil (6x6, 6 mines)
    if (kind === 'buscaminas') {
      let mines = new Set(), rev = new Set(), flags = new Set(), clears = 0, flagMode = false, dead = false, msg = 'Toca para abrir o activa 🚩 Bandera.';
      function reset() {
        mines = new Set(); rev = new Set(); flags = new Set(); dead = false;
        while (mines.size < 6) mines.add(Math.floor(Math.random()*36));
        msg = 'Tablero 6×6 · 6 huevos trampa.';
        render();
      }
      function adj(i) {
        const r = Math.floor(i/6), c = i%6, out = [];
        for (let dr=-1;dr<=1;dr++) for (let dc=-1;dc<=1;dc++) {
          if (!dr&&!dc) continue;
          const nr=r+dr, nc=c+dc;
          if (nr>=0&&nr<6&&nc>=0&&nc<6) out.push(nr*6+nc);
        }
        return out;
      }
      function openCell(i) {
        if (dead || rev.has(i) || flags.has(i)) return;
        if (mines.has(i)) { dead = true; mines.forEach(m=>rev.add(m)); play('susto'); vib(60); msg = '💥 ¡Pisaste un huevo trampa!'; render(); return; }
        const q = [i];
        while (q.length) {
          const cur = q.shift();
          if (rev.has(cur) || mines.has(cur)) continue;
          rev.add(cur);
          const cnt = adj(cur).filter(n=>mines.has(n)).length;
          if (cnt === 0) adj(cur).forEach(n=>{ if (!rev.has(n)) q.push(n); });
        }
        play('nota1');
        if (rev.size >= 30) { dead = true; clears++; play('reto'); vib(40); msg = '🏆 ¡Tablero despejado!'; }
        render();
      }
      function render() {
        container.innerHTML = `
          <div class="note">Despejados: ${clears} · Banderas: ${flags.size}/6 · <span style="color:var(--acc)">${msg}</span></div>
          <div class="btn-row" style="justify-content:center;margin-bottom:6px">
            <button class="btn ${flagMode?'sec':''}" id="m-open">⛏ Abrir</button>
            <button class="btn ${flagMode?'gold':'sec'}" id="m-flag">🚩 Poner Bandera</button>
          </div>
          <div class="mine-grid">
            ${Array.from({length:36},(_,i)=>{
              let txt = '', bg = '#162419', col = '#e4f7e7';
              if (rev.has(i)) {
                if (mines.has(i)) { txt = '💣'; bg = '#3d1818'; }
                else {
                  const cnt = adj(i).filter(n=>mines.has(n)).length;
                  txt = cnt ? cnt : ''; bg = '#0c140e'; col = '#4cff7a';
                }
              } else if (flags.has(i)) { txt = '🚩'; col = '#ffd166'; }
              return `<button class="mine-cell" data-i="${i}" style="background:${bg};color:${col}">${txt}</button>`;
            }).join('')}
          </div>
          <div class="btn-row" style="justify-content:center">
            <button class="btn sec" id="m-rst">🔄 Nuevo</button>
            <button class="btn" id="m-done">✔ Cobrar (${clears})</button>
          </div>`;
        container.querySelector('#m-open').onclick = () => { flagMode = false; render(); };
        container.querySelector('#m-flag').onclick = () => { flagMode = true; render(); };
        container.querySelectorAll('.mine-cell').forEach(b => b.onclick = () => {
          const i = +b.dataset.i;
          if (flagMode) { if (!rev.has(i)) { flags.has(i)?flags.delete(i):flags.add(i); play('pop'); render(); } }
          else openCell(i);
        });
        container.querySelector('#m-rst').onclick = reset;
        container.querySelector('#m-done').onclick = () => { stopActive(); onFinish('buscaminas', clears, 0); };
      }
      reset();
      return;
    }

    // 5. Adivina el Numero
    if (kind === 'adivina') {
      let target = 1 + Math.floor(Math.random()*100), tries = 7, hits = 0, msg = 'Adivina del 1 al 100 en 7 intentos.';
      function reset() { target = 1 + Math.floor(Math.random()*100); tries = 7; msg = 'Nuevo número secreto (1–100).'; render(); }
      function render() {
        container.innerHTML = `
          <div class="note">Aciertos: ${hits} · Intentos restantes: <b>${tries}</b></div>
          <div class="card-line acc">${msg}</div>
          <input id="ad-in" type="number" min="1" max="100" class="input" placeholder="Escribe un número (1-100)" />
          <div class="btn-row">
            <button class="btn" id="ad-try">🎯 Probar</button>
            <button class="btn sec" id="ad-new">🔄 Otro</button>
            <button class="btn gold" id="ad-end">✔ Cobrar (${hits})</button>
          </div>`;
        container.querySelector('#ad-try').onclick = () => {
          if (tries <= 0) return;
          const v = parseInt(container.querySelector('#ad-in').value, 10);
          if (isNaN(v) || v < 1 || v > 100) { msg = 'Introduce un número válido del 1 al 100.'; render(); return; }
          tries--;
          if (v === target) { hits++; play('reto'); vib(40); msg = `🎉 ¡EXACTO! Era ${target}. Pulsa Otro o Cobra.`; tries = 0; }
          else if (tries <= 0) { play('susto'); msg = `💀 Sin intentos. Era el ${target}.`; }
          else { play('nota1'); msg = v < target ? `⬆ Más ALTO que ${v}.` : `⬇ Más BAJO que ${v}.`; }
          render();
        };
        container.querySelector('#ad-new').onclick = reset;
        container.querySelector('#ad-end').onclick = () => { stopActive(); onFinish('adivina', hits, 0); };
      }
      render();
      return;
    }

    // 6. Caza-Meteoros
    if (kind === 'reflejos') {
      container.innerHTML = `
        <div class="note" id="ref-lbl">Toca los meteoritos verdes antes de que caigan (10 rondas).</div>
        <canvas id="ref-cv" width="320" height="260" style="width:100%;background:#0c140e;border:1px solid var(--border);border-radius:10px"></canvas>
        <div class="btn-row" style="justify-content:center;margin-top:8px">
          <button class="btn" id="ref-end">✔ Terminar y cobrar</button>
        </div>`;
      const cv = container.querySelector('#ref-cv'), ctx = cv.getContext('2d');
      let hits = 0, spawned = 0, met = { x: 160, y: 20, r: 22, sp: 2.3 };
      function spawn() {
        spawned++;
        if (spawned > 10) { clearInterval(iv); cv.onclick = null; container.querySelector('#ref-lbl').textContent = `☄ Fin: ${hits}/10 atrapados.`; return; }
        met = { x: 28 + Math.random()*(cv.width-56), y: 18, r: 22, sp: 2.1 + Math.random()*1.8 };
      }
      const iv = setInterval(() => {
        met.y += met.sp;
        if (met.y > cv.height + 10) { play('nota1'); spawn(); }
        ctx.fillStyle = '#0c140e'; ctx.fillRect(0,0,cv.width,cv.height);
        if (spawned <= 10) {
          ctx.beginPath(); ctx.arc(met.x, met.y, met.r, 0, Math.PI*2);
          ctx.fillStyle = '#4cff7a'; ctx.fill();
          ctx.strokeStyle = '#e4f7e7'; ctx.lineWidth = 2; ctx.stroke();
        }
        container.querySelector('#ref-lbl').textContent = `Ronda ${Math.min(spawned,10)}/10 · Atrapados: ${hits}`;
      }, 33);
      cv.onclick = (e) => {
        if (spawned > 10) return;
        const rect = cv.getBoundingClientRect();
        const cx = (e.clientX - rect.left) * (cv.width / rect.width);
        const cy = (e.clientY - rect.top) * (cv.height / rect.height);
        if (Math.hypot(cx - met.x, cy - met.y) <= met.r + 14) {
          hits++; play('moneda'); vib(20); spawn();
        }
      };
      activeCleanup = () => clearInterval(iv);
      container.querySelector('#ref-end').onclick = () => { stopActive(); onFinish('reflejos', hits, 0); };
      return;
    }

    // 7. Memoria Jurasica (4x4)
    if (kind === 'memoria') {
      const SYMS = ['🦖','🥚','🦴','🌋','🍃','💎','🔥','🪙'];
      let deck = [], open = [], matched = new Set(), wins = 0, lock = false;
      function reset() {
        deck = [...SYMS, ...SYMS].sort(()=>Math.random()-0.5);
        open = []; matched = new Set(); lock = false; render();
      }
      function render() {
        container.innerHTML = `
          <div class="note">Parejas: ${matched.size/2}/8 · Tableros ganados: ${wins}</div>
          <div class="mem-grid">
            ${deck.map((s,i)=>{
              const show = matched.has(i) || open.includes(i);
              return `<button class="mem-cell" data-i="${i}" style="background:${matched.has(i)?'#1d4026':'#162419'}">${show?s:'❓'}</button>`;
            }).join('')}
          </div>
          <div class="btn-row" style="justify-content:center">
            <button class="btn sec" id="mem-rst">🔄 Nuevo</button>
            <button class="btn" id="mem-end">✔ Cobrar (${wins})</button>
          </div>`;
        container.querySelectorAll('.mem-cell').forEach(b => b.onclick = () => {
          const i = +b.dataset.i;
          if (lock || matched.has(i) || open.includes(i)) return;
          open.push(i); play('nota1'); render();
          if (open.length === 2) {
            const [a, c] = open;
            if (deck[a] === deck[c]) {
              matched.add(a); matched.add(c); open = []; play('moneda'); vib(25);
              if (matched.size === 16) { wins++; play('reto'); }
              render();
            } else {
              lock = true;
              setTimeout(() => { open = []; lock = false; render(); }, 600);
            }
          }
        });
        container.querySelector('#mem-rst').onclick = reset;
        container.querySelector('#mem-end').onclick = () => { stopActive(); onFinish('memoria', wins, 0); };
      }
      reset();
      return;
    }

    // 8. Snake Rex (Swipe + D-pad)
    if (kind === 'snake') {
      container.innerHTML = `
        <div class="note" id="snk-lbl">Puntos: 0 (Desliza o usa la cruceta)</div>
        <canvas id="snk-cv" width="280" height="240" style="display:block;margin:0 auto;background:#0c140e;border:1px solid var(--border);border-radius:10px"></canvas>
        <div class="dpad">
          <div></div><button data-dir="0,-1">▲</button><div></div>
          <button data-dir="-1,0">◀</button><button data-dir="0,1">▼</button><button data-dir="1,0">▶</button>
        </div>
        <div class="btn-row" style="justify-content:center">
          <button class="btn sec" id="snk-rst">🔄 Reiniciar</button>
          <button class="btn" id="snk-end">✔ Cobrar</button>
        </div>`;
      const cv = container.querySelector('#snk-cv'), ctx = cv.getContext('2d');
      const COLS = 14, ROWS = 12, SZ = 20;
      let snake = [[7,6],[6,6],[5,6]], dir = [1,0], nextDir = [1,0], food = [10,6], sc = 0, best = 0, dead = false;
      function placeFood() {
        do { food = [Math.floor(Math.random()*COLS), Math.floor(Math.random()*ROWS)]; }
        while (snake.some(s=>s[0]===food[0]&&s[1]===food[1]));
      }
      function setDir(dx, dy) { if (dx !== -dir[0] || dy !== -dir[1]) nextDir = [dx, dy]; }
      const iv = setInterval(() => {
        if (!dead) {
          dir = nextDir;
          const nh = [snake[0][0]+dir[0], snake[0][1]+dir[1]];
          if (nh[0]<0||nh[0]>=COLS||nh[1]<0||nh[1]>=ROWS||snake.some(s=>s[0]===nh[0]&&s[1]===nh[1])) {
            dead = true; best = Math.max(best, sc); play('susto'); vib(50);
          } else {
            snake.unshift(nh);
            if (nh[0]===food[0]&&nh[1]===food[1]) { sc += 10; best = Math.max(best, sc); play('comer'); vib(15); placeFood(); }
            else snake.pop();
          }
        }
        ctx.fillStyle = '#0c140e'; ctx.fillRect(0,0,cv.width,cv.height);
        ctx.fillStyle = '#ffd166'; ctx.fillRect(food[0]*SZ+2, food[1]*SZ+2, SZ-4, SZ-4);
        snake.forEach((s,i)=>{ ctx.fillStyle = i===0?'#4cff7a':'#28c755'; ctx.fillRect(s[0]*SZ+1, s[1]*SZ+1, SZ-2, SZ-2); });
        container.querySelector('#snk-lbl').textContent = dead ? `💀 Fin · Puntos: ${sc} (Récord: ${best})` : `Puntos: ${sc} · Récord: ${best}`;
      }, 150);
      let sx=0, sy=0;
      cv.ontouchstart = (e) => { sx=e.touches[0].clientX; sy=e.touches[0].clientY; };
      cv.ontouchend = (e) => {
        const dx=e.changedTouches[0].clientX-sx, dy=e.changedTouches[0].clientY-sy;
        if (Math.max(Math.abs(dx),Math.abs(dy))<16) return;
        if (Math.abs(dx)>Math.abs(dy)) setDir(dx>0?1:-1,0); else setDir(0,dy>0?1:-1);
      };
      container.querySelectorAll('[data-dir]').forEach(b=>b.onclick=()=>{ const [x,y]=b.dataset.dir.split(',').map(Number); setDir(x,y); });
      container.querySelector('#snk-rst').onclick = () => { snake=[[7,6],[6,6],[5,6]]; dir=[1,0]; nextDir=[1,0]; sc=0; dead=false; placeFood(); };
      activeCleanup = () => clearInterval(iv);
      container.querySelector('#snk-end').onclick = () => { stopActive(); onFinish('snake', Math.max(best, sc), 0); };
      return;
    }

    // 9. Blackjack 21
    if (kind === 'blackjack') {
      const RANKS = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'], SUITS = ['♠','♥','♦','♣'];
      let deck=[], pl=[], dl=[], wins=0, done=false, msg='';
      const val = (hand) => {
        let s=0, a=0;
        for (const c of hand) { if (c.r==='A'){s+=11;a++;} else if (['J','Q','K'].includes(c.r)) s+=10; else s+=+c.r; }
        while (s>21 && a>0) { s-=10; a--; }
        return s;
      };
      function newRound() {
        deck = []; RANKS.forEach(r=>SUITS.forEach(s=>deck.push({r,s}))); deck.sort(()=>Math.random()-0.5);
        pl = [deck.pop(), deck.pop()]; dl = [deck.pop(), deck.pop()]; done = false; msg = 'Pide carta o plántate cerca de 21.';
        if (val(pl)===21) { done=true; wins++; msg='🎉 ¡BLACKJACK!'; play('reto'); }
        render();
      }
      function render() {
        const pv = val(pl), dv = done ? val(dl) : '?';
        container.innerHTML = `
          <div class="note">Manos ganadas: ${wins}</div>
          <div class="card">
            <div class="card-line dim">🦖 Banca (${dv}): ${done ? dl.map(c=>c.r+c.s).join(' ') : dl[0].r+dl[0].s + ' 🂠'}</div>
            <div class="card-line acc" style="margin-top:8px">🧑 Tu mano (${pv}): ${pl.map(c=>c.r+c.s).join(' ')}</div>
          </div>
          <div class="card-line gold">${msg}</div>
          <div class="btn-row">
            <button class="btn" id="bj-hit" ${done?'disabled':''}>🃏 Pedir</button>
            <button class="btn gold" id="bj-stand" ${done?'disabled':''}>✋ Plantarse</button>
            <button class="btn sec" id="bj-new">🔄 Otra mano</button>
            <button class="btn" id="bj-end">✔ Cobrar (${wins})</button>
          </div>`;
        container.querySelector('#bj-hit').onclick = () => {
          if (done) return;
          pl.push(deck.pop()); play('nota1');
          if (val(pl) > 21) { done = true; msg = '💥 Te pasaste de 21.'; play('susto'); }
          render();
        };
        container.querySelector('#bj-stand').onclick = () => {
          if (done) return;
          done = true;
          while (val(dl) < 17) dl.push(deck.pop());
          const p = val(pl), d = val(dl);
          if (d > 21 || p > d) { wins++; msg = `🏆 ¡Ganas ${p} vs ${d}!`; play('reto'); vib(35); }
          else if (p === d) { msg = `🤝 Empate a ${p}.`; play('pop'); }
          else { msg = `💀 Gana Tamagtrex ${d} vs ${p}.`; play('susto'); }
          render();
        };
        container.querySelector('#bj-new').onclick = newRound;
        container.querySelector('#bj-end').onclick = () => { stopActive(); onFinish('blackjack', wins, 0); };
      }
      newRound();
      return;
    }

    // 10. Poker Jurasico (2 pasos)
    if (kind === 'poker') {
      const RANKS = ['2','3','4','5','6','7','8','9','10','J','Q','K','A'], SUITS = ['♠','♥','♦','♣'];
      const NAMES = ['Carta Alta','Pareja','Doble Pareja','Trío','Escalera','Color','Full House','Póker','Escalera de Color'];
      let deck=[], pl=[], ai=[], sel=[false,false,false,false,false], phase='draw', wins=0, best=0, msg='';
      function evalHand(h) {
        const vals = h.map(c=>RANKS.indexOf(c.r)).sort((a,b)=>b-a);
        const cnt = {}; vals.forEach(v=>cnt[v]=(cnt[v]||0)+1);
        const groups = Object.entries(cnt).map(([v,n])=>[n,+v]).sort((a,b)=>b[0]-a[0]||b[1]-a[1]);
        const pat = groups.map(g=>g[0]), tie = groups.map(g=>g[1]);
        const flush = h.every(c=>c.s===h[0].s);
        const uniq = [...new Set(vals)];
        let straight = false, highS = vals[0];
        if (uniq.length===5 && vals[0]-vals[4]===4) straight = true;
        else if (uniq.join(',')==='12,3,2,1,0') { straight = true; highS = 3; }
        let rk = 0;
        if (straight && flush) rk = 8;
        else if (pat[0]===4) rk = 7;
        else if (pat[0]===3 && pat[1]===2) rk = 6;
        else if (flush) rk = 5;
        else if (straight) rk = 4;
        else if (pat[0]===3) rk = 3;
        else if (pat[0]===2 && pat[1]===2) rk = 2;
        else if (pat[0]===2) rk = 1;
        return [rk, ...(rk===4||rk===8 ? [highS] : tie)];
      }
      function cmp(a,b) { for (let i=0;i<Math.max(a.length,b.length);i++) if ((a[i]||0)!==(b[i]||0)) return (a[i]||0)-(b[i]||0); return 0; }
      function newHand() {
        deck = []; RANKS.forEach(r=>SUITS.forEach(s=>deck.push({r,s}))); deck.sort(()=>Math.random()-0.5);
        pl = [0,1,2,3,4].map(()=>deck.pop()); ai = [0,1,2,3,4].map(()=>deck.pop());
        sel = [false,false,false,false,false]; phase = 'draw';
        msg = 'PASO 1/2: Toca cartas para cambiarlas o pulsa Jugar.';
        render();
      }
      function showdown() {
        phase = 'done';
        for (let i=0;i<5;i++) if (sel[i] && deck.length) pl[i] = deck.pop();
        sel = [false,false,false,false,false];
        const ais0 = evalHand(ai);
        if (ais0[0] < 4) {
          for (let i=0;i<5;i++) if (ai.filter(x=>x.r===ai[i].r).length===1 && RANKS.indexOf(ai[i].r)<9 && deck.length) ai[i]=deck.pop();
        }
        const ps = evalHand(pl), ais = evalHand(ai);
        best = Math.max(best, ps[0]);
        const d = cmp(ps, ais);
        if (d > 0) { wins++; msg = `🏆 ¡GANAS con ${NAMES[ps[0]]} vs ${NAMES[ais[0]]}!`; play('reto'); vib(35); }
        else if (d === 0) { msg = `🤝 Empate con ${NAMES[ps[0]]}.`; play('pop'); }
        else { msg = `💀 Gana T-Rex con ${NAMES[ais[0]]}.`; play('susto'); }
        render();
      }
      function render() {
        const ps = evalHand(pl);
        const nSel = sel.filter(Boolean).length;
        container.innerHTML = `
          <div class="note">Manos ganadas: ${wins} · Mejor: ${NAMES[best]}</div>
          <div class="card-line dim">🦖 Cartas del T-Rex:</div>
          <div class="cards-row">
            ${ai.map(c=>`<div class="poker-card">${phase==='done'?`${c.r}${c.s}`:'🂠'}</div>`).join('')}
          </div>
          <div class="card-line acc">🧑 Tu mano (${NAMES[ps[0]]}):</div>
          <div class="cards-row">
            ${pl.map((c,i)=>`<button class="poker-card ${sel[i]?'sel':''}" data-i="${i}">${c.r}${c.s}<br><span style="font-size:9px">${phase==='done'?'FINAL':(sel[i]?'CAMBIAR':'MANTENER')}</span></button>`).join('')}
          </div>
          <div class="card-line gold">${msg}</div>
          <div class="btn-row">
            ${phase==='draw' ? `<button class="btn" id="pk-go">🔄 Cambiar (${nSel}) y Jugar</button>` : `<button class="btn sec" id="pk-new">🂡 Repartir otra</button>`}
            <button class="btn gold" id="pk-end">✔ Cobrar (${wins})</button>
          </div>`;
        if (phase === 'draw') {
          container.querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>{ const i=+b.dataset.i; sel[i]=!sel[i]; play('nota1'); render(); });
          container.querySelector('#pk-go').onclick = showdown;
        } else {
          container.querySelector('#pk-new').onclick = newHand;
        }
        container.querySelector('#pk-end').onclick = () => { stopActive(); onFinish('poker', wins, best); };
      }
      newHand();
      return;
    }

    // 11. Quien es Quien Jurasico
    if (kind === 'quienesquien') {
      const CHARS = D.GAMES.QUIEN_CHARS, QS = D.GAMES.QUIEN_QUESTIONS;
      let secret=0, elim=new Set(), asked=new Set(), wins=0, done=false, msg='';
      function reset() { secret=Math.floor(Math.random()*CHARS.length); elim=new Set(); asked=new Set(); done=false; msg='Haz hasta 4 preguntas y toca para acusar.'; render(); }
      function render() {
        container.innerHTML = `
          <div class="note">Aciertos: ${wins} · Preguntas restantes: ${4 - asked.size}</div>
          <div class="btn-row">
            ${QS.map(([k,t])=>`<button class="btn ${asked.has(k)?'sec':''}" data-q="${k}" ${done||asked.has(k)||asked.size>=4?'disabled':''}>${t}</button>`).join('')}
          </div>
          <div class="card-line gold" style="margin-top:6px">${msg}</div>
          <div class="quien-grid">
            ${CHARS.map((ch,i)=>`<button class="quien-card ${elim.has(i)?'elim':''} ${done&&i===secret?'hit':''}" data-c="${i}">${ch.emo} ${ch.name}<br>${ch.gafas?'👓':'·'} ${ch.sombrero?'🎩':'·'} ${ch.carnivoro?'🥩':'🌿'} ${ch.cuernos?'🔱':'·'}</button>`).join('')}
          </div>
          <div class="btn-row" style="margin-top:10px">
            <button class="btn sec" id="qq-new">🔄 Otro dino</button>
            <button class="btn" id="qq-end">✔ Cobrar (${wins})</button>
          </div>`;
        container.querySelectorAll('[data-q]').forEach(b=>b.onclick=()=>{
          const k = b.dataset.q; asked.add(k);
          const ans = !!CHARS[secret][k];
          CHARS.forEach((ch,i)=>{ if (!!ch[k] !== ans) elim.add(i); });
          play('nota2'); msg = `Tamagtrex dice: ${ans?'¡SÍ ✔!':'¡NO ✖!'} Quedan ${CHARS.length - elim.size}.`; render();
        });
        container.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>{
          const i = +b.dataset.c; if (done || elim.has(i)) return;
          done = true;
          if (i === secret) { wins++; play('reto'); vib(40); msg = `🎉 ¡CORRECTO! Era ${CHARS[secret].emo} ${CHARS[secret].name}.`; }
          else { play('susto'); msg = `❌ Fallaste: era ${CHARS[secret].emo} ${CHARS[secret].name}.`; }
          render();
        });
        container.querySelector('#qq-new').onclick = reset;
        container.querySelector('#qq-end').onclick = () => { stopActive(); onFinish('quienesquien', wins, 0); };
      }
      reset();
      return;
    }

    // 12. Reto Retro Consolas Quiz
    if (kind === 'retroquiz') {
      const BANK = D.GAMES.RETRO_BANK;
      let qs=[], qi=0, rHits=0, tHits=0, locked=false, infoMsg='';
      function startRound() {
        qs = [...BANK].sort(()=>Math.random()-0.5).slice(0,10); qi=0; rHits=0; locked=false; infoMsg='Elige la opción correcta.'; render();
      }
      function render() {
        const [q, opts, corr, info] = qs[qi];
        container.innerHTML = `
          <div class="note">Pregunta ${qi+1}/10 · Ronda: ${rHits} · Total: ${tHits}</div>
          <div class="card"><div class="card-title">${q}</div></div>
          <div class="btn-row" style="flex-direction:column">
            ${opts.map((o,i)=>`<button class="btn sec" style="text-align:left" data-o="${i}">${String.fromCharCode(65+i)}) ${o}</button>`).join('')}
          </div>
          <div class="card-line gold" style="margin-top:8px">${infoMsg}</div>
          <div class="btn-row">
            <button class="btn" id="rq-next">${qi+1<qs.length?'▶ Siguiente':'🔄 Nueva ronda'}</button>
            <button class="btn gold" id="rq-end">✔ Cobrar (${tHits})</button>
          </div>`;
        container.querySelectorAll('[data-o]').forEach(b=>b.onclick=()=>{
          if (locked) return;
          locked = true;
          const idx = +b.dataset.o;
          if (idx === corr) { rHits++; tHits++; infoMsg = `✔ ¡CORRECTO! ${info}`; b.style.background='#1d4026'; b.style.color='#4cff7a'; play('reto'); vib(25); }
          else { infoMsg = `✖ Era ${opts[corr]}. ${info}`; b.style.background='#3d1818'; b.style.color='#ff5c5c'; play('nota1'); }
          container.querySelector('.card-line.gold').textContent = infoMsg;
        });
        container.querySelector('#rq-next').onclick = () => { if (qi+1<qs.length) { qi++; locked=false; infoMsg='Elige la opción correcta.'; render(); } else startRound(); };
        container.querySelector('#rq-end').onclick = () => { stopActive(); onFinish('retroquiz', tHits, 0); };
      }
      startRound();
      return;
    }

    // 13. Classic: Atrapa Botin!
    if (kind === 'atrapa') {
      container.innerHTML = `
        <div class="note" id="at-lbl">Toca los tesoros que caen (15 rondas)</div>
        <canvas id="at-cv" width="320" height="250" style="width:100%;background:#0c140e;border:1px solid var(--border);border-radius:10px"></canvas>
        <div class="btn-row" style="justify-content:center;margin-top:8px">
          <button class="btn" id="at-end">✔ Cobrar</button>
        </div>`;
      const cv = container.querySelector('#at-cv'), ctx = cv.getContext('2d');
      let hits = 0, spawned = 0, item = { x: 160, y: 20, sp: 2.3 };
      function spawn() { spawned++; if (spawned<=15) item = { x: 30+Math.random()*(cv.width-60), y: 20, sp: 2.2+Math.random()*1.6 }; }
      const iv = setInterval(() => {
        if (spawned <= 15) {
          item.y += item.sp;
          if (item.y > cv.height + 12) spawn();
        }
        ctx.fillStyle = '#0c140e'; ctx.fillRect(0,0,cv.width,cv.height);
        if (spawned <= 15) {
          ctx.font = '28px sans-serif'; ctx.textAlign = 'center';
          ctx.fillText('🪙', item.x, item.y);
        }
        container.querySelector('#at-lbl').textContent = spawned>15 ? `🏁 ¡Completado! ${hits}/15 atrapados` : `Ronda ${spawned}/15 · Atrapados: ${hits}`;
      }, 33);
      cv.onclick = (e) => {
        if (spawned > 15) return;
        const rect = cv.getBoundingClientRect();
        const cx = (e.clientX-rect.left)*(cv.width/rect.width), cy = (e.clientY-rect.top)*(cv.height/rect.height);
        if (Math.hypot(cx-item.x, cy-(item.y-10)) <= 32) { hits++; play('moneda'); vib(20); spawn(); }
      };
      activeCleanup = () => clearInterval(iv);
      container.querySelector('#at-end').onclick = () => { stopActive(); onFinish('atrapa', hits, 0); };
      return;
    }

    // 14. Classic: Trampa o Tesoro
    if (kind === 'trampa') {
      let pot = 0, streak = 0, msg = 'Elige una de las 3 reliquias fósiles (1 es trampa).', dead = false;
      function render() {
        container.innerHTML = `
          <div class="note">Bote acumulado: <b style="color:var(--gold)">${pot} 🪙</b> · Racha: ${streak}</div>
          <div class="card-line acc">${msg}</div>
          <div class="btn-row" style="justify-content:center;margin:12px 0">
            ${[0,1,2].map(i=>`<button class="btn sec" style="font-size:24px;padding:16px 22px" data-r="${i}" ${dead?'disabled':''}>🦴</button>`).join('')}
          </div>
          <div class="btn-row" style="justify-content:center">
            <button class="btn gold" id="tr-cash">💰 Plantarse (${pot} 🪙)</button>
            <button class="btn sec" id="tr-rst">🔄 Reiniciar</button>
          </div>`;
        container.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>{
          if (dead) return;
          const trap = Math.floor(Math.random()*3), pick = +b.dataset.r;
          if (pick === trap) { pot = 0; streak = 0; dead = true; play('susto'); vib(60); msg = '💥 ¡TRAMPA! Perdiste el bote.'; }
          else { streak++; pot += 35 * streak; play('moneda'); vib(25); msg = `✨ ¡Tesoro auténtico! +${35*streak} 🪙 al bote.`; }
          render();
        });
        container.querySelector('#tr-cash').onclick = () => { stopActive(); onFinish('trampa', pot, streak); };
        container.querySelector('#tr-rst').onclick = () => { pot=0; streak=0; dead=false; msg='Elige una reliquia fósil.'; render(); };
      }
      render();
    }
  }

  return { launch, stopActive };
})();
