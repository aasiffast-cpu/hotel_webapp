const restaurantGrid = document.querySelector("#restaurantGrid");
const discoveryForm = document.querySelector("#discoveryForm");

const supportBotScript = document.createElement("script");
supportBotScript.src = "/assets/js/support-bot.js";
document.body.append(supportBotScript);

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

async function loadFeaturedHotels() {
  try {
    const selectedLocation = window.DineInLocation?.getSelectedLocation();
    const city = selectedLocation?.city || "";
    const endpoint = city ? `/api/hotels?city=${encodeURIComponent(city)}` : "/api/hotels/featured";
    const response = await fetch(endpoint);
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error("Could not load restaurants");

    const restaurants = result.data.map(hotel => ({
      id: hotel.id || hotel._id,
      name: hotel.name || hotel.hotelName,
      image: hotel.image || hotel.coverImage,
      address: [hotel.address, hotel.city].filter(Boolean).join(", "),
      cuisine: Array.isArray(hotel.cuisine) ? hotel.cuisine : [],
      rating: hotel.rating === undefined || hotel.rating === null || !Number.isFinite(Number(hotel.rating))
        ? null
        : Number(hotel.rating),
      estimatedWait: hotel.estimatedWait || { min: 20, max: 35 }
    }));
    restaurantGrid.innerHTML = restaurants.map(hotel => `
      <div class="col-md-6 col-lg-4">
        <article class="restaurant-card">
          <div class="restaurant-image">
            <img src="${escapeHtml(hotel.image)}" alt="${escapeHtml(hotel.name)}" loading="lazy">
            ${hotel.rating === null ? "" : `<span class="rating-badge"><i class="bi bi-star-fill"></i>${hotel.rating.toFixed(1)}</span>`}
          </div>
          <div class="restaurant-info">
            <h3>${escapeHtml(hotel.name)}</h3>
            <p><i class="bi bi-geo-alt me-1"></i>${escapeHtml(hotel.address)}</p>
            <div class="restaurant-meta">
              <span class="cuisine-tags">${hotel.cuisine.slice(0, 3).map(escapeHtml).join(" · ") || "Local favourite"}</span>
              <span class="eta"><i class="bi bi-clock me-1"></i>${hotel.estimatedWait.min}–${hotel.estimatedWait.max} min</span>
            </div>
            <a class="btn btn-royal w-100 mt-3" href="/pages/hotel-details.html?id=${encodeURIComponent(hotel.id)}">View restaurant</a>
          </div>
        </article>
      </div>
    `).join("");
    const heading = document.querySelector("#restaurantHeading");
    if (heading) heading.textContent = city ? `Restaurants near ${city}` : "Popular restaurants";
    if (!restaurants.length && city) {
      restaurantGrid.innerHTML = `<div class="col-12"><div class="alert alert-light border text-center mb-0">No restaurants are listed near ${escapeHtml(city)} yet. Try another location.</div></div>`;
    }
  } catch (error) {
    restaurantGrid.innerHTML = `
      <div class="col-12">
        <div class="alert alert-light border text-center mb-0">${escapeHtml(error.message || "Restaurants are temporarily unavailable.")}</div>
      </div>
    `;
  }
}

discoveryForm?.addEventListener("submit", event => {
  event.preventDefault();
  const selectedLocation = window.DineInLocation?.getSelectedLocation();
  const city = selectedLocation?.city || document.querySelector("#cityInput")?.value.trim() || "";
  const query = document.querySelector("#foodInput").value.trim();
  const params = new URLSearchParams();
  if (city) params.set("city", city);
  if (query) params.set("search", query);
  window.location.href = `/pages/hotels.html${params.toString() ? `?${params}` : ""}`;
});

window.addEventListener("dinein:locationchange", loadFeaturedHotels);
loadFeaturedHotels();
window.setInterval(loadFeaturedHotels, 60000);
