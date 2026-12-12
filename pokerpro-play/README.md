# PokerPro Play — MVP 0.1

A separate, mobile-friendly multiplayer poker prototype. This is **not PokerPro Cloud**.

## Included
- Private clubs with six-character invitation codes
- Nine seats per table
- Texas Hold'em and four-card Omaha selection
- Cash-game and tournament mode selection (the current prototype uses a common chip table for both)
- Virtual starting stacks; dealer-only hand start
- Server-authoritative dealing and player actions
- Responsive browser UI and Socket.IO live table updates
- No deposits, withdrawals, payment processing, cash-out, or real-money wagering

## Run locally
Requires Node.js 18 or newer.

```bash
npm install
npm start
```

Open `http://localhost:3000` on your computer or phone on the same Wi-Fi network using the computer's local IP address and port 3000.

## Important MVP limitations
This is an early playable foundation, not a production poker platform. Rooms and chip balances are held in server memory and reset when the server restarts. Reconnection, durable accounts, tournament blind schedules, side-pot accounting, complete Omaha rules validation, anti-collusion controls, security hardening, and automated tests still need implementation and verification before public use. Do not use it for real-money play.

## Planned next build
1. Persistent accounts, sessions, clubs, and chip ledger (PostgreSQL)
2. Complete poker betting-round and side-pot engine with tested Hold'em/Omaha hand evaluation
3. Tournament registration, blind levels, elimination, and payouts in virtual chips
4. Reconnect handling, hand histories, moderation, audit logs, and admin tools
5. Deployment, monitoring, and security review

Real-money functionality is intentionally excluded. Any future consideration requires separate legal/regulatory review, compliance design, and payment-provider approval; it is not simply an on/off setting.
