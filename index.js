
const express = require("express");
const TelegramBot = require("node-telegram-bot-api");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

const GOLD_API = "https://api.gold-api.com/price/XAU";

app.get("/health", (req, res) => {
  res.json({
    status: "OK",
    app: "MIFADO GOLD AI",
    mode: "DEMO"
  });
});

app.get("/api/gold", async (req, res) => {
  try {
    const response = await fetch(GOLD_API);
    if (!response.ok) throw new Error("Price service error");

    const data = await response.json();

    res.json({
      symbol: "XAU/USD",
      price: Number(data.price),
      updatedAt: data.updatedAt || new Date().toISOString()
    });
  } catch (error) {
    res.status(503).json({
      error: "Gold price unavailable"
    });
  }
});

// Real broker execution is intentionally disabled.
// A broker API adapter, account authorization and risk checks
// must be configured before any live order can be enabled.
app.post("/api/live-order", (req, res) => {
  res.status(403).json({
    status: "DISABLED",
    message: "Live trading is not configured. Demo mode only."
  });
});

app.get("/", (req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>MIFADO GOLD AI</title>
<style>
*{box-sizing:border-box}
body{
 margin:0;background:#080d13;color:#f5f5f5;
 font-family:Arial,sans-serif;padding:16px
}
header{text-align:center;padding:16px}
h1{color:#eac45b;letter-spacing:2px}
.sub{color:#9aa5b1;font-size:12px}
.container{max-width:850px;margin:auto}
.card{
 background:#111b26;border:1px solid #263342;
 border-radius:16px;padding:18px;margin:14px 0
}
.price{font-size:35px;color:#f3ca58;font-weight:bold}
.muted{color:#96a3b1;font-size:13px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.stat{
 background:#0a131d;padding:14px;border-radius:12px
}
.stat strong{display:block;font-size:20px;margin-top:7px}
input{
 width:100%;padding:13px;margin:7px 0;
 border-radius:9px;border:1px solid #354354;
 background:#09121c;color:white;font-size:16px
}
button{
 border:0;border-radius:10px;padding:14px;
 font-weight:bold;font-size:14px;cursor:pointer
}
.buy{background:#20a879;color:white}
.sell{background:#d64d55;color:white}
.close{background:#344354;color:white;padding:9px}
.refresh{background:#eac45b;color:#111}
.actions{display:grid;grid-template-columns:1fr 1fr;gap:10px}
table{width:100%;border-collapse:collapse;font-size:12px}
td,th{padding:10px 5px;border-bottom:1px solid #293442;text-align:left}
.green{color:#36d69a}
.red{color:#ff7373}
.notice{
 border:1px solid #94752d;background:#211c10;
 color:#f1d47d;padding:12px;border-radius:10px;
 font-size:12px;line-height:1.6
}
@media(max-width:450px){
 body{padding:10px}
 .price{font-size:29px}
 .card{padding:14px}
}
</style>
</head>
<body>
<div class="container">

<header>
<h1>MIFADO GOLD AI</h1>
<div class="sub">PERSONAL GOLD TRADING TERMINAL</div>
</header>

<div class="notice">
DEMO MODE — All orders are simulated.
No real money or broker orders are used.
</div>

<div class="card">
<div class="muted">GOLD MARKET · XAU/USD</div>
<div class="price" id="price">Loading...</div>
<div class="muted" id="updated">Connecting to market...</div>
<br>
<button class="refresh" onclick="loadPrice()">REFRESH PRICE</button>
</div>

<div class="card">
<h3>DEMO ACCOUNT</h3>
<div class="grid">
<div class="stat">
<span class="muted">Balance</span>
<strong id="balance">$1,000.00</strong>
</div>
<div class="stat">
<span class="muted">Equity</span>
<strong id="equity">$1,000.00</strong>
</div>
<div class="stat">
<span class="muted">Open Trades</span>
<strong id="openCount">0</strong>
</div>
<div class="stat">
<span class="muted">Total P/L</span>
<strong id="profit">$0.00</strong>
</div>
</div>
</div>

<div class="card">
<h3>OPEN DEMO TRADE</h3>

<label class="muted">Trade size in USD</label>
<input id="amount" type="number" min="1" value="100">

<label class="muted">Stop Loss Price (optional)</label>
<input id="sl" type="number" step="0.01" placeholder="Example: 4300">

<label class="muted">Take Profit Price (optional)</label>
<input id="tp" type="number" step="0.01" placeholder="Example: 4400">

<div class="actions">
<button class="buy" onclick="openTrade('LONG')">BUY / LONG</button>
<button class="sell" onclick="openTrade('SHORT')">SELL / SHORT</button>
</div>
<p class="muted">
Demo orders use the latest available indicative gold price.
</p>
</div>

<div class="card">
<h3>OPEN POSITIONS</h3>
<div id="positions" class="muted">No open trades.</div>
</div>

<div class="card">
<h3>TRADE HISTORY</h3>
<div id="history" class="muted">No closed trades.</div>
</div>

</div>

<script>
const KEY = "mifado_gold_demo_v1";

let state = JSON.parse(localStorage.getItem(KEY) || "null") || {
 balance: 1000,
 positions: [],
 history: []
};

let goldPrice = 0;

function save(){
 localStorage.setItem(KEY,JSON.stringify(state));
}

function money(n){
 return "$" + Number(n).toFixed(2);
}

async function loadPrice(){
 const el = document.getElementById("price");
 try{
  const r = await fetch("/api/gold");
  if(!r.ok) throw new Error("Price unavailable");
  const d = await r.json();
  goldPrice = Number(d.price);

  if(!Number.isFinite(goldPrice) || goldPrice <= 0)
   throw new Error("Invalid price");

  el.textContent = money(goldPrice);
  document.getElementById("updated").textContent =
   "Updated: " + new Date(d.updatedAt).toLocaleString();

  checkStops();
  render();
 }catch(e){
  el.textContent = "Unavailable";
  document.getElementById("updated").textContent =
   "Could not retrieve gold price.";
 }
}

function pnl(position){
 const change = position.side === "LONG"
  ? goldPrice - position.entry
  : position.entry - goldPrice;

 return change * (position.amount / position.entry);
}

function openTrade(side){
 if(!goldPrice){
  alert("Gold price is not available.");
  return;
 }

 const amount = Number(document.getElementById("amount").value);
 const sl = Number(document.getElementById("sl").value) || 0;
 const tp = Number(document.getElementById("tp").value) || 0;

 if(!Number.isFinite(amount) || amount <= 0){
  alert("Enter a valid trade size.");
  return;
 }

 if(amount > state.balance){
  alert("Insufficient demo balance.");
  return;
 }

 if(sl && ((side === "LONG" && sl >= goldPrice) ||
           (side === "SHORT" && sl <= goldPrice))){
  alert("Stop Loss is on the wrong side of entry.");
  return;
 }

 if(tp && ((side === "LONG" && tp <= goldPrice) ||
           (side === "SHORT" && tp >= goldPrice))){
  alert("Take Profit is on the wrong side of entry.");
  return;
 }

 const position = {
  id: Date.now(),
  side,
  amount,
  entry: goldPrice,
  sl,
  tp,
  opened: new Date().toISOString()
 };

 state.balance -= amount;
 state.positions.push(position);
 save();
 render();
}

function closeTrade(id,reason="Manual close"){
 const p = state.positions.find(x => x.id === id);
 if(!p || !goldPrice) return;

 const result = pnl(p);

 state.balance += p.amount + result;

 state.history.unshift({
  ...p,
  exit: goldPrice,
  result,
  reason,
  closed: new Date().toISOString()
 });

 state.positions = state.positions.filter(x => x.id !== id);
 save();
 render();
}

function checkStops(){
 if(!goldPrice) return;

 [...state.positions].forEach(p=>{
  if(p.side === "LONG"){
   if(p.sl && goldPrice <= p.sl)
    closeTrade(p.id,"Stop Loss");
   else if(p.tp && goldPrice >= p.tp)
    closeTrade(p.id,"Take Profit");
  }else{
   if(p.sl && goldPrice >= p.sl)
    closeTrade(p.id,"Stop Loss");
   else if(p.tp && goldPrice <= p.tp)
    closeTrade(p.id,"Take Profit");
  }
 });
}

function render(){
 let floating = 0;
 state.positions.forEach(p=>floating += goldPrice ? pnl(p) : 0);

 const equity = state.balance +
  state.positions.reduce((s,p)=>s+p.amount,0) + floating;

 document.getElementById("balance").textContent=money(state.balance);
 document.getElementById("equity").textContent=money(equity);
 document.getElementById("openCount").textContent=state.positions.length;

 const realized = state.history.reduce((s,p)=>s+p.result,0);
 const total = realized + floating;
 const profitEl = document.getElementById("profit");
 profitEl.textContent=money(total);
 profitEl.className=total>=0?"green":"red";

 const positions = document.getElementById("positions");

 if(!state.positions.length){
  positions.textContent="No open trades.";
 }else{
  positions.innerHTML = state.positions.map(p=>{
   const value = goldPrice ? pnl(p) : 0;
   return \`
    <div class="stat" style="margin:10px 0">
     <b class="\${p.side==="LONG"?"green":"red"}">
      \${p.side}
     </b>
     <p>Entry: \${money(p.entry)}</p>
     <p>Size: \${money(p.amount)}</p>
     <p>Floating P/L:
      <b class="\${value>=0?"green":"red"}">\${money(value)}</b>
     </p>
     <p>SL: \${p.sl || "Not set"} · TP: \${p.tp || "Not set"}</p>
     <button class="close" onclick="closeTrade(\${p.id})">
      CLOSE POSITION
     </button>
    </div>\`;
  }).join("");
 }

 const history = document.getElementById("history");

 if(!state.history.length){
  history.textContent="No closed trades.";
 }else{
  history.innerHTML = "<table><tr><th>Side</th><th>Entry</th><th>Exit</th><th>P/L</th></tr>" +
   state.history.slice(0,30).map(p=>\`
    <tr>
     <td>\${p.side}</td>
     <td>\${money(p.entry)}</td>
     <td>\${money(p.exit)}</td>
     <td class="\${p.result>=0?"green":"red"}">\${money(p.result)}</td>
    </tr>
   \`).join("") + "</table>";
 }
}

loadPrice();
render();
setInterval(loadPrice,30000);
</script>
</body>
</html>`);
});

if(process.env.TELEGRAM_BOT_TOKEN){
 const bot = new TelegramBot(
  process.env.TELEGRAM_BOT_TOKEN,
  {polling:true}
 );

 bot.onText(/\/start/,msg=>{
  bot.sendMessage(
   msg.chat.id,
   "Welcome to MIFADO GOLD AI!\nDemo trading terminal is available."
  );
 });

 bot.onText(/\/price/,async msg=>{
  try{
   const r=await fetch(GOLD_API);
   if(!r.ok) throw new Error("Price error");
   const d=await r.json();
   bot.sendMessage(
    msg.chat.id,
    "Gold XAU/USD: $" + Number(d.price).toFixed(2)
   );
  }catch(e){
   bot.sendMessage(msg.chat.id,"Gold price unavailable.");
  }
 });
}

app.listen(PORT,()=>{
 console.log("MIFADO GOLD AI running on port "+PORT);
});
