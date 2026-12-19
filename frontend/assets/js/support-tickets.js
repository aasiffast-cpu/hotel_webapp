function ticketEscape(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

const ticketMessage = document.querySelector("#ticketMessage");
const ticketList = document.querySelector("#ticketList");
let ticketRole;

function showTicketMessage(message, isError = false) {
  ticketMessage.textContent = message;
  ticketMessage.className = isError ? "alert alert-danger" : "alert alert-success";
}

async function ticketRequest(url, options = {}) {
  const response = await fetch(url, {
    credentials: "include",
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || "Request failed.");
  return result;
}

function renderTickets(tickets) {
  ticketList.innerHTML = tickets.map(ticket => {
    const messages = ticket.messages.map(message =>
      `<div class="border rounded-3 p-3 mb-2"><div class="d-flex justify-content-between gap-2"><strong>${ticketEscape(message.author)}</strong><small class="text-secondary">${new Date(message.createdAt).toLocaleString()}</small></div><p class="mb-0 mt-2" style="white-space:pre-wrap">${ticketEscape(message.text)}</p></div>`
    ).join("");
    const staffControls = ticketRole === "HOTEL_OWNER" || ticketRole === "SUPER_ADMIN"
      ? `<label class="form-label small mt-2" for="status-${ticketEscape(ticket._id)}">Ticket status</label><select class="form-select form-select-sm mb-2" id="status-${ticketEscape(ticket._id)}" data-ticket-status="${ticketEscape(ticket._id)}">${["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].map(status => `<option value="${status}" ${status === ticket.status ? "selected" : ""}>${status.replaceAll("_", " ")}</option>`).join("")}</select>`
      : "";
    const reply = ticket.status !== "CLOSED"
      ? `<form class="mt-3" data-ticket-reply="${ticketEscape(ticket._id)}"><label class="form-label small">Reply</label><textarea class="form-control mb-2" name="message" rows="2" minlength="2" maxlength="3000" required></textarea><button class="btn btn-sm btn-outline-primary">Send reply</button></form>`
      : "";
    return `<article class="panel p-4 mb-3"><div class="d-flex justify-content-between align-items-start gap-3"><div><span class="badge text-bg-secondary">${ticketEscape(ticket.category.replaceAll("_", " "))}</span><h3 class="h5 mt-2">${ticketEscape(ticket.subject)}</h3><div class="small text-secondary">${ticket.orderId ? `Order ${ticketEscape(ticket.orderId.slice(-8))} · ` : ""}${ticketRole !== "CONSUMER" ? `${ticketEscape(ticket.consumerName)} · ` : ""}Updated ${new Date(ticket.updatedAt).toLocaleString()}</div></div><span class="badge text-bg-${ticket.status === "RESOLVED" || ticket.status === "CLOSED" ? "success" : "primary"}">${ticketEscape(ticket.status.replaceAll("_", " "))}</span></div><div class="mt-3">${messages}</div>${staffControls}${reply}</article>`;
  }).join("") || "<p class='text-secondary'>No support tickets yet.</p>";

  ticketList.querySelectorAll("[data-ticket-reply]").forEach(form => form.addEventListener("submit", async event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    try {
      await ticketRequest(`/api/tickets/${encodeURIComponent(form.dataset.ticketReply)}/replies`, {
        method: "POST",
        body: JSON.stringify(data)
      });
      await loadTickets();
    } catch (error) {
      showTicketMessage(error.message, true);
    }
  }));
  ticketList.querySelectorAll("[data-ticket-status]").forEach(select => select.addEventListener("change", async () => {
    try {
      await ticketRequest(`/api/tickets/${encodeURIComponent(select.dataset.ticketStatus)}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: select.value })
      });
      await loadTickets();
    } catch (error) {
      showTicketMessage(error.message, true);
    }
  }));
}

async function loadTickets() {
  const endpoint = ticketRole === "CONSUMER" ? "/api/tickets/mine"
    : ticketRole === "HOTEL_OWNER" ? "/api/owner/tickets"
      : "/api/admin/tickets";
  const result = await ticketRequest(endpoint);
  renderTickets(result.data);
}

async function initializeTickets() {
  const profile = await ticketRequest("/api/auth/profile");
  ticketRole = profile.data.user.role;
  const createSection = document.querySelector("#ticketCreateSection");
  if (ticketRole === "CONSUMER") {
    createSection.hidden = false;
    const orderResult = await ticketRequest("/api/orders/mine");
    document.querySelector("#ticketOrder").innerHTML = orderResult.data.map(order =>
      `<option value="${ticketEscape(order._id)}">Order ${ticketEscape(order._id.slice(-8))} · ${ticketEscape(order.status)}</option>`
    ).join("");
  } else if (!["HOTEL_OWNER", "SUPER_ADMIN"].includes(ticketRole)) {
    throw new Error("Your account cannot access support tickets.");
  } else {
    document.querySelector("h2.h4").textContent = "Customer support inbox";
  }
  await loadTickets();
}

document.querySelector("#ticketCategory").addEventListener("change", event => {
  document.querySelector("#ticketOrderWrap").hidden = event.target.value !== "ORDER_DISPUTE";
});

document.querySelector("#ticketForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const category = document.querySelector("#ticketCategory").value;
  const orderId = document.querySelector("#ticketOrder").value;
  try {
    const result = await ticketRequest("/api/tickets", {
      method: "POST",
      body: JSON.stringify({
        category,
        subject: document.querySelector("#ticketSubject").value,
        message: document.querySelector("#ticketBody").value,
        orderId: category === "ORDER_DISPUTE" ? orderId : undefined
      })
    });
    showTicketMessage(result.message);
    form.reset();
    document.querySelector("#ticketOrderWrap").hidden = true;
    await loadTickets();
  } catch (error) {
    showTicketMessage(error.message, true);
  }
});

initializeTickets().catch(error => {
  if (error.message.includes("Authentication")) return location.assign("/pages/login.html");
  showTicketMessage(error.message, true);
});
