
const express = require("express");
const TelegramBot = require("node-telegram-bot-api");

const app = express();
const PORT = process.env.PORT || 3000;
const GOLD_API = "https://api.gold-api.com/price/XAU";

app.use(express.json());

const CONFIG = {
  initialBalance: 1000,
  tradeSize: 25,
  maxPositions: 3,
  dailyLossLimit: 50,
  stopLossPercent: 0.004,
  takeProfitPercent: 0.008,
  interval: 30000
};

const account = {
  balance: CONFIG.initialBalance,
  positions: [],
  history: [],
  prices: [],
  auto: false,
  dailyProfit: 0,
  day: new Date().toISOString().slice(0, 10),
  lastSignal: "WAITING",
  lastUpdated: null
};

let goldPrice = 0;
let priceError = false;

function today() {
  return new Date().toISOString().slice(0, 10);
}

function resetDay() {
  if (account.day !== today()) {
    account.day = today();
    account.dailyProfit = 0;
  }
}

function money(n) {
  return Number(n || 0).toFixed(2);
}

function getPnL(p, price = goldPrice) {
  const change = p.side === "LONG"
    ? price - p.entry
    : p.entry - price;

  return p.amount * change / p.entry;
}

function closePosition(id, reason) {
  const p = account.positions.find(x => x.id === id);
  if (!p || !goldPrice) return;

  const result = getPnL(p);

  account.balance += p.amount + result;
  account.dailyProfit += result;

  account.history.unshift({
    ...p,
    exit: goldPrice,
    result,
    reason,
    closed: new Date().toISOString()
  });

  account.positions = account.positions.filter(x => x.id !== id);
  account.history = account.history.slice(0, 100);
}

function openPosition(side, amount = CONFIG.tradeSize, automatic = false) {
  if (!goldPrice) return false;
  if (account.positions.length >= CONFIG.maxPositions) return false;
  if (amount > account.balance || amount <= 0) return false;

  const entry = goldPrice;

  const sl = side === "LONG"
    ? entry * (1 - CONFIG.stopLossPercent)
    : entry * (1 + CONFIG.stopLossPercent);

  const tp = side === "LONG"
    ? entry * (1 + CONFIG.takeProfitPercent)
    : entry * (1 - CONFIG.takeProfitPercent);

  account.balance -= amount;

  account.positions.push({
    id: Date.now() + Math.random(),
    side,
    amount,
    entry,
    sl,
    tp,
    automatic,
    opened: new Date().toISOString()
  });

  return true;
}

function checkStops() {
  if (!goldPrice) return;

  [...account.positions].forEach(p => {
    if (p.side === "LONG") {
      if (goldPrice <= p.sl) closePosition(p.id, "STOP LOSS");
      else if (goldPrice >= p.tp) closePosition(p.id, "TAKE PROFIT");
    } else {
      if (goldPrice >= p.sl) closePosition(p.id, "STOP LOSS");
      else if (goldPrice <= p.tp) closePosition(p.id, "TAKE PROFIT");
    }
  });
}

// Algorithmic demo strategy: SMA crossover.
// It requires at least 16 price samples before producing signals.
function analyzeMarket() {
  const prices = account.prices;

  if (prices.length < 16) {
    account.lastSignal = "COLLECTING DATA";
    return;
  }

  const fastNow = prices.slice(-5).reduce((a, b) => a + b, 0) / 5;
  const slowNow = prices.slice(-15).reduce((a, b) => a + b, 0) / 15;

  const previous = prices.slice(0, -1);
  const fastPrev = previous.slice(-5).reduce((a, b) => a + b, 0) / 5;
  const slowPrev = previous.slice(-15).reduce((a, b) => a + b, 0) / 15;

  if (fastPrev <= slowPrev && fastNow > slowNow) {
    account.lastSignal = "BUY";
    if (account.auto) openPosition("LONG", CONFIG.tradeSize, true);
  } else if (fastPrev >= slowPrev && fastNow < slowNow) {
    account.lastSignal = "SELL";
    if (account.auto) openPosition("SHORT", CONFIG.tradeSize, true);
  } else {
    account.lastSignal = fastNow > slowNow ? "BULLISH" : "BEARISH";
  }
}

async function updateMarket() {
  try {
    const response = await fetch(GOLD_API);
    if (!response.ok) throw new Error("Gold API unavailable");

    const data = await response.json();
    const price = Number(data.price);

    if (!Number.isFinite(price) || price <= 0) {
      throw new Error("Invalid gold price");
    }

    goldPrice = price;
    priceError = false;
    account.lastUpdated = new Date().toISOString();

    account.prices.push(price);
    account.prices = account.prices.slice(-100);

    resetDay();
    checkStops();

    if (account.dailyProfit <= -CONFIG.dailyLossLimit) {
      account.auto = false;
      account.lastSignal = "DAILY LOSS LIMIT";
    }

    analyzeMarket();

  } catch (error) {
    priceError = true;
    console.error("Market update:", error.message);
  }
}

setInterval(updateMarket, CONFIG.interval);
updateMarket();

app.get("/health", (req, res) => {
  res.json({
    status: "OK",
    app: "MIFADO GOLD AI",
    mode: "DEMO"
  });
});

app.get("/api/gold", (req, res) => {
  if (!goldPrice) {
    return res.status(503).json({ error: "Price unavailable" });
  }

  res.json({
    symbol: "XAU/USD",
    price: goldPrice,
    updatedAt: account.lastUpdated
  });
});

app.get("/api/account", (req, res) => {
  const floating = account.positions.reduce(
    (sum, p) => sum + getPnL(p),
    0
  );

  res.json({
    mode: "DEMO",
    balance: account.balance,
    equity: account.balance +
      account.positions.reduce((s, p) => s + p.amount, 0) + floating,
    floating,
    dailyProfit: account.dailyProfit,
    positions: account.positions,
    history: account.history.slice(0, 30),
    auto: account.auto,
    signal: account.lastSignal,
    price: goldPrice,
    priceError,
    config: CONFIG
  });
});

app.post("/api/auto", (req, res) => {
  if (req.body.enabled === true) {
    resetDay();

    if (account.dailyProfit <= -CONFIG.dailyLossLimit) {
      return res.status(403).json({
        error: "Daily loss limit reached. Auto trading is locked."
      });
    }

    account.auto = true;
  } else {
    account.auto = false;
  }

  res.json({ auto: account.auto });
});

app.post("/api/trade", (req, res) => {
  const side = req.body.side;

  if (!["LONG", "SHORT"].includes(side)) {
    return res.status(400).json({ error: "Invalid trade direction" });
  }

  const ok = openPosition(side, CONFIG.tradeSize, false);

  if (!ok) {
    return res.status(400).json({
      error: "Cannot open trade. Check balance or position limit."
    });
  }

  res.json({ success: true });
});

app.post("/api/close/:id", (req, res) => {
  const id = Number(req.params.id);
  const p = account.positions.find(x => x.id === id);

  if (!p) return res.status(404).json({ error: "Position not found" });

  closePosition(p.id, "MANUAL CLOSE");
  res.json({ success: true });
});

// Live broker trading remains disabled.
app.post("/api/live-order", (req, res) => {
  res.status(403).json({
    status: "DISABLED",
    message: "Demo only. No broker is connected."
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
body{margin:0;background:#080d13;color:#f5f5f5;font-family:Arial,sans-serif;padding:14px}
.container{max-width:850px;margin:auto}
header{text-align:center;padding:12px}
h1{color:#eac45b;letter-spacing:2px}
.card{background:#111b26;border:1px solid #293747;border-radius:16px;padding:17px;margin:13px 0}
.price{font-size:35px;color:#f3ca58;font-weight:bold}
.muted{color:#96a3b1;font-size:13px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.stat{background:#0a131d;padding:13px;border-radius:11px;overflow-wrap:anywhere}
.stat strong{display:block;font-size:20px;margin-top:7px}
button{border:0;border-radius:10px;padding:13px;font-weight:bold;cursor:pointer}
.gold{background:#eac45b;color:#111}
.buy{background:#20a879;color:white}
.sell{background:#d64d55;color:white}
.dark{background:#344354;color:white}
.actions{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.notice{border:1px solid #94752d;background:#211c10;color:#f1d47d;padding:12px;border-radius:10px;font-size:12px;line-height:1.6}
.green{color:#36d69a}.red{color:#ff7373}
table{width:100%;border-collapse:collapse;font-size:12px}
td,th{padding:9px 4px;border-bottom:1px solid #293442;text-align:start}
#language{float:right}
.badge{display:inline-block;padding:6px 10px;border-radius:8px;background:#24313e;color:#eac45b;font-size:12px}
@media(max-width:450px){body{padding:9px}.price{font-size:29px}.card{padding:13px}}
</style>
</head>
<body>
<div class="container">
<header>
<button class="gold" id="language" onclick="toggleLanguage()">FA / EN</button>
<h1>MIFADO GOLD AI</h1>
<div class="muted" data-i="subtitle">PERSONAL GOLD TRADING TERMINAL</div>
</header>

<div class="notice" data-i="demo">
DEMO MODE ONLY — Simulated trades. No real money or broker orders.
</div>

<div class="card">
<div class="muted">XAU / USD</div>
<div class="price" id="price">Loading...</div>
<div class="muted" id="updated">Connecting...</div>
</div>

<div class="card">
<h3 data-i="account">DEMO ACCOUNT</h3>
<div class="grid">
<div class="stat"><span class="muted" data-i="balance">Balance</span><strong id="balance">$1,000</strong></div>
<div class="stat"><span class="muted" data-i="equity">Equity</span><strong id="equity">$1,000</strong></div>
<div class="stat"><span class="muted" data-i="open">Open trades</span><strong id="count">0</strong></div>
<div class="stat"><span class="muted" data-i="profit">Total P/L</span><strong id="profit">$0</strong></div>
</div>
</div>

<div class="card">
<h3 data-i="robot">AI AUTO TRADER</h3>
<p><span class="badge" id="autoStatus">OFF</span></p>
<p class="muted" data-i="robotDesc">The algorithm checks the gold market every 30 seconds and looks for moving-average crossover signals.</p>
<div class="grid">
<div class="stat"><span class="muted" data-i="signal">Market signal</span><strong id="signal">WAITING</strong></div>
<div class="stat"><span class="muted" data-i="daily">Daily P/L</span><strong id="daily">$0</strong></div>
<div class="stat"><span class="muted" data-i="size">Trade size</span><strong>$25</strong></div>
<div class="stat"><span class="muted" data-i="limit">Daily loss limit</span><strong>$50</strong></div>
</div>
<br>
<div class="actions">
<button class="buy" onclick="setAuto(true)" data-i="start">START AUTO</button>
<button class="sell" onclick="setAuto(false)" data-i="stop">STOP AUTO</button>
</div>
<p class="muted" data-i="warning">Automatic trading is experimental and demo-only. It can lose demo funds.</p>
</div>

<div class="card">
<h3 data-i="manual">MANUAL DEMO TRADE</h3>
<div class="actions">
<button class="buy" onclick="trade('LONG')" data-i="buy">BUY / LONG</button>
<button class="sell" onclick="trade('SHORT')" data-i="sell">SELL / SHORT</button>
</div>
</div>

<div class="card">
<h3 data-i="positions">OPEN POSITIONS</h3>
<div id="positions" class="muted">None</div>
</div>

<div class="card">
<h3 data-i="history">TRADE HISTORY</h3>
<div id="history" class="muted">None</div>
</div>
</div>

<script>
let lang = localStorage.getItem("mifado_lang") || "en";

const words = {
en:{
subtitle:"PERSONAL GOLD TRADING TERMINAL",
demo:"DEMO MODE ONLY — Simulated trades. No real money or broker orders.",
account:"DEMO ACCOUNT",balance:"Balance",equity:"Equity",open:"Open trades",
profit:"Total P/L",robot:"AI AUTO TRADER",
robotDesc:"The algorithm checks the gold market every 30 seconds and looks for moving-average crossover signals.",
signal:"Market signal",daily:"Daily P/L",size:"Trade size",limit:"Daily loss limit",
start:"START AUTO",stop:"STOP AUTO",
warning:"Automatic trading is experimental and demo-only. It can lose demo funds.",
manual:"MANUAL DEMO TRADE",buy:"BUY / LONG",sell:"SELL / SHORT",
positions:"OPEN POSITIONS",history:"TRADE HISTORY",none:"No positions.",
close:"CLOSE",entry:"Entry",sl:"Stop Loss",tp:"Take Profit",
side:"Direction",result:"P/L",updated:"Updated: ",on:"ON",off:"OFF",
error:"Request failed",started:"Automatic demo trading started.",
stopped:"Automatic trading stopped.",confirm:"Are you sure?"
},
fa:{
subtitle:"سامانه شخصی معاملات طلا",
demo:"فقط حالت آزمایشی — معاملات شبیه‌سازی‌شده هستند و پول واقعی استفاده نمی‌شود.",
account:"حساب آزمایشی",balance:"موجودی",equity:"ارزش کل حساب",
open:"معاملات باز",profit:"سود و زیان کل",robot:"ربات معامله‌گر خودکار",
robotDesc:"الگوریتم هر ۳۰ ثانیه بازار طلا را بررسی می‌کند و به دنبال تقاطع میانگین‌های متحرک می‌گردد.",
signal:"سیگنال بازار",daily:"سود و زیان امروز",size:"حجم معامله",limit:"حد ضرر روزانه",
start:"شروع معامله خودکار",stop:"توقف ربات",
warning:"این سیستم آزمایشی است و ممکن است موجودی آزمایشی را کاهش دهد.",
manual:"معامله آزمایشی دستی",buy:"خرید / لانگ",sell:"فروش / شورت",
positions:"معاملات باز",history:"تاریخچه معاملات",none:"معامله بازی وجود ندارد.",
close:"بستن معامله",entry:"قیمت ورود",sl:"حد ضرر",tp:"حد سود",
side:"جهت",result:"سود و زیان",updated:"به‌روزرسانی: ",
on:"روشن",off:"خاموش",error:"درخواست ناموفق بود",
started:"معاملات خودکار آزمایشی شروع شد.",
stopped:"ربات متوقف شد.",confirm:"مطمئن هستید؟"
}
};

function t(key){return words[lang][key] || key;}

function setLanguage(){
 document.documentElement.lang = lang;
 document.documentElement.dir = lang === "fa" ? "rtl" : "ltr";
 document.querySelectorAll("[data-i]").forEach(el=>{
  el.textContent = t(el.dataset.i);
 });
}

function toggleLanguage(){
 lang = lang === "fa" ? "en" : "fa";
 localStorage.setItem("mifado_lang",lang);
 setLanguage();
 render();
}

function money(n){
 return "$" + Number(n || 0).toFixed(2);
}

async function api(url, options = {}){
 const r = await fetch(url,{
  ...options,
  headers:{"Content-Type":"application/json",...(options.headers || {})}
 });
 const d = await r.json();
 if(!r.ok) throw new Error(d.error || t("error"));
 return d;
}

async function setAuto(enabled){
 try{
  await api("/api/auto",{
   method:"POST",
   body:JSON.stringify({enabled})
  });
  alert(enabled ? t("started") : t("stopped"));
  await refresh();
 }catch(e){alert(e.message);}
}

async function trade(side){
 try{
  await api("/api/trade",{
   method:"POST",
   body:JSON.stringify({side})
  });
  await refresh();
 }catch(e){alert(e.message);}
}

async function closeTrade(id){
 try{
  await api("/api/close/" + encodeURIComponent(id),{method:"POST"});
  await refresh();
 }catch(e){alert(e.message);}
}

function renderPosition(p){
 return '<div class="stat" style="margin:9px 0">' +
 '<b class="' + (p.side === "LONG" ? "green" : "red") + '">' + p.side + '</b>' +
 '<p>' + t("entry") + ': ' + money(p.entry) + '</p>' +
 '<p>' + t("sl") + ': ' + money(p.sl) + '</p>' +
 '<p>' + t("tp") + ': ' + money(p.tp) + '</p>' +
 '<p>' + t("result") + ': ' + money(p.amount) + '</p>' +
 '<button class="dark" onclick="closeTrade(' + Number(p.id) + ')">' + t("close") + '</button>' +
 '</div>';
}

function render(data){
 document.getElementById("balance").textContent = money(data.balance);
 document.getElementById("equity").textContent = money(data.equity);
 document.getElementById("count").textContent = data.positions.length;
 document.getElementById("profit").textContent = money(data.dailyProfit + data.floating);
 document.getElementById("daily").textContent = money(data.dailyProfit);
 document.getElementById("signal").textContent = data.signal;
 document.getElementById("autoStatus").textContent = data.auto ? t("on") : t("off");
 document.getElementById("autoStatus").className = "badge " + (data.auto ? "green" : "red");

 document.getElementById("positions").innerHTML =
  data.positions.length ? data.positions.map(renderPosition).join("") : t("none");

 document.getElementById("history").innerHTML =
  data.history.length
   ? "<table><tr><th>" + t("side") + "</th><th>" + t("entry") +
     "</th><th>" + t("result") + "</th></tr>" +
     data.history.slice(0,20).map(p =>
      "<tr><td>" + p.side + "</td><td>" + money(p.entry) +
      "</td><td class='" + (p.result >= 0 ? "green" : "red") +
      "'>" + money(p.result) + "</td></tr>"
     ).join("") + "</table>"
   : t("none");

 if(data.price){
  document.getElementById("price").textContent = money(data.price);
  document.getElementById("updated").textContent =
   t("updated") + new Date().toLocaleTimeString();
 }
}

async function refresh(){
 try{
  const data = await api("/api/account");
  render(data);
 }catch(e){
  document.getElementById("updated").textContent = e.message;
 }
}

setLanguage();
refresh();
setInterval(refresh,10000);
</script>
</body>
</html>`);
});

if (process.env.TELEGRAM_BOT_TOKEN) {
  const bot = new TelegramBot(process.env.TELEGRAM_BOT_TOKEN, {
    polling: true
  });

  bot.onText(/\/start/, msg => {
    bot.sendMessage(
      msg.chat.id,
      "Welcome to MIFADO GOLD AI!\nDemo auto trading terminal is available.\nUse /price to check gold."
    );
  });

  bot.onText(/\/price/, async msg => {
    if (!goldPrice) {
      return bot.sendMessage(msg.chat.id, "Gold price unavailable.");
    }

    bot.sendMessage(
      msg.chat.id,
      "Gold XAU/USD: $" + money(goldPrice)
    );
  });

  bot.onText(/\/status/, msg => {
    bot.sendMessage(
      msg.chat.id,
      "MIFADO GOLD AI DEMO\nAuto: " +
      (account.auto ? "ON" : "OFF") +
      "\nOpen trades: " + account.positions.length +
      "\nDaily P/L: $" + money(account.dailyProfit)
    );
  });
}

app.listen(PORT, () => {
  console.log("MIFADO GOLD AI DEMO running on port " + PORT);
});
