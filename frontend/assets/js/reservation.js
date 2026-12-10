function reservationEscape(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

const supportBotScript = document.createElement("script");
supportBotScript.src = "/assets/js/support-bot.js";
document.body.append(supportBotScript);

function reservationMessage(message, isError = false) {
  const element = document.querySelector("#reservationMessage");
  element.textContent = message;
  element.className = isError ? "alert alert-danger" : "alert alert-success";
}

async function loadReservationHotels() {
  const response = await fetch("/api/hotels");
  const result = await response.json();
  const select = document.querySelector("#reservationHotel");
  select.innerHTML = result.data.map(hotel => `<option value="${reservationEscape(hotel._id)}">${reservationEscape(hotel.hotelName)} · ${reservationEscape(hotel.city)}</option>`).join("");
  await loadAvailableTables();
}

async function loadAvailableTables() {
  const hotelId = document.querySelector("#reservationHotel").value;
  if (!hotelId) return;
  const response = await fetch(`/api/tables/available/${encodeURIComponent(hotelId)}`);
  const result = await response.json();
  document.querySelector("#reservationTable").innerHTML = result.data.map(table => `<option value="${reservationEscape(table._id)}">${reservationEscape(table.tableNumber)} · ${table.capacity} seats · ${reservationEscape(table.tableType)}</option>`).join("");
}

async function loadMyReservations() {
  const host = document.querySelector("#myReservations");
  if (!host) return;
  const response = await fetch("/api/reservations/mine", { credentials: "include" });
  if (response.status === 401) return location.assign("/pages/login.html");
  const result = await response.json();
  if (!response.ok) return reservationMessage(result.message, true);
  host.innerHTML = result.data.map(reservation => `<article class="panel p-3 mb-2"><strong>${reservationEscape(reservation.hotel)} · ${reservationEscape(reservation.tableNumber)}</strong><p class="text-secondary mb-0">${new Date(reservation.reservationAt).toLocaleString()} · ${reservation.partySize} guests · ${reservationEscape(reservation.status)}</p>${reservation.experiencePackage ? `<div class="small mt-2"><strong>${reservationEscape(reservation.experiencePackage.name)}</strong> · Rs. ${Number(reservation.experiencePackage.price).toLocaleString()} · ${reservationEscape(reservation.experiencePackage.status)}</div>${reservation.experienceNote ? `<div class="small text-secondary">${reservationEscape(reservation.experienceNote)}</div>` : ""}` : ""}</article>`).join("") || "<p class='text-secondary'>No upcoming reservations.</p>";
}

document.querySelector("#reservationForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  const response = await fetch("/api/reservations", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      hotelId: document.querySelector("#reservationHotel").value,
      tableId: document.querySelector("#reservationTable").value,
      reservationAt: document.querySelector("#reservationAt").value,
      partySize: Number(document.querySelector("#partySize").value),
      experiencePackage: document.querySelector("#experiencePackage").value,
      experienceNote: document.querySelector("#experienceNote").value
    })
  });
  const result = await response.json();
  reservationMessage(result.message, !response.ok);
  if (response.ok) await loadMyReservations();
});

document.querySelector("#reservationHotel")?.addEventListener("change", loadAvailableTables);
loadReservationHotels().catch(error => reservationMessage(error.message, true));
loadMyReservations();
