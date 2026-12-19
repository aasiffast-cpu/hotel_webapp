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
  const user = result.data.user;
  document.querySelector("#profileName").value = user.name;
  document.querySelector("#profileEmail").value = user.email;
  document.querySelector("#profilePhone").value = user.phone;
  document.querySelector("#profileRole").textContent = user.role.replaceAll("_", " ");
  if (user.role !== "CONSUMER") document.querySelector("#profileLocationSection").hidden = true;
}

document.querySelector("#profileForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  const form = Object.fromEntries(new FormData(event.currentTarget).entries());
  form.deliveryLocation = form.deliveryLatitude && form.deliveryLongitude
    ? {
        latitude: Number(form.deliveryLatitude),
        longitude: Number(form.deliveryLongitude),
        city: form.deliveryCity || ""
      }
    : null;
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
