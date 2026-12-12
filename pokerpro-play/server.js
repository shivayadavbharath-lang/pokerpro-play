const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { Hand } = require('pokersolver');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static('public'));
app.get('/health', (_, res) => res.json({ ok: true, app: 'PokerPro Play', realMoney: false }));

const rooms = new Map();
const SUITS = ['s','h','d','c'];
const RANKS = ['2','3','4','5','6','7','8','9','T','J','Q','K','A'];
const makeDeck = () => RANKS.flatMap(r => SUITS.map(s => r+s)).sort(() => Math.random()-.5);
const code = () => crypto.randomBytes(3).toString('hex').toUpperCase();
const publicRoom = room => ({ code: room.code, variant: room.variant, format: room.format, smallBlind: room.smallBlind, bigBlind: room.bigBlind, seats: room.seats.map(p => p ? ({id:p.id,name:p.name,stack:p.stack,bet:p.bet, folded:p.folded, dealer:p.dealer, connected:p.connected}) : null), board: room.board, pot: room.pot, phase: room.phase, turn: room.turn, handNumber: room.handNumber, message: room.message, currentBet: room.currentBet, minRaise: room.minRaise });
function roomFor(socket) { return socket.data.room ? rooms.get(socket.data.room) : null; }
function emitRoom(room) { io.to(room.code).emit('table', publicRoom(room)); }
function emitPrivate(room) { for (const p of room.seats.filter(Boolean)) io.to(p.id).emit('private', { hole: p.hole || [], isDealer: p.dealer, isTurn: room.turn === p.seat }); }
function playerAt(room, seat) { return room.seats[seat]; }
function nextOccupied(room, from, predicate = () => true) { for(let n=1;n<=9;n++){ const s=(from+n)%9; const p=room.seats[s]; if(p && predicate(p)) return s; } return -1; }
function active(room) { return room.seats.filter(p => p && !p.folded && p.stack >= 0); }
function cardName(c) { return c; }
function evaluate(player, board, variant) {
  if (variant === 'TEXAS_HOLDEM') return Hand.solve([...player.hole, ...board].map(cardName));
  let best = null;
  const combos = a => a.length < 2 ? [] : a.flatMap((x,i) => a.slice(i+1).map(y => [x,y]));
  for (const h of combos(player.hole)) for (const b of combos(board).flatMap((x,i,arr)=>arr.slice(i+1).flatMap((y,j)=>arr.slice(i+j+2).map(z=>[...x,...y,z])))) {
    const hand = Hand.solve([...h,...b].map(cardName));
    if (!best || Hand.winners([best, hand])[0] === hand) best = hand;
  }
  return best;
}
function settle(room) {
  const contenders = active(room);
  if (contenders.length === 1) {
    contenders[0].stack += room.pot;
    room.message = `${contenders[0].name} wins ${room.pot} chips (everyone else folded).`;
  } else {
    const solved = contenders.map(p => ({p, hand:evaluate(p, room.board, room.variant)}));
    const winners = Hand.winners(solved.map(x=>x.hand));
    const winningPlayers = solved.filter(x=>winners.includes(x.hand));
    const share = Math.floor(room.pot / winningPlayers.length);
    winningPlayers.forEach(x=>x.p.stack += share);
    room.message = `${winningPlayers.map(x=>x.p.name).join(', ')} win ${share} chips each at showdown.`;
  }
  room.pot=0; room.phase='SHOWDOWN'; room.turn=-1; emitRoom(room); emitPrivate(room);
}
function advanceStreet(room) {
  room.seats.filter(Boolean).forEach(p=>p.bet=0);
  room.currentBet=0; room.minRaise=room.bigBlind;
  if(room.phase==='PREFLOP') { room.phase='FLOP'; room.board.push(room.deck.pop(),room.deck.pop(),room.deck.pop()); }
  else if(room.phase==='FLOP') { room.phase='TURN'; room.board.push(room.deck.pop()); }
  else if(room.phase==='TURN') { room.phase='RIVER'; room.board.push(room.deck.pop()); }
  else { settle(room); return; }
  room.message = `${room.phase.toLowerCase()} dealt.`;
  room.turn = nextOccupied(room, room.dealerSeat, p=>!p.folded && p.stack>0);
  if(room.turn<0) { if(room.phase==='RIVER') settle(room); else advanceStreet(room); }
  else { emitRoom(room); emitPrivate(room); }
}
function startHand(room, player) {
  if (!player.dealer) return {error:'Only the dealer can start a hand.'};
  if (!['WAITING','SHOWDOWN'].includes(room.phase)) return {error:'A hand is already in progress.'};
  const seated=room.seats.filter(p=>p && p.stack>0);
  if(seated.length<2) return {error:'At least two funded players must be seated.'};
  room.handNumber++; room.deck=makeDeck(); room.board=[]; room.pot=0; room.currentBet=room.bigBlind; room.minRaise=room.bigBlind;
  room.seats.filter(Boolean).forEach(p=>{p.folded=false;p.bet=0;p.hole=[];});
  const sb=nextOccupied(room,room.dealerSeat,p=>p.stack>0), bb=nextOccupied(room,sb,p=>p.stack>0);
  const post=(seat,amount)=>{const p=room.seats[seat];const n=Math.min(amount,p.stack);p.stack-=n;p.bet=n;room.pot+=n;};
  post(sb,room.smallBlind);post(bb,room.bigBlind);
  const holeCount = room.variant === 'OMAHA' ? 4 : 2;
  for(let i=0;i<holeCount;i++) room.seats.filter(Boolean).forEach(p=>{if(p.stack>0 || p.bet>0)p.hole.push(room.deck.pop());});
  room.phase='PREFLOP'; room.turn=nextOccupied(room,bb,p=>!p.folded && p.stack>0);
  room.message=`Hand ${room.handNumber} started by dealer ${player.name}.`;
  emitRoom(room);emitPrivate(room);return {ok:true};
}
function act(room, player, action, amount=0) {
  if(room.phase==='WAITING'||room.phase==='SHOWDOWN') return {error:'No hand is currently active.'};
  if(room.turn!==player.seat) return {error:'It is not your turn.'};
  const toCall=Math.max(0,room.currentBet-player.bet);
  if(action==='fold') player.folded=true;
  else if(action==='check' && toCall>0) return {error:'You cannot check while facing a bet.'};
  else if(action==='call') {const n=Math.min(toCall,player.stack);player.stack-=n;player.bet+=n;room.pot+=n;}
  else if(action==='bet'||action==='raise') {
    const target=Math.max(0,Math.floor(Number(amount)||0));
    const needed=target-player.bet;
    if(target<=room.currentBet || needed>player.stack) return {error:'Invalid bet amount.'};
    if(target-room.currentBet<room.minRaise && needed<player.stack) return {error:`Minimum raise is ${room.currentBet+room.minRaise}.`};
    const raiseBy=target-room.currentBet; room.minRaise=Math.max(room.minRaise,raiseBy); room.currentBet=target;
    player.stack-=needed;player.bet=target;room.pot+=needed;
  } else if(action==='allin') {
    const n=player.stack;player.stack=0;player.bet+=n;room.pot+=n;
    if(player.bet>room.currentBet){room.minRaise=Math.max(room.minRaise,player.bet-room.currentBet);room.currentBet=player.bet;}
  } else return {error:'Unknown action.'};
  const remaining=active(room);
  if(remaining.length<=1){settle(room);return {ok:true};}
  const eligible=room.seats.filter(p=>p && !p.folded && p.stack>0);
  const allMatched=eligible.every(p=>p.bet===room.currentBet);
  if(allMatched && room.seats.filter(p=>p && !p.folded && p.stack>0).length<=1){advanceStreet(room);return {ok:true};}
  if(allMatched && room.seats.filter(p=>p && !p.folded && p.stack>0).length>0 && room.seats.filter(p=>p && !p.folded && p.stack>0).every(p=>p.bet===room.currentBet)) {
    const acted=room.seats.filter(p=>p && !p.folded && p.stack>0);
    if(acted.length && acted.every(p=>p.bet===room.currentBet) && room.turn===player.seat) { advanceStreet(room); return {ok:true}; }
  }
  room.turn=nextOccupied(room,player.seat,p=>!p.folded && p.stack>0);
  if(room.turn<0) { advanceStreet(room); return {ok:true}; }
  emitRoom(room);emitPrivate(room);return {ok:true};
}
io.on('connection', socket=>{
  socket.on('createRoom',(data,cb=()=>{})=>{
    const roomCode=code();const room={code:roomCode,variant:data.variant==='OMAHA'?'OMAHA':'TEXAS_HOLDEM',format:data.format==='TOURNAMENT'?'TOURNAMENT':'CASH',smallBlind:Math.max(1,Number(data.smallBlind)||10),bigBlind:Math.max(2,Number(data.bigBlind)||20),seats:Array(9).fill(null),board:[],pot:0,phase:'WAITING',turn:-1,handNumber:0,message:'Waiting for players.',currentBet:0,minRaise:20,deck:[],dealerSeat:0};
    rooms.set(roomCode,room);join(socket,room,data.name,cb);
  });
  socket.on('joinRoom',(data,cb=()=>{})=>{const room=rooms.get(String(data.code||'').toUpperCase());if(!room)return cb({error:'Club code not found.'});join(socket,room,data.name,cb);});
  socket.on('sit',(seat,cb=()=>{})=>{const room=roomFor(socket);if(!room)return cb({error:'Join a club first.'});const p=room.seats.find(x=>x&&x.id===socket.id);if(!p)return cb({error:'Player not found.'});if(room.phase!=='WAITING'&&room.phase!=='SHOWDOWN')return cb({error:'Wait until the hand ends to change seats.'});if(!Number.isInteger(seat)||seat<0||seat>8||room.seats[seat])return cb({error:'That seat is unavailable.'});room.seats[p.seat]=null;p.seat=seat;room.seats[seat]=p;emitRoom(room);cb({ok:true});});
  socket.on('startHand',cb=>{const room=roomFor(socket);const p=room&&room.seats.find(x=>x&&x.id===socket.id);const result=room&&p?startHand(room,p):{error:'Join a club first.'};if(cb)cb(result);});
  socket.on('action',(data,cb=()=>{})=>{const room=roomFor(socket);const p=room&&room.seats.find(x=>x&&x.id===socket.id);const result=room&&p?act(room,p,data.action,data.amount):{error:'Join a club first.'};cb(result);});
  socket.on('disconnect',()=>{const room=roomFor(socket);if(!room)return;const p=room.seats.find(x=>x&&x.id===socket.id);if(p){p.connected=false;emitRoom(room);}});
});
function join(socket,room,name,cb){const seat=room.seats.findIndex(x=>!x);if(seat<0)return cb({error:'This 9-seat table is full.'});const player={id:socket.id,name:String(name||'Player').trim().slice(0,18)||'Player',stack:1000,bet:0,folded:false,dealer:room.seats.every(x=>!x),connected:true,seat,hole:[]};room.seats[seat]=player;if(player.dealer)room.dealerSeat=seat;socket.join(room.code);socket.data.room=room.code;cb({ok:true,code:room.code,seat,dealer:player.dealer});emitRoom(room);emitPrivate(room);}
const PORT=process.env.PORT||3000;server.listen(PORT,'0.0.0.0',()=>console.log(`PokerPro Play running on ${PORT}`));
