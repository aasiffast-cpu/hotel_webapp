function redirectForRole(role) {
  const returnTo = new URLSearchParams(location.search).get("returnTo");
  const pendingGroup = sessionStorage.getItem("dinein-group-return");
  if (role === "CONSUMER" && pendingGroup?.startsWith("/pages/group-order.html?code=")) {
    sessionStorage.removeItem("dinein-group-return");
    return pendingGroup;
  }
  if (role === "CONSUMER" && returnTo?.startsWith("/pages/group-order.html?code=")) return returnTo;
  if (role === "HOTEL_OWNER") return "/pages/owner-dashboard.html";
  if (role === "SUPER_ADMIN") return "/pages/admin-dashboard.html";
  return "/pages/consumer-dashboard.html";
}

const supportBotScript = document.createElement("script");
supportBotScript.src = "/assets/js/support-bot.js";
document.body.append(supportBotScript);

function showAlert(element, message, type = "error") {
  element.textContent = message;
  element.className = `auth-alert show ${type}`;
}

async function submitAuthForm(form, endpoint, successRedirect, successMessage) {
  const alertBox = form.querySelector(".auth-alert");
  const submitButton = form.querySelector("[type='submit']");
  const formData = new FormData(form);
  const isMultipart = form.enctype === "multipart/form-data";
  const payload = isMultipart ? formData : JSON.stringify(Object.fromEntries(formData.entries()));

  submitButton.disabled = true;
  submitButton.textContent = "Please wait...";

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: isMultipart ? {} : { "Content-Type": "application/json" },
      credentials: "include",
      body: payload
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Unable to complete this request.");

    showAlert(alertBox, successMessage || result.message, "success");
    if (successRedirect) {
      window.setTimeout(() => {
        window.location.href = typeof successRedirect === "function"
          ? successRedirect(result.data?.user?.role)
          : successRedirect;
      }, 650);
    } else if (result.data?.user) {
      window.setTimeout(() => window.location.href = redirectForRole(result.data.user.role), 650);
    }
  } catch (error) {
    showAlert(alertBox, error.message);
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = submitButton.dataset.label || "Continue";
  }
}

document.querySelectorAll(".password-toggle").forEach(button => {
  button.addEventListener("click", () => {
    const input = button.parentElement.querySelector("input");
    input.type = input.type === "password" ? "text" : "password";
    button.innerHTML = input.type === "password" ? '<i class="bi bi-eye"></i>' : '<i class="bi bi-eye-slash"></i>';
  });
});

document.querySelector("#loginForm")?.addEventListener("submit", event => {
  event.preventDefault();
  const form = event.currentTarget;
  form.querySelector("[type='submit']").dataset.label = "Sign in";
  submitAuthForm(form, "/api/auth/login", redirectForRole);
});

document.querySelector("#consumerRegisterForm")?.addEventListener("submit", event => {
  event.preventDefault();
  const form = event.currentTarget;
  form.querySelector("[type='submit']").dataset.label = "Create account";
  submitAuthForm(form, "/api/auth/register", redirectForRole);
});

document.querySelector("#ownerRegisterForm")?.addEventListener("submit", event => {
  event.preventDefault();
  const form = event.currentTarget;
  form.querySelector("[type='submit']").dataset.label = "Submit application";
  submitAuthForm(form, "/api/auth/owner/register", "/pages/owner-dashboard.html", "Application submitted. Your hotel is pending approval.");
});
