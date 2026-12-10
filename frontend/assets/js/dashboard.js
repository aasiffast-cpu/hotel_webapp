async function loadDashboard() {
  try {
    const profileResponse = await fetch("/api/auth/profile", { credentials: "include" });
    if (!profileResponse.ok) throw new Error("Sign in required");
    const profileResult = await profileResponse.json();
    const user = profileResult.data.user;
    document.querySelectorAll("[data-user-name]").forEach(element => element.textContent = user.name);
    document.querySelectorAll("[data-user-role]").forEach(element => element.textContent = user.role.replace("_", " ").toLowerCase().replace(/\b\w/g, letter => letter.toUpperCase()));
    document.querySelectorAll("[data-user-avatar]").forEach(element => {
      element.textContent = user.name.split(" ").map(part => part[0]).join("").slice(0, 2).toUpperCase();
    });

    if (document.body.dataset.dashboard === "owner") {
      const ownerStatusResponse = await fetch("/api/owner/status", { credentials: "include" });
      if (ownerStatusResponse.ok) {
        const ownerStatus = await ownerStatusResponse.json();
        const statusBox = document.querySelector("#ownerApprovalNotice");
        if (statusBox) {
          const approvalStatus = ownerStatus.data.hotel.approvalStatus;
          if (approvalStatus !== "APPROVED") {
            statusBox.hidden = false;
            statusBox.textContent = approvalStatus === "PENDING"
              ? "Your application is under review. Menu, table, and order operations will unlock after admin approval."
              : `Application status: ${approvalStatus}. ${ownerStatus.data.hotel.rejectionReason || ""}`;
          }
        }
      }
      const response = await fetch("/api/hotels/owner/dashboard", { credentials: "include" });
      if (response.ok) {
        const result = await response.json();
        const stats = result.data.stats;
        Object.entries(stats).forEach(([key, value]) => {
          document.querySelectorAll(`[data-stat="${key}"]`).forEach(element => element.textContent = key === "revenue" ? `Rs. ${value.toLocaleString()}` : value);
        });
      }
    }
    if (document.body.dataset.dashboard === "admin") {
      const response = await fetch("/api/admin/dashboard", { credentials: "include" });
      if (response.ok) {
        const result = await response.json();
        const stats = result.data.stats;
        Object.entries(stats).forEach(([key, value]) => {
          document.querySelectorAll(`[data-stat="${key}"]`).forEach(element => element.textContent = key === "revenue" ? `Rs. ${value.toLocaleString()}` : value);
        });
      }
    }
    if (document.body.dataset.dashboard === "consumer") {
      const [ordersResponse, hotelsResponse] = await Promise.all([
        fetch("/api/orders/mine", { credentials: "include" }),
        fetch("/api/hotels")
      ]);
      if (ordersResponse.ok) {
        const orderResult = await ordersResponse.json();
        const orders = orderResult.data;
        const activeOrders = orders.filter(order => !["COMPLETED", "CANCELLED"].includes(order.status)).length;
        const values = { active: activeOrders, history: orders.filter(order => ["COMPLETED", "CANCELLED"].includes(order.status)).length };
        Object.entries(values).forEach(([key, value]) => {
          document.querySelectorAll(`[data-stat="${key}"]`).forEach(element => element.textContent = value);
        });
      }
      if (hotelsResponse.ok) {
        const hotelsResult = await hotelsResponse.json();
        const recommendations = document.querySelector("#consumerRecommendations");
        if (recommendations) {
          recommendations.innerHTML = hotelsResult.data.slice(0, 3).map(hotel =>
            `<a class="d-flex align-items-center gap-3 text-decoration-none border-bottom py-3" href="/pages/hotel-details.html?id=${encodeURIComponent(hotel._id)}"><img src="${escapeHtml(hotel.coverImage)}" alt="" width="62" height="58" style="object-fit:cover;border-radius:10px"><span><strong class="d-block text-primary">${escapeHtml(hotel.hotelName)}</strong><small class="text-secondary">${escapeHtml(hotel.city)} · Browse menu</small></span></a>`
          ).join("") || "<p class='text-secondary mb-0'>Restaurants will appear here as they join.</p>";
        }
      }
    }
  } catch (error) {
    window.location.href = "/pages/login.html";
  }
}

if (document.body.dataset.dashboard === "consumer") {
  const supportBotScript = document.createElement("script");
  supportBotScript.src = "/assets/js/support-bot.js";
  document.body.append(supportBotScript);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

document.querySelector("[data-logout]")?.addEventListener("click", async event => {
  event.preventDefault();
  await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
  window.location.href = "/pages/login.html";
});

loadDashboard();
