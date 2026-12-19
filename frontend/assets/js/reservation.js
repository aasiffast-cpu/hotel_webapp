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
  const tableSelect = document.querySelector("#reservationTable");
  tableSelect.innerHTML = `<option value="">Select a suitable table</option>${result.data.map(table => `<option value="${reservationEscape(table._id)}">${reservationEscape(table.tableNumber)} · ${table.capacity} seats · ${reservationEscape(table.tableType)}</option>`).join("")}`;
  tableSelect.required = !document.querySelector("#joinWaitlist").checked;
}

async function loadMyReservations() {
  const host = document.querySelector("#myReservations");
  if (!host) return;
  const response = await fetch("/api/reservations/mine", { credentials: "include" });
  if (response.status === 401) return location.assign("/pages/login.html");
  const result = await response.json();
  if (!response.ok) return reservationMessage(result.message, true);
  host.innerHTML = result.data.map(reservation => `<article class="panel p-3 mb-2"><strong>${reservationEscape(reservation.hotel)} · ${reservationEscape(reservation.tableNumber)}</strong><p class="text-secondary mb-0">${new Date(reservation.reservationAt).toLocaleString()} · ${reservation.partySize} guests · ${reservationEscape(reservation.status)}</p>${reservation.reminderDue ? "<div class='alert alert-warning mt-2 mb-0'>Reminder: your reservation is within the next 24 hours.</div>" : ""}${reservation.promotedAt ? "<div class='alert alert-success mt-2 mb-0'>A table became available and your waitlist reservation is confirmed.</div>" : ""}${reservation.experiencePackage ? `<div class="small mt-2"><strong>${reservationEscape(reservation.experiencePackage.name)}</strong> · Rs. ${Number(reservation.experiencePackage.price).toLocaleString()} · ${reservationEscape(reservation.experiencePackage.status)}</div>${reservation.experienceNote ? `<div class="small text-secondary">${reservationEscape(reservation.experienceNote)}</div>` : ""}` : ""}${["CONFIRMED", "WAITLISTED"].includes(reservation.status) ? `<button class="btn btn-sm btn-outline-danger mt-2" data-cancel-reservation="${reservationEscape(reservation._id)}">Cancel</button>` : ""}</article>`).join("") || "<p class='text-secondary'>No upcoming reservations.</p>";
  host.querySelectorAll("[data-cancel-reservation]").forEach(button => button.addEventListener("click", async () => {
    if (!window.confirm("Cancel this reservation?")) return;
    try {
      const cancelResponse = await fetch(`/api/reservations/${encodeURIComponent(button.dataset.cancelReservation)}/cancel`, {
        method: "POST",
        credentials: "include"
      });
      const cancelResult = await cancelResponse.json();
      if (!cancelResponse.ok) throw new Error(cancelResult.message);
      reservationMessage(cancelResult.message);
      await loadMyReservations();
    } catch (error) {
      reservationMessage(error.message, true);
    }
  }));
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
      joinWaitlist: document.querySelector("#joinWaitlist").checked,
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
document.querySelector("#joinWaitlist")?.addEventListener("change", () => {
  document.querySelector("#reservationTable").required = !document.querySelector("#joinWaitlist").checked;
});
loadReservationHotels().catch(error => reservationMessage(error.message, true));
loadMyReservations();
