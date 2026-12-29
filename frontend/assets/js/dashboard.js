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

function setupMobileSidebar() {
  const sidebar = document.querySelector(".sidebar");
  const topbar = document.querySelector(".dashboard-topbar");
  if (!sidebar || !topbar || topbar.querySelector(".mobile-menu")) return;

  const menuBtn = document.createElement("button");
  menuBtn.type = "button";
  menuBtn.className = "mobile-menu";
  menuBtn.setAttribute("aria-label", "Open navigation menu");
  menuBtn.setAttribute("aria-expanded", "false");
  menuBtn.innerHTML = '<i class="bi bi-list"></i>';
  topbar.prepend(menuBtn);

  const brand = sidebar.querySelector(".royal-brand");
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "sidebar-close";
  closeBtn.setAttribute("aria-label", "Close navigation menu");
  closeBtn.innerHTML = '<i class="bi bi-x-lg"></i>';
  if (brand) brand.append(closeBtn);
  else sidebar.prepend(closeBtn);

  const backdrop = document.createElement("div");
  backdrop.className = "sidebar-backdrop";
  document.body.append(backdrop);

  function setOpen(open) {
    sidebar.classList.toggle("is-open", open);
    backdrop.classList.toggle("is-open", open);
    document.body.classList.toggle("sidebar-open", open);
    menuBtn.setAttribute("aria-expanded", String(open));
  }

  menuBtn.addEventListener("click", () => setOpen(!sidebar.classList.contains("is-open")));
  closeBtn.addEventListener("click", () => setOpen(false));
  backdrop.addEventListener("click", () => setOpen(false));
  sidebar.querySelectorAll(".sidebar-nav a").forEach(link => {
    link.addEventListener("click", () => setOpen(false));
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") setOpen(false);
  });
}

function formatRelativeTime(isoDate) {
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

function setupProfileAndNotifications() {
  // Make the topbar profile chip open the editable profile page
  const profileChip = document.querySelector(".dashboard-topbar .profile-chip");
  if (profileChip && profileChip.tagName !== "A") {
    profileChip.setAttribute("role", "link");
    profileChip.setAttribute("tabindex", "0");
    profileChip.setAttribute("title", "Open & edit profile");
    profileChip.setAttribute("aria-label", "Open and edit your profile");
    const openProfile = () => { window.location.href = "/pages/profile.html"; };
    profileChip.addEventListener("click", openProfile);
    profileChip.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openProfile();
      }
    });
  }

  // Wire the notification bell button to live /api/notifications dropdown
  const bellButton = document.querySelector(".dashboard-topbar .icon-button");
  if (!bellButton || bellButton.closest(".notif-anchor")) return;

  const anchor = document.createElement("div");
  anchor.className = "notif-anchor";
  bellButton.parentNode.insertBefore(anchor, bellButton);
  anchor.append(bellButton);
  bellButton.type = "button";
  bellButton.setAttribute("aria-label", "Notifications");
  bellButton.setAttribute("aria-expanded", "false");

  const badge = document.createElement("span");
  badge.className = "notif-badge";
  badge.hidden = true;
  bellButton.append(badge);

  const panel = document.createElement("div");
  panel.className = "notif-panel";
  panel.hidden = true;
  panel.innerHTML = `
    <div class="notif-panel-header">
      <strong>Notifications</strong>
      <button type="button" data-notif-refresh>Refresh</button>
    </div>
    <div class="notif-list" data-notif-list>
      <div class="notif-empty">Loading notifications...</div>
    </div>
  `;
  anchor.append(panel);

  const listEl = panel.querySelector("[data-notif-list]");
  const refreshBtn = panel.querySelector("[data-notif-refresh]");

  async function loadNotifications() {
    try {
      const response = await fetch("/api/notifications", { credentials: "include" });
      if (!response.ok) {
        listEl.innerHTML = '<div class="notif-empty">Sign in to view notifications.</div>';
        return;
      }
      const result = await response.json();
      const items = Array.isArray(result.data) ? result.data : [];
      if (items.length > 0) {
        badge.textContent = items.length > 9 ? "9+" : String(items.length);
        badge.hidden = false;
      } else {
        badge.hidden = true;
      }
      if (!items.length) {
        listEl.innerHTML = '<div class="notif-empty"><i class="bi bi-bell-slash d-block mb-1" style="font-size:20px"></i>You are all caught up! No notifications yet.</div>';
        return;
      }
      listEl.innerHTML = items.map(item => `
        <a class="notif-item" href="${escapeHtml(item.href || "#")}">
          <span class="notif-item-icon"><i class="bi ${escapeHtml(item.icon || "bi-bell")}"></i></span>
          <div class="notif-item-body">
            <strong>${escapeHtml(item.title)}</strong>
            <p>${escapeHtml(item.message)}</p>
            <small>${escapeHtml(formatRelativeTime(item.createdAt))}</small>
          </div>
        </a>
      `).join("");
    } catch {
      listEl.innerHTML = '<div class="notif-empty">Could not load notifications right now.</div>';
    }
  }

  function setOpen(open) {
    panel.hidden = !open;
    bellButton.setAttribute("aria-expanded", String(open));
    if (open) {
      loadNotifications();
      badge.hidden = true;
    }
  }

  bellButton.addEventListener("click", event => {
    event.stopPropagation();
    setOpen(panel.hidden);
  });
  refreshBtn.addEventListener("click", event => {
    event.stopPropagation();
    listEl.innerHTML = '<div class="notif-empty">Refreshing...</div>';
    loadNotifications();
  });
  document.addEventListener("click", event => {
    if (!panel.hidden && !anchor.contains(event.target)) {
      setOpen(false);
    }
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !panel.hidden) {
      setOpen(false);
    }
  });

  // Preload badge count once dashboard mounts
  loadNotifications();
}

setupMobileSidebar();
setupProfileAndNotifications();

document.querySelector("[data-logout]")?.addEventListener("click", async event => {
  event.preventDefault();
  await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
  window.location.href = "/pages/login.html";
});

loadDashboard();
