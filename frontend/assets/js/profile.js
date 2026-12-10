function profileMessage(text, error = false) {
  const message = document.querySelector("#profileMessage");
  message.textContent = text;
  message.className = error ? "alert alert-danger" : "alert alert-success";
}

const supportBotScript = document.createElement("script");
supportBotScript.src = "/assets/js/support-bot.js";
document.body.append(supportBotScript);

async function loadProfile() {
  const response = await fetch("/api/auth/profile", { credentials: "include" });
  if (!response.ok) return location.assign("/pages/login.html");
  const result = await response.json();
  document.querySelector("#profileName").value = result.data.user.name;
  document.querySelector("#profileEmail").value = result.data.user.email;
  document.querySelector("#profilePhone").value = result.data.user.phone;
  document.querySelector("#profileRole").textContent = result.data.user.role.replaceAll("_", " ");
}

document.querySelector("#profileForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  const form = Object.fromEntries(new FormData(event.currentTarget).entries());
  const response = await fetch("/api/auth/profile", {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(form)
  });
  const result = await response.json();
  profileMessage(result.message, !response.ok);
});

document.querySelector("#profileLogout")?.addEventListener("click", async () => {
  await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
  location.assign("/pages/login.html");
});

loadProfile();
