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
    list.innerHTML = result.data.map(item => `<tr><td>${safe(item.foodName)}</td><td>${safe(item.category)}</td><td>Rs. ${Number(item.price).toLocaleString()}</td><td>${item.preparationTime} min</td><td><span class="badge text-bg-${item.isAvailable ? "success" : "secondary"}">${item.isAvailable ? "Available" : "Unavailable"}</span></td><td><div class="input-group input-group-sm"><input class="form-control" type="number" min="0" max="100000" placeholder="Unlimited" value="${item.stockQuantity == null ? "" : Number(item.stockQuantity)}" data-stock="${safe(item._id)}" aria-label="Stock quantity for ${safe(item.foodName)}"><button class="btn btn-outline-secondary" data-save-stock="${safe(item._id)}">Save</button></div></td><td><button class="btn btn-sm btn-outline-primary me-1" data-toggle="${safe(item._id)}">${item.isAvailable ? "Disable" : "Enable"}</button><button class="btn btn-sm btn-outline-danger" data-delete="${safe(item._id)}">Delete</button></td></tr>`).join("") || "<tr><td colspan='7' class='text-center text-secondary py-4'>No menu items. Add your first dish.</td></tr>";
    list.querySelectorAll("[data-save-stock]").forEach(button => button.addEventListener("click", async () => {
      try {
        const input = button.closest("tr").querySelector("[data-stock]");
        const value = input.value.trim();
        await request(`/api/owner/menu/${encodeURIComponent(button.dataset.saveStock)}`, {
          method: "PUT",
          body: JSON.stringify({ stockQuantity: value === "" ? null : Number(value) })
        });
        showMessage(document.querySelector("#managementMessage"), "Stock quantity updated.");
        await loadOwnerMenu();
      } catch (error) {
        showMessage(document.querySelector("#managementMessage"), error.message, true);
      }
    }));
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
  if (data.stockQuantity === "") data.stockQuantity = null;
  else data.stockQuantity = Number(data.stockQuantity);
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

const deliveryTrackingLinks = new Map();

async function loadOwnerOrders() {
  const list = document.querySelector("#ownerOrderList");
  if (!list) return;
  try {
    const result = await request("/api/owner/orders");
    const actions = { CONFIRMED: ["ACCEPTED", "CANCELLED"], ACCEPTED: ["PREPARING", "CANCELLED"], PREPARING: ["READY"], READY: ["SERVED", "COMPLETED"], OUT_FOR_DELIVERY: ["DELIVERED", "COMPLETED"], DELIVERED: ["COMPLETED"], SERVED: ["COMPLETED"] };
    list.innerHTML = result.data.map(order => {
      const orderActions = order.orderType === "DELIVERY" && order.status === "READY"
        ? ["OUT_FOR_DELIVERY"]
        : actions[order.status] || [];
      const location = order.liveLocation;
      const locationContent = location
        ? `<a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps?q=${location.latitude},${location.longitude}">Open live location on map</a><span class="small text-secondary ms-2">±${Math.round(location.accuracy)} m · updated ${new Date(location.updatedAt).toLocaleTimeString()}</span>`
        : order.locationSharingEnabled && !["COMPLETED", "CANCELLED"].includes(order.status)
          ? "<span class='small text-secondary'>Waiting for the consumer to allow location access...</span>"
          : "";
      const groupSummary = order.groupOrder
        ? `<p class="small text-primary mb-2">Equal split · ${order.groupOrder.membersJoined}/${order.groupOrder.requiredMembers} joined · ${order.groupOrder.membersPaid}/${order.groupOrder.requiredMembers} paid</p>`
        : "";
      const deliveryUrl = deliveryTrackingLinks.get(order._id);
      const deliveryPanel = order.orderType === "DELIVERY"
        ? `<div class="border rounded-3 p-3 mt-3"><div class="small mb-2"><strong>Delivery address:</strong> ${safe(order.deliveryAddress || "")}</div>${order.deliveryRider ? `<p class="small mb-2">Assigned rider: ${safe(order.deliveryRider.name)} · ${safe(order.deliveryRider.phone)}</p>` : ""}<form class="row g-2 align-items-end" data-rider-form="${safe(order._id)}"><div class="col-sm-4"><label class="form-label small">Rider name</label><input class="form-control form-control-sm" name="name" maxlength="100" value="${safe(order.deliveryRider?.name || "")}" required></div><div class="col-sm-4"><label class="form-label small">Rider phone</label><input class="form-control form-control-sm" name="phone" type="tel" maxlength="30" value="${safe(order.deliveryRider?.phone || "")}" required></div><div class="col-sm-4"><button class="btn btn-sm btn-outline-primary w-100">Assign / reassign rider</button></div></form>${deliveryUrl ? `<div class="input-group input-group-sm mt-2"><input class="form-control" readonly value="${safe(deliveryUrl)}" aria-label="Private rider tracking link"><button class="btn btn-outline-secondary" type="button" data-copy-link="${safe(order._id)}">Copy rider link</button></div>` : ""}</div>`
        : "";
      return `<article class="panel p-3 mb-3"><div class="d-flex justify-content-between align-items-start"><div><strong>Order ${safe(order._id.slice(-8))}</strong><p class="text-secondary small mb-1">${safe(order.consumer)} · ${safe(order.orderType)}</p></div><span class="badge text-bg-primary">${safe(order.status.replaceAll("_", " "))}</span></div><p class="small">${order.items.map(item => `${safe(item.name)} × ${item.quantity}`).join(", ")}</p>${groupSummary}${deliveryPanel}${locationContent ? `<div class="small mb-2 mt-2"><i class="bi bi-geo-alt text-danger me-1"></i>${locationContent}</div>` : ""}<div class="d-flex justify-content-between align-items-center mt-3"><strong>Rs. ${Number(order.totalAmount).toLocaleString()}</strong><div>${orderActions.map(status => `<button class="btn btn-sm btn-${status === "CANCELLED" ? "outline-danger" : "outline-primary"} ms-1" data-order="${safe(order._id)}" data-status="${status}">${status.replaceAll("_", " ")}</button>`).join("")}</div></div></article>`;
    }).join("") || "<p class='text-secondary'>New paid orders will appear here.</p>";
    list.querySelectorAll("[data-rider-form]").forEach(form => form.addEventListener("submit", async event => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(form).entries());
      try {
        const assigned = await request(`/api/owner/orders/${encodeURIComponent(form.dataset.riderForm)}/delivery`, {
          method: "POST",
          body: JSON.stringify(data)
        });
        deliveryTrackingLinks.set(form.dataset.riderForm, new URL(assigned.data.trackingPath, window.location.origin).href);
        showMessage(document.querySelector("#managementMessage"), assigned.message);
        await loadOwnerOrders();
      } catch (error) {
        showMessage(document.querySelector("#managementMessage"), error.message, true);
      }
    }));
    list.querySelectorAll("[data-copy-link]").forEach(button => button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(deliveryTrackingLinks.get(button.dataset.copyLink));
        showMessage(document.querySelector("#managementMessage"), "Private rider link copied. Share it only with the assigned rider.");
      } catch {
        showMessage(document.querySelector("#managementMessage"), "Could not copy the link. Select the link text and copy it manually.", true);
      }
    }));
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

if (document.querySelector("#ownerOrderList")) {
  const ownerOrderRefreshTimer = window.setInterval(loadOwnerOrders, 5000);
  window.addEventListener("pagehide", () => window.clearInterval(ownerOrderRefreshTimer));
}
