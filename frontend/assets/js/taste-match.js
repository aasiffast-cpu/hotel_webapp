function tasteEscape(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

const supportBotScript = document.createElement("script");
supportBotScript.src = "/assets/js/support-bot.js";
document.body.append(supportBotScript);

async function loadTasteMatches(event) {
  event?.preventDefault();
  const params = new URLSearchParams();
  const cuisine = document.querySelector("#tasteCuisine").value;
  const keyword = document.querySelector("#tasteKeyword").value.trim();
  const budget = document.querySelector("#tasteBudget").value;
  const prep = document.querySelector("#tastePrep").value;
  if (cuisine) params.set("cuisine", cuisine);
  if (keyword) params.set("keyword", keyword);
  if (budget) params.set("maxPrice", budget);
  if (prep) params.set("maxPrep", prep);
  const message = document.querySelector("#tasteMessage");
  message.textContent = "Finding dishes that match...";
  message.className = "";
  try {
    const response = await fetch(`/api/menu/recommendations?${params}`);
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Recommendations are unavailable.");
    const items = result.data;
    document.querySelector("#tasteResults").innerHTML = items.map(item => `
      <div class="col-md-6 col-lg-4"><article class="restaurant-card">
        <div class="restaurant-image"><img src="${tasteEscape(item.image || "")}" alt="${tasteEscape(item.foodName)}" loading="lazy"></div>
        <div class="restaurant-info"><span class="section-kicker">${tasteEscape(item.category)} · Recommended match</span>
          <h3 class="mt-2">${tasteEscape(item.foodName)}</h3><p>${tasteEscape(item.description)}</p>
          <div class="restaurant-meta"><span class="fw-bold">Rs. ${Number(item.discountPrice || item.price).toLocaleString()}</span><span class="eta">${Number(item.preparationTime)} min prep</span></div>
          <p class="small mt-2 mb-0">${tasteEscape(item.hotelName)} · Estimated ${item.estimatedWait.min}–${item.estimatedWait.max} min</p>
          <a class="btn btn-royal w-100 mt-3" href="/pages/hotel-details.html?id=${encodeURIComponent(item.hotelId)}">View restaurant</a>
        </div></article></div>`).join("") || "<div class='col-12'><div class='alert alert-light border'>No exact matches. Try increasing your budget or time.</div></div>";
    message.textContent = items.length ? `${items.length} menu match(es) found. Recommendations are based on menu, price and preparation time.` : "";
  } catch (error) {
    message.textContent = error.message;
    message.className = "alert alert-danger";
  }
}

document.querySelector("#tasteForm").addEventListener("submit", loadTasteMatches);
fetch("/api/menu/search")
  .then(response => response.json())
  .then(result => {
    if (!result.success) throw new Error(result.message || "Cuisine list is unavailable.");
    const categories = [...new Set(result.data.map(item => item.category))].sort();
    document.querySelector("#tasteCuisine").innerHTML += categories
      .map(category => `<option value="${tasteEscape(category)}">${tasteEscape(category)}</option>`).join("");
    loadTasteMatches();
  })
  .catch(error => {
    document.querySelector("#tasteMessage").textContent = error.message;
    document.querySelector("#tasteMessage").className = "alert alert-danger";
  });
