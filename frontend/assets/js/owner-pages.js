function ownerEscape(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

async function loadOwnerPageData() {
  const paymentHost = document.querySelector("#ownerPayments");
  const reportHost = document.querySelector("#ownerReportStats");
  const profileHost = document.querySelector("#hotelProfile");
  const [paymentResponse, dashboardResponse, profileResponse] = await Promise.all([
    paymentHost ? fetch("/api/owner/payments", { credentials: "include" }) : Promise.resolve(null),
    reportHost ? fetch("/api/hotels/owner/dashboard", { credentials: "include" }) : Promise.resolve(null),
    profileHost ? fetch("/api/owner/status", { credentials: "include" }) : Promise.resolve(null)
  ]);
  if (paymentResponse) {
    const result = await paymentResponse.json();
    if (!paymentResponse.ok) return paymentHost.textContent = result.message;
    paymentHost.innerHTML = result.data.map(payment => `<article class="panel p-3 mb-2"><div class="d-flex justify-content-between"><strong>Rs. ${Number(payment.amount).toLocaleString()}</strong><span>${ownerEscape(payment.status)}</span></div><p class="text-secondary mb-0">${ownerEscape(payment.provider)} · ${ownerEscape(payment.transactionReference)}</p></article>`).join("") || "<p class='text-secondary'>Payment records will appear after an order is paid.</p>";
  }
  if (dashboardResponse) {
    const result = await dashboardResponse.json();
    if (!dashboardResponse.ok) return reportHost.textContent = result.message;
    const labels = { todayOrders: "Orders today", pending: "Pending orders", preparing: "Preparing", ready: "Ready", completed: "Completed", revenue: "Revenue", availableTables: "Available tables", occupiedTables: "Occupied tables", reservations: "Reservations" };
    reportHost.innerHTML = Object.entries(result.data.stats).map(([key, value]) => `<article class="stat-card"><span class="stat-icon"><i class="bi bi-bar-chart"></i></span><div><strong>${key === "revenue" ? `Rs. ${Number(value).toLocaleString()}` : Number(value)}</strong><small>${labels[key] || ownerEscape(key)}</small></div></article>`).join("");
  }
  if (profileResponse) {
    const result = await profileResponse.json();
    if (!profileResponse.ok) return profileHost.textContent = result.message;
    const hotel = result.data.hotel;
    profileHost.innerHTML = `<section class="panel p-4"><div class="d-flex justify-content-between align-items-start"><div><h2 class="h4">${ownerEscape(hotel.hotelName)}</h2><p class="text-secondary">${ownerEscape(hotel.description || "")}</p></div><span class="badge text-bg-${hotel.approvalStatus === "APPROVED" ? "success" : "warning"}">${ownerEscape(hotel.approvalStatus)}</span></div><hr><p><strong>Address:</strong> ${ownerEscape(hotel.address)}, ${ownerEscape(hotel.city)}</p><p><strong>Hotel contact:</strong> ${ownerEscape(hotel.contactNumber)}</p>${hotel.rejectionReason ? `<div class="alert alert-danger">${ownerEscape(hotel.rejectionReason)}</div>` : ""}</section>`;
  }
}

loadOwnerPageData().catch(error => {
  const host = document.querySelector("#ownerPayments") || document.querySelector("#ownerReportStats") || document.querySelector("#hotelProfile");
  if (host) host.textContent = error.message || "Unable to load hotel information.";
});
