let currentUserRole = "CONSUMER";

function profileMessage(text, error = false) {
  const message = document.querySelector("#profileMessage");
  if (!message) return;
  message.textContent = text;
  message.className = error ? "alert alert-danger" : "alert alert-success";
}

function dashboardUrlForRole(role) {
  if (role === "SUPER_ADMIN") return "/pages/admin-dashboard.html";
  if (role === "HOTEL_OWNER") return "/pages/owner-dashboard.html";
  return "/pages/consumer-dashboard.html";
}

function initialsFor(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "U";
  return parts.map(part => part[0]).join("").slice(0, 2).toUpperCase();
}

function updateAvatarAndHeading(name) {
  const trimmed = String(name || "").trim();
  const avatar = document.querySelector("#profileAvatarBadge");
  const heading = document.querySelector("#profileHeading");
  if (avatar) avatar.textContent = initialsFor(trimmed);
  if (heading && trimmed) heading.textContent = trimmed;
}

const supportBotScript = document.createElement("script");
supportBotScript.src = "/assets/js/support-bot.js";
document.body.append(supportBotScript);

async function loadProfile() {
  try {
    const response = await fetch("/api/auth/profile", { credentials: "include" });
    if (!response.ok) return location.assign("/pages/login.html");
    const result = await response.json();
    const user = result.data.user;
    currentUserRole = user.role;

    const dashUrl = dashboardUrlForRole(user.role);
    const homeLink = document.querySelector("#profileHomeLink");
    const dashLink = document.querySelector("#profileDashboardLink");
    if (homeLink) homeLink.href = dashUrl;
    if (dashLink) dashLink.href = dashUrl;

    document.querySelector("#profileName").value = user.name || "";
    document.querySelector("#profileEmail").value = user.email || "";
    document.querySelector("#profilePhone").value = user.phone || "";
    document.querySelector("#profileRole").textContent = String(user.role || "").replaceAll("_", " ");
    const emailSummary = document.querySelector("#profileEmailSummary");
    if (emailSummary) emailSummary.textContent = user.email || "";
    updateAvatarAndHeading(user.name);

    const locationSection = document.querySelector("#profileLocationSection");
    if (locationSection) {
      locationSection.hidden = user.role !== "CONSUMER";
    }
  } catch {
    profileMessage("Could not load profile. Please check your connection and reload.", true);
  }
}

document.querySelector("#profileName")?.addEventListener("input", event => {
  updateAvatarAndHeading(event.target.value);
});

document.querySelector("#togglePasswordSection")?.addEventListener("click", () => {
  const section = document.querySelector("#passwordSection");
  if (!section) return;
  section.hidden = !section.hidden;
  if (section.hidden) {
    document.querySelector("#currentPassword").value = "";
    document.querySelector("#newPassword").value = "";
    document.querySelector("#confirmNewPassword").value = "";
  }
});

document.querySelector("#profileForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  const saveBtn = document.querySelector("#saveProfileBtn");
  const raw = Object.fromEntries(new FormData(event.currentTarget).entries());

  const payload = {
    name: String(raw.name || "").trim(),
    phone: String(raw.phone || "").trim()
  };

  if (currentUserRole === "CONSUMER") {
    payload.deliveryAddress = raw.deliveryAddress || "";
    payload.deliveryLocation = raw.deliveryLatitude && raw.deliveryLongitude
      ? {
          latitude: Number(raw.deliveryLatitude),
          longitude: Number(raw.deliveryLongitude),
          city: raw.deliveryCity || ""
        }
      : null;
  }

  const currentPassword = String(raw.currentPassword || "");
  const newPassword = String(raw.newPassword || "");
  const confirmNewPassword = String(raw.confirmNewPassword || "");
  if (currentPassword || newPassword || confirmNewPassword) {
    payload.currentPassword = currentPassword;
    payload.newPassword = newPassword;
    payload.confirmNewPassword = confirmNewPassword;
  }

  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span> Saving...';
  }

  try {
    const response = await fetch("/api/auth/profile", {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const result = await response.json();
    profileMessage(result.message || (response.ok ? "Profile updated." : "Could not save profile."), !response.ok);

    if (response.ok && result.data?.user) {
      updateAvatarAndHeading(result.data.user.name);
      document.querySelector("#currentPassword").value = "";
      document.querySelector("#newPassword").value = "";
      document.querySelector("#confirmNewPassword").value = "";
      const passwordSection = document.querySelector("#passwordSection");
      if (passwordSection && (currentPassword || newPassword)) {
        passwordSection.hidden = true;
      }
    }
  } catch {
    profileMessage("Network error while saving profile. Please try again.", true);
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.innerHTML = '<i class="bi bi-check2-circle me-1"></i> Save changes';
    }
  }
});

document.querySelector("#profileLogout")?.addEventListener("click", async () => {
  await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
  location.assign("/pages/login.html");
});

loadProfile();
