const express = require("express");
const TelegramBot = require("node-telegram-bot-api");

const app = express();
const PORT = process.env.PORT || 3000;

app.get("/health", (req, res) => {
  res.json({ status: "OK", app: "MIFADO GOLD AI DEMO" });
});

app.get("/api/gold", async (req, res) => {
  try {
    const response = await fetch("https://api.gold-api.com/price/XAU");
    if (!response.ok) throw new Error("Price service unavailable");

    const data = await response.json();
    res.json(data);
  } catch (error) {
    res.status(503).json({ error: "Gold price unavailable" });
  }
});

app.get("/", (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>MIFADO GOLD AI</title>
      <style>
        body {
          background: #080d12;
          color: white;
          font-family: Arial;
          text-align: center;
          padding: 25px;
        }
        h1 { color: #f4c84a; }
        .card {
          background: #14202a;
          padding: 25px;
          margin: 20px auto;
          border-radius: 15px;
          max-width: 450px;
        }
        #price {
          color: #f4c84a;
          font-size: 35px;
          font-weight: bold;
        }
        button {
          background: #b58b25;
          color: black;
          border: 0;
          padding: 14px 25px;
          border-radius: 9px;
          font-weight: bold;
        }
      </style>
    </head>
    <body>
      <h1>MIFADO GOLD AI</h1>
      <div class="card">
        <h3>GOLD PRICE XAU/USD</h3>
        <div id="price">Loading...</div>
        <p id="updated">Connecting...</p>
        <button onclick="loadPrice()">Refresh Price</button>
      </div>

      <div class="card">
        <h3>DEMO TRADING</h3>
        <p>Demo mode is active.</p>
        <p>No real money is used.</p>
        <p>No real trades are placed.</p>
      </div>

      <script>
        async function loadPrice() {
          try {
            const response = await fetch("/api/gold");
            if (!response.ok) throw new Error("Price unavailable");
            const data = await response.json();

            document.getElementById("price").innerText =
              "$" + Number(data.price).toLocaleString("en-US");

            document.getElementById("updated").innerText =
              "Updated: " + data.updatedAt;
          } catch (error) {
            document.getElementById("price").innerText =
              "Unavailable";
            document.getElementById("updated").innerText =
              "Please try again.";
          }
        }

        loadPrice();
        setInterval(loadPrice, 30000);
      </script>
    </body>
    </html>
  `);
});

if (process.env.TELEGRAM_BOT_TOKEN) {
  const bot = new TelegramBot(
    process.env.TELEGRAM_BOT_TOKEN,
    { polling: true }
  );

  bot.onText(/\/start/, (msg) => {
    bot.sendMessage(
      msg.chat.id,
      "Welcome to MIFADO GOLD AI!\\nDemo mode is active.\\nSend /price to see gold price."
    );
  });

  bot.onText(/\/price/, async (msg) => {
    try {
      const response = await fetch(
        "https://api.gold-api.com/price/XAU"
      );
      const data = await response.json();

      bot.sendMessage(
        msg.chat.id,
        "Gold XAU/USD: $" + Number(data.price).toFixed(2)
      );
    } catch (error) {
      bot.sendMessage(msg.chat.id, "Gold price is unavailable.");
    }
  });
}

app.listen(PORT, () => {
  console.log("MIFADO GOLD AI is running on port " + PORT);
});
