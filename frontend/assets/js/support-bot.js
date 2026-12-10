(() => {
  if (document.getElementById("dinein-support-widget")) return;

  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = "/assets/css/support-bot.css";
  document.head.append(stylesheet);

  const widget = document.createElement("section");
  widget.id = "dinein-support-widget";
  widget.className = "dr-support";
  widget.innerHTML = `
    <button class="dr-support-toggle" type="button" aria-expanded="false" aria-controls="dr-support-panel" aria-label="Open customer support chat">
      <i class="bi bi-chat-dots-fill" aria-hidden="true"></i><span>Help</span>
    </button>
    <div class="dr-support-panel" id="dr-support-panel" hidden>
      <header class="dr-support-header">
        <div class="dr-support-avatar" aria-hidden="true"><i class="bi bi-stars"></i></div>
        <div class="dr-support-heading"><strong>DineIn Royal Support</strong><span>AI assistant · English / Urdu</span></div>
        <button class="dr-support-close" type="button" aria-label="Close support chat"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
      </header>
      <div class="dr-support-messages" role="log" aria-live="polite" aria-relevant="additions text">
        <p class="dr-support-bubble dr-support-bot">Assalam-o-alaikum! Ask me about orders, payments, reservations, or restaurants. Aap Urdu, Roman Urdu ya English mein pooch sakte hain.</p>
      </div>
      <div class="dr-support-privacy">Messages are sent to Google Gemini for an AI reply. Please don’t share passwords or payment details.</div>
      <form class="dr-support-form">
        <label class="visually-hidden" for="dr-support-input">Your question</label>
        <textarea id="dr-support-input" rows="1" maxlength="1000" placeholder="Type your question…" required></textarea>
        <button type="submit" aria-label="Send message"><i class="bi bi-arrow-up" aria-hidden="true"></i></button>
      </form>
      <a class="dr-support-contact" href="/pages/contact.html">Need more help? Contact us</a>
    </div>`;
  document.body.append(widget);

  const toggle = widget.querySelector(".dr-support-toggle");
  const close = widget.querySelector(".dr-support-close");
  const panel = widget.querySelector(".dr-support-panel");
  const messagesElement = widget.querySelector(".dr-support-messages");
  const form = widget.querySelector(".dr-support-form");
  const input = widget.querySelector("#dr-support-input");
  const sendButton = form.querySelector("button");
  const conversation = [];

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close customer support chat" : "Open customer support chat");
    if (open) input.focus();
  }

  function appendMessage(role, text) {
    const message = document.createElement("p");
    message.className = `dr-support-bubble ${role === "user" ? "dr-support-user" : "dr-support-bot"}`;
    message.textContent = text;
    messagesElement.append(message);
    messagesElement.scrollTop = messagesElement.scrollHeight;
  }

  toggle.addEventListener("click", () => setOpen(panel.hidden));
  close.addEventListener("click", () => setOpen(false));

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || sendButton.disabled) return;

    conversation.push({ role: "user", text });
    appendMessage("user", text);
    input.value = "";
    input.disabled = true;
    sendButton.disabled = true;
    const pending = document.createElement("p");
    pending.className = "dr-support-bubble dr-support-bot dr-support-pending";
    pending.textContent = "One moment…";
    pending.setAttribute("role", "status");
    messagesElement.append(pending);
    messagesElement.scrollTop = messagesElement.scrollHeight;

    try {
      const recentMessages = conversation.slice(-8);
      if (recentMessages[0]?.role === "model") recentMessages.shift();
      const response = await fetch("/api/support/chat", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: recentMessages })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "The support assistant could not reply.");
      conversation.push({ role: "model", text: result.answer });
      pending.textContent = result.answer;
      pending.classList.remove("dr-support-pending");
    } catch (error) {
      if (conversation[conversation.length - 1]?.role === "user") conversation.pop();
      pending.remove();
      appendMessage("model", error.message || "Unable to reach the support assistant. Please try again.");
    } finally {
      input.disabled = false;
      sendButton.disabled = false;
      input.focus();
      messagesElement.scrollTop = messagesElement.scrollHeight;
    }
  });
})();
