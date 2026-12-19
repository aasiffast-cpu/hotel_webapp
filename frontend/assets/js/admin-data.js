function htmlSafe(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function bindHotelDelete(button) {
  button.addEventListener("click", async () => {
    const hotelName = button.dataset.hotelName;
    if (!window.confirm(`Permanently delete "${hotelName}"? Its menu and tables will be removed; historical orders, reservations, and payments will be retained.`)) return;
    button.disabled = true;
    try {
      const response = await fetch(`/api/admin/hotels/${encodeURIComponent(button.dataset.deleteHotel)}`, {
        method: "DELETE",
        credentials: "include"
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Hotel deletion failed.");
      if (document.body.dataset.adminList === "hotel-details") {
        return location.assign("/pages/admin-hotels.html");
      }
      await loadAdminData();
    } catch (error) {
      document.querySelector("#adminMessage").textContent = error.message || "Hotel deletion failed.";
      button.disabled = false;
    }
  });
}

async function loadAdminData() {
  const type = document.body.dataset.adminList;
  const host = document.querySelector("#adminData");
  const message = document.querySelector("#adminMessage");
  if (type === "hotel-details") {
    const hotelId = new URLSearchParams(location.search).get("id");
    const response = await fetch(`/api/admin/hotels/${encodeURIComponent(hotelId || "")}`, { credentials: "include" });
    const result = await response.json();
    if (!response.ok) {
      message.textContent = result.message;
      return;
    }
    const data = result.data;
    host.innerHTML = `<section class="panel p-4"><div class="d-flex justify-content-between align-items-start"><h2>${htmlSafe(data.hotel.hotelName)}</h2><button class="btn btn-outline-danger" data-delete-hotel="${htmlSafe(data.hotel._id)}" data-hotel-name="${htmlSafe(data.hotel.hotelName)}">Delete hotel</button></div><p>${htmlSafe(data.hotel.address)}, ${htmlSafe(data.hotel.city)}</p><p>${htmlSafe(data.hotel.description)}</p><hr><h3 class="h5">Owner</h3><p>${htmlSafe(data.owner?.name)} · ${htmlSafe(data.owner?.email)} · ${htmlSafe(data.owner?.phone)}</p><h3 class="h5 mt-4">Menu (${data.menu.length})</h3><ul>${data.menu.map(item => `<li>${htmlSafe(item.foodName)} — Rs. ${Number(item.price).toLocaleString()}, ${Number(item.preparationTime)} min</li>`).join("")}</ul><h3 class="h5 mt-4">Tables (${data.tables.length})</h3><ul>${data.tables.map(table => `<li>${htmlSafe(table.tableNumber)} · ${table.capacity} seats · ${htmlSafe(table.status)}</li>`).join("")}</ul><h3 class="h5 mt-4">Orders (${data.orders.length})</h3><p>Total payment records: ${data.payments.length}</p></section>`;
    bindHotelDelete(host.querySelector("[data-delete-hotel]"));
    return;
  }
  const endpoints = { hotels: "/api/admin/hotels", users: "/api/admin/users", orders: "/api/admin/orders", payments: "/api/admin/payments" };
  const response = await fetch(endpoints[type], { credentials: "include" });
  const result = await response.json();
  if (response.status === 401 || response.status === 403) return location.assign("/pages/login.html");
  if (!response.ok) {
    message.textContent = result.message;
    return;
  }
  if (type === "hotels") {
    host.innerHTML = result.data.map(hotel => `<article class="panel p-3 mb-3"><div class="d-flex justify-content-between align-items-start"><strong>${htmlSafe(hotel.hotelName)}</strong><button class="btn btn-sm btn-outline-danger" data-delete-hotel="${htmlSafe(hotel._id)}" data-hotel-name="${htmlSafe(hotel.hotelName)}">Delete hotel</button></div><p class="text-secondary mb-2">${htmlSafe(hotel.city)} · ${htmlSafe(hotel.approvalStatus)}</p><a href="/pages/admin-hotel-details.html?id=${encodeURIComponent(hotel._id)}">View hotel details</a></article>`).join("") || "<p>No hotels are registered.</p>";
    host.querySelectorAll("[data-delete-hotel]").forEach(bindHotelDelete);
  } else if (type === "users") {
    host.innerHTML = result.data.map(user => `<article class="panel p-3 mb-2"><strong>${htmlSafe(user.name)}</strong><p class="text-secondary mb-0">${htmlSafe(user.email)} · ${htmlSafe(user.role)} · ${htmlSafe(user.accountStatus)}</p></article>`).join("") || "<p>No users found.</p>";
  } else if (type === "orders") {
    host.innerHTML = result.data.map(order => `<article class="panel p-3 mb-2"><div class="d-flex justify-content-between"><strong>${htmlSafe(order.hotel)}</strong><span>${htmlSafe(order.status)}</span></div><p class="text-secondary mb-0">${htmlSafe(order.consumer)} · Rs. ${Number(order.totalAmount).toLocaleString()} · ${htmlSafe(order.paymentStatus)}</p></article>`).join("") || "<p>No orders found.</p>";
  } else {
    host.innerHTML = result.data.map(payment => `<article class="panel p-3 mb-2"><div class="d-flex justify-content-between"><strong>Rs. ${Number(payment.amount).toLocaleString()}</strong><span>${htmlSafe(payment.status)}</span></div><p class="text-secondary mb-0">${htmlSafe(payment.provider)} · ${htmlSafe(payment.transactionReference)} · ${htmlSafe(payment.hotel)}</p></article>`).join("") || "<p>No payments found.</p>";
  }
}

loadAdminData().catch(error => {
  document.querySelector("#adminMessage").textContent = error.message || "Unable to load platform records.";
});
