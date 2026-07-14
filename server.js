import express from "express";
import { WebSocketServer } from "ws";

const N8N_URL = process.env.N8N_WEBHOOK_URL;
const PORT = process.env.PORT || 8080;

const app = express();

// Twilio hits this when a call comes in; we answer with ConversationRelay
app.post("/twiml", (req, res) => {
  const host = req.headers.host;
  res.type("text/xml").send(`<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <ConversationRelay url="wss://${host}/ws"
      welcomeGreeting="Hello, you have reached Test Care Agency. This call is handled by an A I assistant. How can I help you today?" />
  </Connect>
</Response>`);
});

app.get("/", (req, res) => res.send("Voice relay running"));

const server = app.listen(PORT, () =>
  console.log(`Relay listening on ${PORT}`)
);

// Twilio streams the live call here
const wss = new WebSocketServer({ server, path: "/ws" });

wss.on("connection", (ws) => {
  let callId = null;

  ws.on("message", async (raw) => {
    try {
      const msg = JSON.parse(raw.toString());

      if (msg.type === "setup") {
        callId = msg.callSid || `call-${Date.now()}`;
        console.log("Call started:", callId);
      }

      if (msg.type === "prompt") {
        console.log("Caller said:", msg.voicePrompt);
        const res = await fetch(N8N_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ call_id: callId, message: msg.voicePrompt })
        });
        const data = await res.json();
        const reply = data.output || data.reply || "Sorry, could you say that again?";
        console.log("Agent replies:", reply);
        ws.send(JSON.stringify({ type: "text", token: reply, last: true }));
      }
    } catch (err) {
      console.error("Relay error:", err.message);
      ws.send(JSON.stringify({
        type: "text",
        token: "Sorry, I am having a technical issue. A colleague will call you back.",
        last: true
      }));
    }
  });

  ws.on("close", () => console.log("Call ended:", callId));
});
