const ownerOrderLocations = new Map();
let ownerOrderSocket = null;

function safe(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

async function request(url, options = {}) {
  const response = await fetch(url, {
    credentials: "include",
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || "Request failed.");
  return result;
}

function showMessage(element, message, isError = false) {
  element.textContent = message;
  element.className = isError ? "alert alert-danger" : "alert alert-success";
}

async function loadOwnerMenu() {
  const list = document.querySelector("#menuList");
  if (!list) return;
  try {
    const result = await request("/api/owner/menu");
    list.innerHTML = result.data.map(item => `<tr><td>${safe(item.foodName)}</td><td>${safe(item.category)}</td><td>Rs. ${Number(item.price).toLocaleString()}</td><td>${item.preparationTime} min</td><td><span class="badge text-bg-${item.isAvailable ? "success" : "secondary"}">${item.isAvailable ? "Available" : "Unavailable"}</span></td><td><button class="btn btn-sm btn-outline-primary me-1" data-toggle="${safe(item._id)}">${item.isAvailable ? "Disable" : "Enable"}</button><button class="btn btn-sm btn-outline-danger" data-delete="${safe(item._id)}">Delete</button></td></tr>`).join("") || "<tr><td colspan='6' class='text-center text-secondary py-4'>No menu items. Add your first dish.</td></tr>";
    list.querySelectorAll("[data-toggle]").forEach(button => button.addEventListener("click", async () => {
      try {
        const item = result.data.find(entry => entry._id === button.dataset.toggle);
        await request(`/api/owner/menu/${encodeURIComponent(item._id)}`, { method: "PUT", body: JSON.stringify({ isAvailable: !item.isAvailable }) });
        await loadOwnerMenu();
      } catch (error) {
        showMessage(document.querySelector("#managementMessage"), error.message, true);
      }
    }));
    list.querySelectorAll("[data-delete]").forEach(button => button.addEventListener("click", async () => {
      if (!window.confirm("Remove this menu item?")) return;
      try {
        await request(`/api/owner/menu/${encodeURIComponent(button.dataset.delete)}`, { method: "DELETE" });
        await loadOwnerMenu();
      } catch (error) {
        showMessage(document.querySelector("#managementMessage"), error.message, true);
      }
    }));
  } catch (error) {
    if (error.message.includes("Authentication")) return location.assign("/pages/login.html");
    showMessage(document.querySelector("#managementMessage"), error.message, true);
  }
}

document.querySelector("#menuForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.querySelector("#managementMessage");
  const data = Object.fromEntries(new FormData(form).entries());
  data.price = Number(data.price);
  data.preparationTime = Number(data.preparationTime);
  try {
    const result = await request("/api/owner/menu", { method: "POST", body: JSON.stringify(data) });
    showMessage(message, result.message);
    form.reset();
    await loadOwnerMenu();
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

async function loadOwnerTables() {
  const list = document.querySelector("#tableList");
  if (!list) return;
  try {
    const result = await request("/api/owner/tables");
    list.innerHTML = result.data.map(table => `<tr><td>${safe(table.tableNumber)}</td><td>${table.capacity}</td><td>${safe(table.tableType)}</td><td><select class="form-select form-select-sm" data-table-status="${safe(table._id)}">${["AVAILABLE", "RESERVED", "OCCUPIED", "CLEANING", "MAINTENANCE"].map(status => `<option ${status === table.status ? "selected" : ""}>${status}</option>`).join("")}</select></td><td>${table.currentOrderId ? "Assigned to active order" : "—"}</td></tr>`).join("") || "<tr><td colspan='5' class='text-center text-secondary py-4'>No tables configured yet.</td></tr>";
    list.querySelectorAll("[data-table-status]").forEach(select => select.addEventListener("change", async () => {
      try {
        await request(`/api/owner/tables/${encodeURIComponent(select.dataset.tableStatus)}`, { method: "PATCH", body: JSON.stringify({ status: select.value }) });
        showMessage(document.querySelector("#managementMessage"), "Table status updated.");
      } catch (error) {
        showMessage(document.querySelector("#managementMessage"), error.message, true);
        await loadOwnerTables();
      }
    }));
  } catch (error) {
    showMessage(document.querySelector("#managementMessage"), error.message, true);
  }
}

document.querySelector("#tableForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form).entries());
  try {
    const result = await request("/api/owner/tables", { method: "POST", body: JSON.stringify(data) });
    showMessage(document.querySelector("#managementMessage"), result.message);
    form.reset();
    await loadOwnerTables();
  } catch (error) {
    showMessage(document.querySelector("#managementMessage"), error.message, true);
  }
});

async function loadOwnerOrders() {
  const list = document.querySelector("#ownerOrderList");
  if (!list) return;
  try {
    const result = await request("/api/owner/orders");
    const actions = { CONFIRMED: ["ACCEPTED", "CANCELLED"], ACCEPTED: ["PREPARING", "CANCELLED"], PREPARING: ["READY"], READY: ["SERVED", "COMPLETED"], SERVED: ["COMPLETED"] };
    list.innerHTML = result.data.map(order => {
      const location = ownerOrderLocations.get(order._id);
      const locationContent = location
        ? `<a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps?q=${location.latitude},${location.longitude}">Open live location on map</a><span class="small text-secondary ms-2">±${Math.round(location.accuracy)} m · updated ${new Date(location.updatedAt).toLocaleTimeString()}</span>`
        : order.locationSharingEnabled && !["COMPLETED", "CANCELLED"].includes(order.status)
          ? "<span class='small text-secondary'>Waiting for the consumer to allow location access...</span>"
          : "";
      const groupSummary = order.groupOrder
        ? `<p class="small text-primary mb-2">Equal split · ${order.groupOrder.membersJoined}/${order.groupOrder.requiredMembers} joined · ${order.groupOrder.membersPaid}/${order.groupOrder.requiredMembers} paid</p>`
        : "";
      return `<article class="panel p-3 mb-3"><div class="d-flex justify-content-between align-items-start"><div><strong>Order ${safe(order._id.slice(-8))}</strong><p class="text-secondary small mb-1">${safe(order.consumer)} · ${safe(order.orderType)}</p></div><span class="badge text-bg-primary">${safe(order.status.replaceAll("_", " "))}</span></div><p class="small">${order.items.map(item => `${safe(item.name)} × ${item.quantity}`).join(", ")}</p>${groupSummary}${locationContent ? `<div class="small mb-2"><i class="bi bi-geo-alt text-danger me-1"></i>${locationContent}</div>` : ""}<div class="d-flex justify-content-between align-items-center"><strong>Rs. ${Number(order.totalAmount).toLocaleString()}</strong><div>${(actions[order.status] || []).map(status => `<button class="btn btn-sm btn-${status === "CANCELLED" ? "outline-danger" : "outline-primary"} ms-1" data-order="${safe(order._id)}" data-status="${status}">${status.replaceAll("_", " ")}</button>`).join("")}</div></div></article>`;
    }).join("") || "<p class='text-secondary'>New paid orders will appear here.</p>";
    list.querySelectorAll("[data-order]").forEach(button => button.addEventListener("click", async () => {
      try {
        await request(`/api/owner/orders/${encodeURIComponent(button.dataset.order)}/status`, { method: "PATCH", body: JSON.stringify({ status: button.dataset.status }) });
        await loadOwnerOrders();
      } catch (error) {
        showMessage(document.querySelector("#managementMessage"), error.message, true);
      }
    }));
  } catch (error) {
    showMessage(document.querySelector("#managementMessage"), error.message, true);
  }
}

async function loadAdminApplications() {
  const list = document.querySelector("#applicationList");
  if (!list) return;
  try {
    const result = await request("/api/admin/hotels");
    list.innerHTML = result.data.map(hotel => {
      const documents = (hotel.documents || []).map(document => `<a class="btn btn-sm btn-outline-secondary me-1 mb-1" target="_blank" rel="noopener" href="${safe(document.fileUrl)}">${safe(document.documentType)} · ${safe(document.fileName)}</a>`).join("");
      return `<article class="panel p-3 mb-3"><div class="d-flex justify-content-between"><div><h3 class="h5 mb-1">${safe(hotel.hotelName)}</h3><div class="text-secondary small">${safe(hotel.city)} · ${safe(hotel.address)}</div></div><span class="badge text-bg-${hotel.approvalStatus === "APPROVED" ? "success" : hotel.approvalStatus === "PENDING" ? "warning" : "danger"}">${safe(hotel.approvalStatus)}</span></div><p class="mt-3 mb-2">${safe(hotel.description || "No description provided.")}</p><p class="small mb-2">${safe(hotel.owner?.name || "Owner details unavailable")} · ${safe(hotel.owner?.email || "")} · ${safe(hotel.owner?.phone || "")}</p><div class="mb-3">${documents || "<span class='small text-secondary'>No documents uploaded.</span>"}</div>${hotel.approvalStatus === "PENDING" ? `<button class="btn btn-sm btn-success me-2" data-approve="${safe(hotel._id)}">Approve</button><button class="btn btn-sm btn-outline-danger" data-reject="${safe(hotel._id)}">Reject</button>` : ""}</article>`;
    }).join("") || "<p class='text-secondary'>No hotel applications found.</p>";
    list.querySelectorAll("[data-approve]").forEach(button => button.addEventListener("click", async () => {
      try {
        await request(`/api/admin/hotels/${encodeURIComponent(button.dataset.approve)}/approve`, { method: "POST", body: "{}" });
        await loadAdminApplications();
      } catch (error) {
        showMessage(document.querySelector("#managementMessage"), error.message, true);
      }
    }));
    list.querySelectorAll("[data-reject]").forEach(button => button.addEventListener("click", async () => {
      const reason = window.prompt("Reason for rejection:");
      if (!reason) return;
      try {
        await request(`/api/admin/hotels/${encodeURIComponent(button.dataset.reject)}/reject`, { method: "POST", body: JSON.stringify({ reason }) });
        await loadAdminApplications();
      } catch (error) {
        showMessage(document.querySelector("#managementMessage"), error.message, true);
      }
    }));
  } catch (error) {
    showMessage(document.querySelector("#managementMessage"), error.message, true);
  }
}

async function loadOwnerReservations() {
  const list = document.querySelector("#ownerReservationList");
  if (!list) return;
  try {
    const result = await request("/api/owner/reservations");
    list.innerHTML = result.data.map(reservation => {
      const experience = reservation.experiencePackage;
      const experiencePanel = experience
        ? `<div class="border rounded-3 p-3 mb-3"><strong>${safe(experience.name)} · Rs. ${Number(experience.price).toLocaleString()}</strong><div class="small text-secondary mt-1">${safe(reservation.experienceNote || "No special note")} · ${safe(experience.status)}</div>${experience.status === "REQUESTED" ? `<button class="btn btn-sm btn-success mt-2 me-2" data-experience="${safe(reservation._id)}" data-experience-status="CONFIRMED">Confirm package</button><button class="btn btn-sm btn-outline-danger mt-2" data-experience="${safe(reservation._id)}" data-experience-status="DECLINED">Decline package</button>` : ""}</div>`
        : "";
      return `<article class="panel p-3 mb-3"><div class="d-flex justify-content-between"><strong>${safe(reservation.consumer)} · ${safe(reservation.tableNumber)}</strong><span class="badge text-bg-primary">${safe(reservation.status)}</span></div><p class="text-secondary mb-2">${new Date(reservation.reservationAt).toLocaleString()} · ${reservation.partySize} guests</p>${experiencePanel}${reservation.status === "CONFIRMED" ? `<button class="btn btn-sm btn-outline-danger" data-reservation="${safe(reservation._id)}">Cancel reservation</button>` : ""}</article>`;
    }).join("") || "<p class='text-secondary'>No reservations are scheduled.</p>";
    list.querySelectorAll("[data-experience]").forEach(button => button.addEventListener("click", async () => {
      try {
        await request(`/api/owner/reservations/${encodeURIComponent(button.dataset.experience)}/experience`, {
          method: "PATCH",
          body: JSON.stringify({ status: button.dataset.experienceStatus })
        });
        await loadOwnerReservations();
      } catch (error) {
        showMessage(document.querySelector("#managementMessage"), error.message, true);
      }
    }));
    list.querySelectorAll("[data-reservation]").forEach(button => button.addEventListener("click", async () => {
      try {
        await request(`/api/owner/reservations/${encodeURIComponent(button.dataset.reservation)}`, { method: "PATCH", body: JSON.stringify({ status: "CANCELLED" }) });
        await loadOwnerReservations();
      } catch (error) {
        showMessage(document.querySelector("#managementMessage"), error.message, true);
      }
    }));
  } catch (error) {
    showMessage(document.querySelector("#managementMessage"), error.message, true);
  }
}

loadOwnerMenu();
loadOwnerTables();
loadOwnerOrders();
loadAdminApplications();
loadOwnerReservations();

if (document.querySelector("#ownerOrderList") && window.io) {
  fetch("/api/hotels/owner/dashboard", { credentials: "include" })
    .then(response => response.json())
    .then(result => {
      if (!result.success) throw new Error(result.message);
      ownerOrderSocket = window.io();
      ownerOrderSocket.on("connect", () => ownerOrderSocket.emit("join:hotel", result.data.hotel._id));
      ownerOrderSocket.on("order:new", loadOwnerOrders);
      ownerOrderSocket.on("location:current", locations => {
        locations.forEach(location => ownerOrderLocations.set(location.orderId, location));
        loadOwnerOrders();
      });
      ownerOrderSocket.on("location:update", location => {
        ownerOrderLocations.set(location.orderId, location);
        loadOwnerOrders();
      });
      ownerOrderSocket.on("location:ended", ({ orderId }) => {
        ownerOrderLocations.delete(orderId);
        loadOwnerOrders();
      });
      ownerOrderSocket.on("connect_error", () => {
        showMessage(document.querySelector("#managementMessage"), "Live order updates are unavailable. Reload this page to reconnect.", true);
      });
    })
    .catch(error => showMessage(document.querySelector("#managementMessage"), error.message, true));
}
