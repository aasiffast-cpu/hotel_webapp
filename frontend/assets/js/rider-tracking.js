function riderEscape(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

const riderToken = new URLSearchParams(location.search).get("token");
const riderMessage = document.querySelector("#riderMessage");
const riderDetails = document.querySelector("#riderDetails");
let riderLocationTimer = null;
let riderRefreshTimer = null;
let riderSendingLocation = false;

async function loadRiderAssignment() {
  if (!riderToken) {
    riderMessage.className = "alert alert-danger";
    riderMessage.textContent = "The private rider link is missing its access token.";
    return;
  }
  try {
    const response = await fetch(`/api/delivery/${encodeURIComponent(riderToken)}`);
    const result = await response.json();
    if (!response.ok) {
      riderMessage.className = "alert alert-danger";
      riderMessage.textContent = result.message;
      if (response.status === 410 || response.status === 404) stopRiderLocation();
      return;
    }
    const delivery = result.data;
    riderDetails.hidden = false;
    riderDetails.innerHTML = `<h2 class="h5">Order ${riderEscape(delivery.orderId.slice(-8))}</h2><p><strong>Status:</strong> ${riderEscape(delivery.orderStatus.replaceAll("_", " "))}</p><p><strong>Delivery address:</strong><br>${riderEscape(delivery.deliveryAddress)}</p>`;
    riderMessage.className = delivery.canShareLocation ? "alert alert-success" : "alert alert-info";
    riderMessage.textContent = delivery.canShareLocation
      ? "Location sharing is active while this page stays open."
      : "Ask the restaurant to mark this order out for delivery before sharing location.";
    if (delivery.canShareLocation) startRiderLocation();
    else stopRiderLocation();
  } catch (error) {
    riderMessage.className = "alert alert-danger";
    riderMessage.textContent = error.message || "Unable to load delivery details.";
  }
}

function startRiderLocation() {
  if (riderLocationTimer !== null) return;
  sendRiderLocation();
  riderLocationTimer = window.setInterval(sendRiderLocation, 10000);
}

function stopRiderLocation() {
  if (riderLocationTimer !== null) window.clearInterval(riderLocationTimer);
  riderLocationTimer = null;
}

function sendRiderLocation() {
  if (riderSendingLocation) return;
  if (!navigator.geolocation) {
    riderMessage.className = "alert alert-warning";
    riderMessage.textContent = "This browser does not support location sharing.";
    stopRiderLocation();
    return;
  }
  riderSendingLocation = true;
  navigator.geolocation.getCurrentPosition(async position => {
    try {
      const response = await fetch(`/api/delivery/${encodeURIComponent(riderToken)}/location`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy
        })
      });
      const result = await response.json();
      if (!response.ok) {
        riderMessage.className = "alert alert-warning";
        riderMessage.textContent = result.message;
        if (response.status === 409 || response.status === 410) stopRiderLocation();
      } else {
        riderMessage.className = "alert alert-success";
        riderMessage.textContent = `Location shared at ${new Date(result.data.updatedAt || Date.now()).toLocaleTimeString()}.`;
      }
    } catch (error) {
      riderMessage.className = "alert alert-danger";
      riderMessage.textContent = error.message || "Unable to share location.";
    } finally {
      riderSendingLocation = false;
    }
  }, error => {
    riderMessage.className = "alert alert-warning";
    riderMessage.textContent = error.message || "Allow location access to share the rider's live position.";
    riderSendingLocation = false;
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 });
}

loadRiderAssignment();
riderRefreshTimer = window.setInterval(loadRiderAssignment, 15000);
window.addEventListener("pagehide", () => {
  stopRiderLocation();
  if (riderRefreshTimer !== null) window.clearInterval(riderRefreshTimer);
});
