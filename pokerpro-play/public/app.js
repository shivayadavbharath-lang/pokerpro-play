
// PokerPro permanent player identity
const pokerProPlayerId = localStorage.getItem("pokerpro_player_id") || crypto.randomUUID();
localStorage.setItem("pokerpro_player_id", pokerProPlayerId);

const socket=io();let mySeat=-1,myDealer=false,myHole=[];const $=id=>document.getElementById(id);const lobby=$('lobby'),tableView=$('tableView');
function error(id,msg){$(id).textContent=msg||''}
function enter(result){if(!result||result.error){error('lobbyError',result?.error||'Could not join club.');return;}mySeat=result.seat;myDealer=result.dealer;lobby.classList.add('hidden');tableView.classList.remove('hidden');$('roomCode').textContent=result.code;error('lobbyError','');}
$('create').onclick=()=>socket.emit('createRoom',{name:$('name').value,variant:$('variant').value,format:$('format').value},enter);
$('join').onclick=()=>socket.emit('joinRoom',{name:$('name').value,code:$('clubCode').value.trim().toUpperCase()},enter);
$('copyCode').onclick=async()=>{try{await navigator.clipboard.writeText($('roomCode').textContent);$('copyCode').textContent='Copied';}catch{$('copyCode').textContent=$('roomCode').textContent;}};
$('start').onclick=()=>socket.emit('startHand',r=>error('actionError',r?.error||''));
document.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>socket.emit('action',{action:b.dataset.action,amount:Number($('betAmount').value)},r=>error('actionError',r?.error||'')));
socket.on('private',d=>{myHole=d.hole||[];myDealer=d.isDealer;renderMyCards();$('start').disabled=!myDealer;$('start').style.opacity=myDealer?'1':'.45';$('start').textContent=myDealer?'Dealer: Start hand':'Waiting for dealer';});
socket.on('table',renderTable);
function card(c){const suit=c.slice(-1),rank=c.slice(0,-1);const symbols={s:'♠',h:'♥',d:'♦',c:'♣'};return `<span class="playingCard ${suit==='h'||suit==='d'?'red':''}">${rank==='T'?'10':rank}${symbols[suit]}</span>`;}
function renderMyCards(){ $('myCards').innerHTML=myHole.length?myHole.map(card).join(''):'<span class="muted">Your cards appear here</span>'; }
function renderTable(t){$('phase').textContent=t.phase;$('pot').textContent=t.pot;$('tableMessage').textContent=t.message||'';$('board').innerHTML=t.board.map(card).join('');$('seats').innerHTML=t.seats.map((p,i)=>p?`<div class="seat ${i===mySeat?'me':''} ${t.turn===i?'turn':''}"><span class="name">${escapeHtml(p.name)}${i===mySeat?' (YOU)':''}</span><span class="chips">${p.stack} chips</span><div class="tag">${p.dealer?'DEALER ':''}${p.folded?'FOLDED':p.bet?'BET '+p.bet:''}${t.turn===i?' • YOUR TURN':''}</div></div>`:`<div class="seat"><span class="name">Seat ${i+1}</span><span class="chips">Open seat</span></div>`).join('');}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
