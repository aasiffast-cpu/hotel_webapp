let locationWatchId = null;
let locationOrderId = null;
let locationRevocationPending = null;
let latestLocationFix = null;
let lastLocationSentAt = 0;
let orderRefreshTimer = null;
let seatingTimer = null;
let activeExpectedReleaseAt = null;
let trackingLoadPromise = null;

const supportBotScript = document.createElement("script");
supportBotScript.src = "/assets/js/support-bot.js";
document.body.append(supportBotScript);

async function sendCurrentLocation() {
  if (!locationOrderId || !latestLocationFix) return;
  const status = document.querySelector("#locationSharingMessage");
  try {
    const response = await fetch(`/api/orders/${encodeURIComponent(locationOrderId)}/location`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(latestLocationFix)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "The restaurant could not receive your location.");
    if (status && !result.data?.throttled) {
      status.textContent = `Sharing live location with this restaurant (accuracy ±${Math.round(latestLocationFix.accuracy)} m).`;
    }
  } catch (error) {
    if (status) status.textContent = error.message || "The restaurant could not receive your location.";
  }
}

function stopLocationSharing(notifyServer = true) {
  const orderId = locationOrderId;
  if (locationWatchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(locationWatchId);
  if (notifyServer && orderId) {
    fetch(`/api/orders/${encodeURIComponent(orderId)}/location`, {
      method: "DELETE",
      credentials: "include",
      keepalive: true
    }).catch(() => {});
  }
  locationWatchId = null;
  locationOrderId = null;
  latestLocationFix = null;
  lastLocationSentAt = 0;
}

function startLocationSharing(order) {
  const status = document.querySelector("#locationSharingMessage");
  const stopButton = document.querySelector("#stopLocationSharing");
  if (!order.locationSharingEnabled || ["PAYMENT_PENDING", "COMPLETED", "CANCELLED"].includes(order.status)) {
    if (locationOrderId) stopLocationSharing();
    stopButton.hidden = true;
    status.textContent = order.locationSharingEnabled
      ? "Location sharing is not active for this order status."
      : "Live location is not being shared.";
    return;
  }
  stopButton.hidden = false;
  stopButton.onclick = () => {
    stopLocationSharing(false);
    locationRevocationPending = order._id;
    stopButton.hidden = true;
    fetch(`/api/orders/${encodeURIComponent(order._id)}/location/revoke`, {
      method: "POST",
      credentials: "include"
    }).then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Could not stop location sharing.");
      locationRevocationPending = null;
      status.textContent = "You stopped sharing your location for this order.";
    }).catch(error => {
      locationRevocationPending = null;
      stopButton.hidden = false;
      status.textContent = error.message || "Could not stop location sharing.";
    });
  };
  if (locationRevocationPending === order._id) {
    status.textContent = "Stopping location sharing...";
    return;
  }
  if (locationOrderId && locationOrderId !== order._id) stopLocationSharing();
  if (locationWatchId !== null) {
    status.textContent = latestLocationFix
      ? `Sharing live location with this restaurant (accuracy ±${Math.round(latestLocationFix.accuracy)} m).`
      : "Waiting for your browser's location permission...";
    return;
  }
  if (!navigator.geolocation) {
    status.textContent = "This browser does not support live location. Your order is not affected.";
    return;
  }
  status.textContent = "Waiting for your browser's location permission...";
  locationOrderId = order._id;
  locationWatchId = navigator.geolocation.watchPosition(position => {
    latestLocationFix = {
      orderId: order._id,
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracy: position.coords.accuracy
    };
    const now = Date.now();
    if (now - lastLocationSentAt >= 5000) {
      lastLocationSentAt = now;
      status.textContent = "Sending your live location...";
      sendCurrentLocation();
    } else {
      status.textContent = "Location permission granted. Sending your location shortly...";
    }
  }, error => {
    if (locationWatchId !== null) navigator.geolocation.clearWatch(locationWatchId);
    locationWatchId = null;
    locationOrderId = null;
    latestLocationFix = null;
    fetch(`/api/orders/${encodeURIComponent(order._id)}/location`, {
      method: "DELETE",
      credentials: "include",
      keepalive: true
    }).catch(() => {});
    status.textContent = error.code === error.PERMISSION_DENIED
      ? "Location permission was denied. Your order is not affected."
      : "Unable to get your location right now. Your order is not affected.";
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
}

function escapeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function getCart() {
  try {
    return JSON.parse(localStorage.getItem("dinein-cart") || '{"hotelId":null,"items":[]}');
  } catch {
    return { hotelId: null, items: [] };
  }
}

function saveCart(cart, { added = false } = {}) {
  localStorage.setItem("dinein-cart", JSON.stringify(cart));
  window.dispatchEvent(new CustomEvent("dinein:cart-updated", { detail: { added } }));
}

function addToCart(hotelId, itemId) {
  const cart = getCart();
  if (cart.hotelId && cart.hotelId !== hotelId) {
    if (!window.confirm("Your cart has items from another restaurant. Replace it?")) return;
    cart.items = [];
  }
  cart.hotelId = hotelId;
  const existing = cart.items.find(item => item.menuItemId === itemId);
  if (existing) existing.quantity += 1;
  else cart.items.push({ menuItemId: itemId, quantity: 1 });
  saveCart(cart, { added: true });
}

async function loadHotelDetails() {
  const hotelId = new URLSearchParams(location.search).get("id");
  if (!hotelId) {
    document.querySelector("#hotelDetail").innerHTML = "<div class='alert alert-warning'>Choose a restaurant from the restaurant list first.</div>";
    return;
  }
  const response = await fetch(`/api/hotels/${encodeURIComponent(hotelId)}`);
  const result = await response.json();
  if (!response.ok) {
    document.querySelector("#hotelDetail").innerHTML = `<div class="alert alert-warning">${escapeText(result.message)}</div>`;
    return;
  }
  const hotel = result.data;
  document.querySelector("#hotelHero").innerHTML = `
    <div class="restaurant-image" style="height:300px;border-radius:18px"><img src="${escapeText(hotel.coverImage)}" alt="${escapeText(hotel.hotelName)}"></div>
    <div class="mt-4"><span class="section-kicker">${escapeText(hotel.city)}</span><h1 style="font-family:Poppins;color:#171411">${escapeText(hotel.hotelName)}</h1><p class="text-secondary">${escapeText(hotel.description || "")}</p><p><i class="bi bi-geo-alt text-warning"></i> ${escapeText(hotel.address)}, ${escapeText(hotel.city)}</p><p class="text-success"><i class="bi bi-clock"></i> Estimated wait ${hotel.estimatedWait.min}–${hotel.estimatedWait.max} minutes</p></div>`;
  document.querySelector("#hotelMenu").innerHTML = hotel.menu.map(item => `
    <div class="col-md-6 col-lg-4">
      <article class="restaurant-card">
        <div class="restaurant-image" style="height:175px"><img src="${escapeText(item.image || "")}" alt="${escapeText(item.foodName)}"></div>
        <div class="restaurant-info">
          <h3>${escapeText(item.foodName)}</h3><p>${escapeText(item.description)}</p>
          <div class="restaurant-meta"><span class="fw-bold text-primary">Rs. ${Number(item.discountPrice || item.price).toLocaleString()}</span><span class="eta">${Number(item.preparationTime)} min</span></div>
          <button class="btn btn-royal w-100 mt-3" data-add="${escapeText(item._id)}">Add to cart</button>
        </div>
      </article>
    </div>`).join("") || "<div class='col-12 text-muted'>This restaurant has no available menu items yet.</div>";
  document.querySelectorAll("[data-add]").forEach(button => button.addEventListener("click", () => addToCart(hotelId, button.dataset.add)));
}

function renderCart() {
  const cart = getCart();
  const host = document.querySelector("#cartContent");
  if (!host) return;
  const url = cart.hotelId ? `/api/hotels/${encodeURIComponent(cart.hotelId)}` : null;
  if (!cart.items.length || !url) {
    host.innerHTML = "<div class='text-center py-5'><h3>Your cart is waiting for something delicious.</h3><a class='btn btn-royal mt-3' href='/pages/hotels.html'>Explore restaurants</a></div>";
    return;
  }
  fetch(url).then(response => response.json()).then(result => {
    if (!result.success) throw new Error(result.message);
    const hotel = result.data;
    const rows = cart.items.map(cartItem => {
      const item = hotel.menu.find(menuItem => menuItem._id === cartItem.menuItemId);
      if (!item) return "";
      const unitPrice = Number(item.discountPrice || item.price);
      return `<tr><td>${escapeText(item.foodName)}</td><td><button class="btn btn-sm btn-outline-secondary" data-qty="${escapeText(item._id)}" data-change="-1">−</button> <strong>${cartItem.quantity}</strong> <button class="btn btn-sm btn-outline-secondary" data-qty="${escapeText(item._id)}" data-change="1">+</button></td><td>Rs. ${unitPrice.toLocaleString()}</td><td>Rs. ${(unitPrice * cartItem.quantity).toLocaleString()}</td><td><button class="btn btn-sm text-danger" data-remove="${escapeText(item._id)}" aria-label="Remove item"><i class="bi bi-trash"></i></button></td></tr>`;
    }).join("");
    const total = cart.items.reduce((sum, cartItem) => {
      const item = hotel.menu.find(menuItem => menuItem._id === cartItem.menuItemId);
      return sum + (item ? Number(item.discountPrice || item.price) * cartItem.quantity : 0);
    }, 0);
    host.innerHTML = `<div class="panel p-3"><h3>${escapeText(hotel.hotelName)}</h3><div class="table-responsive"><table class="table align-middle"><thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th><th></th></tr></thead><tbody>${rows}</tbody></table></div><div class="text-end"><h4>Subtotal: Rs. ${total.toLocaleString()}</h4><a class="btn btn-royal mt-2" href="/pages/checkout.html">Proceed to checkout</a></div></div>`;
    host.querySelectorAll("[data-qty]").forEach(button => button.addEventListener("click", () => {
      const current = cart.items.find(item => item.menuItemId === button.dataset.qty);
      current.quantity += Number(button.dataset.change);
      if (current.quantity <= 0) cart.items = cart.items.filter(item => item !== current);
      saveCart(cart);
      renderCart();
    }));
    host.querySelectorAll("[data-remove]").forEach(button => button.addEventListener("click", () => {
      cart.items = cart.items.filter(item => item.menuItemId !== button.dataset.remove);
      if (!cart.items.length) cart.hotelId = null;
      saveCart(cart);
      renderCart();
    }));
  }).catch(error => {
    host.textContent = error.message || "Unable to load your cart.";
  });
}

async function setupCheckout() {
  const form = document.querySelector("#checkoutForm");
  if (!form) return;
  const cart = getCart();
  if (!cart.hotelId || !cart.items.length) {
    document.querySelector("#checkoutMessage").textContent = "Your cart is empty.";
    form.hidden = true;
    return;
  }
  const hotelResponse = await fetch(`/api/hotels/${encodeURIComponent(cart.hotelId)}`);
  const hotelResult = await hotelResponse.json();
  const hotel = hotelResult.data;
  if (!hotelResponse.ok) {
    document.querySelector("#checkoutMessage").textContent = hotelResult.message;
    form.hidden = true;
    return;
  }
  document.querySelector("#checkoutHotel").textContent = hotel.hotelName;
  const groupCheckbox = document.querySelector("#groupOrderEnabled");
  const groupSizeWrap = document.querySelector("#groupSizeWrap");
  groupCheckbox.addEventListener("change", () => { groupSizeWrap.hidden = !groupCheckbox.checked; });
  const orderType = document.querySelector("#orderType");
  const deliveryAddress = document.querySelector("#deliveryAddress");
  const deliveryAddressWrap = document.querySelector("#deliveryAddressWrap");
  async function updateOrderType() {
    const tableSelect = document.querySelector("#tableSelect");
    const tableWrap = document.querySelector("#tableWrap");
    deliveryAddress.required = orderType.value === "DELIVERY";
    deliveryAddressWrap.hidden = orderType.value !== "DELIVERY";
    if (orderType.value === "DINE_IN") {
      const response = await fetch(`/api/tables/available/${encodeURIComponent(cart.hotelId)}`);
      const result = await response.json();
      tableSelect.innerHTML = result.data.map(table => `<option value="${escapeText(table._id)}">${escapeText(table.tableNumber)} · ${table.capacity} seats · ${escapeText(table.tableType)}</option>`).join("");
      tableWrap.hidden = false;
    } else {
      tableWrap.hidden = true;
    }
  }
  orderType.addEventListener("change", () => updateOrderType().catch(error => {
    document.querySelector("#checkoutMessage").textContent = error.message || "Unable to load order options.";
  }));
  await updateOrderType();
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const alert = document.querySelector("#checkoutMessage");
    const response = await fetch("/api/orders", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        hotelId: cart.hotelId,
        items: cart.items,
        orderType: document.querySelector("#orderType").value,
        tableId: document.querySelector("#tableSelect").value || null,
        deliveryAddress: deliveryAddress.value.trim(),
        shareLiveLocation: document.querySelector("#shareLiveLocation").checked,
        groupSize: groupCheckbox.checked ? Number(document.querySelector("#groupSize").value) : 1
      })
    });
    const result = await response.json();
    if (!response.ok) {
      alert.textContent = result.message;
      return;
    }
    sessionStorage.setItem("dinein-order-id", result.data._id);
    if (result.data.groupOrder?.inviteCode) sessionStorage.setItem("dinein-group-code", result.data.groupOrder.inviteCode);
    window.location.href = "/pages/payment.html";
  });
}

async function loadOrders() {
  const host = document.querySelector("#ordersList");
  if (!host) return;
  const response = await fetch("/api/orders/mine", { credentials: "include" });
  if (response.status === 401) return window.location.assign("/pages/login.html");
  const result = await response.json();
  if (!response.ok) {
    host.textContent = result.message;
    return;
  }
  host.innerHTML = result.data.map(order => {
    const readyAt = order.estimatedReadyAt ? new Date(order.estimatedReadyAt).toLocaleString() : "Set when preparation begins";
    const releaseAt = order.expectedReleaseAt ? new Date(order.expectedReleaseAt).toLocaleTimeString() : null;
    const groupDetails = order.groupOrder
      ? `<div class="small text-secondary mb-2">${order.groupOrder.membersJoined}/${order.groupOrder.requiredMembers} members joined · ${order.groupOrder.membersPaid}/${order.groupOrder.requiredMembers} paid · Your share Rs. ${Number(order.groupOrder.shareAmount || 0).toLocaleString()}</div>${order.groupOrder.inviteCode ? `<a class="btn btn-sm btn-outline-primary me-2" href="/pages/group-order.html?code=${encodeURIComponent(order.groupOrder.inviteCode)}">Group progress / invite</a>` : ""}`
      : "";
    return `<article class="panel p-3 mb-3"><div class="d-flex justify-content-between"><strong>${escapeText(order.hotel || "Restaurant")}</strong><span class="badge text-bg-${order.status === "COMPLETED" ? "success" : order.status === "PAYMENT_PENDING" ? "warning" : "primary"}">${escapeText(order.status.replaceAll("_", " "))}</span></div><p class="text-secondary small mt-2">${order.items.map(item => `${escapeText(item.name)} × ${item.quantity}`).join(", ")}</p>${groupDetails}<div class="small text-secondary mb-2">Estimated ready: ${escapeText(readyAt)}${order.tableNumber ? ` · Table ${escapeText(order.tableNumber)}` : ""}${releaseAt ? ` · Expected release ${escapeText(releaseAt)}` : ""}</div><div class="d-flex justify-content-between align-items-center"><span>Rs. ${Number(order.totalAmount).toLocaleString()} · ${escapeText(order.paymentStatus)}</span><a class="btn btn-sm btn-outline-royal" href="/pages/order-tracking.html?id=${encodeURIComponent(order._id)}">Track</a></div></article>`;
  }).join("") || "<p class='text-secondary'>Your orders will appear here.</p>";
}

if (document.querySelector("#hotelDetail")) loadHotelDetails();
if (document.querySelector("#cartContent")) renderCart();
if (document.querySelector("#checkoutForm")) setupCheckout();
if (document.querySelector("#ordersList")) loadOrders();

function loadOrderTracking() {
  if (!trackingLoadPromise) {
    trackingLoadPromise = renderOrderTracking().finally(() => {
      trackingLoadPromise = null;
    });
  }
  return trackingLoadPromise;
}

function updateSeatingTimer() {
  const timer = document.querySelector("#seatingTimer");
  if (!timer || !activeExpectedReleaseAt) return;
  const remaining = new Date(activeExpectedReleaseAt).getTime() - Date.now();
  timer.textContent = remaining > 0
    ? `${Math.floor(remaining / 60000)}m ${Math.floor((remaining % 60000) / 1000)}s remaining · expected release ${new Date(activeExpectedReleaseAt).toLocaleTimeString()}`
    : "Seating time has elapsed. Please check with hotel staff; the table will not be released automatically.";
}

async function renderOrderTracking() {
  const host = document.querySelector("#trackingContent");
  if (!host) return;
  const orderId = new URLSearchParams(location.search).get("id");
  if (!orderId) {
    host.textContent = "Choose an order from My Orders to track it.";
    return;
  }
  const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, { credentials: "include" });
  const result = await response.json();
  if (!response.ok) {
    host.textContent = result.message;
    return;
  }
  const order = result.data;
  const steps = order.orderType === "DELIVERY" ? [
    ["CONFIRMED", "Order placed and payment verified"],
    ["ACCEPTED", "Restaurant accepted your order"],
    ["PREPARING", "Kitchen started preparing"],
    ["READY", "Food is ready"],
    ["OUT_FOR_DELIVERY", "Rider is on the way"],
    ["DELIVERED", "Order delivered"],
    ["COMPLETED", "Order completed"]
  ] : [
    ["CONFIRMED", "Order placed and payment verified"],
    ["ACCEPTED", "Restaurant accepted your order"],
    ["PREPARING", "Kitchen started preparing"],
    ["READY", "Food is ready"],
    ["SERVED", order.orderType === "DINE_IN" ? "Served at your table" : "Collected for takeaway"],
    ["COMPLETED", "Order completed"]
  ];
  const rank = { PAYMENT_PENDING: -1, CONFIRMED: 0, ACCEPTED: 1, PREPARING: 2, READY: 3, OUT_FOR_DELIVERY: 4, DELIVERED: 5, SERVED: 4, COMPLETED: 6, CANCELLED: -1 };
  const activeRank = rank[order.status] ?? -1;
  const timeline = steps.map(([status, label], index) => `<div class="d-flex gap-3 align-items-start mb-3"><span class="rounded-circle d-grid place-items-center ${index <= activeRank ? "bg-success" : "bg-light border"}" style="width:28px;height:28px;color:${index <= activeRank ? "white" : "#758195"}">${index <= activeRank ? "✓" : index + 1}</span><div><strong>${label}</strong><div class="small text-secondary">${index < activeRank ? "Complete" : index === activeRank ? "Current status" : "Waiting"}</div></div></div>`).join("");
  const deliveryMap = order.deliveryRider?.location
    ? `<a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps?q=${order.deliveryRider.location.latitude},${order.deliveryRider.location.longitude}">Open rider live location</a><small class="text-secondary ms-2">Updated ${new Date(order.deliveryRider.location.updatedAt).toLocaleTimeString()}</small>`
    : order.status === "OUT_FOR_DELIVERY" && order.deliveryRider
      ? "<span class='text-secondary'>Waiting for the rider to share location…</span>"
      : "";
  const riderInfo = order.deliveryRider
    ? `<div class="alert alert-success mt-3 mb-0"><strong>Rider: ${escapeText(order.deliveryRider.name)}</strong> · <a href="tel:${escapeText(order.deliveryRider.phone)}">${escapeText(order.deliveryRider.phone)}</a>${deliveryMap ? `<div class="mt-2">${deliveryMap}</div>` : ""}</div>`
    : order.orderType === "DELIVERY" ? "<div class='alert alert-secondary mt-3 mb-0'>The restaurant will assign a delivery rider after accepting your order.</div>" : "";
  const deliveryAddressInfo = order.deliveryAddress
    ? `<p class="small text-secondary mb-3">Delivery address: ${escapeText(order.deliveryAddress)}</p>`
    : "";
  host.innerHTML = `<section class="panel p-4"><div class="d-flex justify-content-between align-items-start"><div><span class="section-kicker">Order status</span><h2 class="h4 mt-2">${escapeText(order.status.replaceAll("_", " "))}</h2></div><span class="badge text-bg-primary">${escapeText(order.orderType.replaceAll("_", " "))}</span></div>${deliveryAddressInfo}<p class="text-secondary">${order.items.map(item => `${escapeText(item.name)} × ${item.quantity}`).join(", ")}</p><div class="my-4">${timeline}</div><div class="row g-3"><div class="col-md-6"><div class="border rounded-3 p-3"><small class="text-secondary d-block">Estimated food ready</small><strong>${order.estimatedReadyAt ? new Date(order.estimatedReadyAt).toLocaleString() : "Starts after the restaurant accepts and prepares"}</strong></div></div><div class="col-md-6"><div class="border rounded-3 p-3"><small class="text-secondary d-block">Table seating timer</small><strong id="seatingTimer">${order.expectedReleaseAt ? "Calculating..." : "Begins when you are seated"}</strong></div></div></div><div class="alert alert-info mt-3">${order.tableNumber ? `Table ${escapeText(order.tableNumber)}` : order.orderType === "DELIVERY" ? "Home delivery" : "Takeaway order"} · Amount Rs. ${Number(order.totalAmount).toLocaleString()} · Payment ${escapeText(order.paymentStatus)}</div>${riderInfo}<div class="alert alert-secondary mt-3 mb-0 d-flex justify-content-between align-items-center gap-3" role="status"><span id="locationSharingMessage">Location sharing is not active.</span><button id="stopLocationSharing" class="btn btn-sm btn-outline-secondary" type="button" hidden>Stop sharing</button></div></section>`;
  activeExpectedReleaseAt = order.expectedReleaseAt || null;
  if (activeExpectedReleaseAt) {
    updateSeatingTimer();
    if (seatingTimer === null) seatingTimer = window.setInterval(updateSeatingTimer, 1000);
  } else if (seatingTimer !== null) {
    window.clearInterval(seatingTimer);
    seatingTimer = null;
  }
  startLocationSharing(order);
}

if (document.querySelector("#trackingContent")) {
  loadOrderTracking();
  orderRefreshTimer = window.setInterval(loadOrderTracking, 5000);
}
window.addEventListener("pagehide", () => {
  if (orderRefreshTimer !== null) window.clearInterval(orderRefreshTimer);
  if (seatingTimer !== null) window.clearInterval(seatingTimer);
  stopLocationSharing();
});

async function loadPaymentAmounts() {
  const total = document.querySelector("#paymentTotal");
  if (!total) return;
  const orderId = sessionStorage.getItem("dinein-order-id");
  if (!orderId) {
    total.textContent = "No pending order";
    document.querySelector("#advanceDue").textContent = "—";
    return;
  }
  const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, { credentials: "include" });
  const result = await response.json();
  if (!response.ok) {
    total.textContent = result.message;
    document.querySelector("#advanceDue").textContent = "—";
    return;
  }
  total.textContent = `Rs. ${Number(result.data.totalAmount).toLocaleString()}`;
  const group = result.data.groupOrder;
  document.querySelector("#paymentIntro").textContent = group
    ? "Pay your equal share of the full group total. The order confirms when everyone joins and pays."
    : "Pay 50% of your order total to confirm.";
  document.querySelector("#advanceDue").textContent = group
    ? `Rs. ${Number(group.shareAmount).toLocaleString()} equal share`
    : `Rs. ${Number(result.data.advanceAmount).toLocaleString()}`;
  const invitePanel = document.querySelector("#groupInvitePanel");
  if (group && invitePanel) {
    invitePanel.hidden = false;
    document.querySelector("#groupInviteLink").value = `${location.origin}/pages/group-order.html?code=${encodeURIComponent(group.inviteCode)}`;
    document.querySelector("#openGroupOrder").href = `/pages/group-order.html?code=${encodeURIComponent(group.inviteCode)}`;
    document.querySelector("#groupProgress").textContent = `${group.membersJoined}/${group.requiredMembers} joined · ${group.membersPaid}/${group.requiredMembers} paid`;
    const payButton = document.querySelector("#sandboxPay");
    if (group.mySharePaid) {
      payButton.disabled = true;
      document.querySelector("#paymentStatus").textContent = "Your share is paid. Waiting for the rest of the group.";
    }
  }
}

if (document.querySelector("#paymentTotal")) loadPaymentAmounts();

document.querySelector("#sandboxPay")?.addEventListener("click", async () => {
  const orderId = sessionStorage.getItem("dinein-order-id");
  const status = document.querySelector("#paymentStatus");
  if (!orderId) {
    status.textContent = "No pending order was found.";
    return;
  }
  status.textContent = "Preparing clearly labeled sandbox payment...";
  const initResponse = await fetch("/api/payments/initialize", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderId })
  });
  const initialized = await initResponse.json();
  if (!initResponse.ok) {
    status.textContent = initialized.message;
    return;
  }
  const verifyResponse = await fetch("/api/payments/sandbox/verify", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ transactionReference: initialized.data.payment.transactionReference })
  });
  const verified = await verifyResponse.json();
  if (!verifyResponse.ok) {
    status.textContent = verified.message;
    return;
  }
  localStorage.removeItem("dinein-cart");
  window.dispatchEvent(new CustomEvent("dinein:cart-updated"));
  status.textContent = verified.message;
  if (verified.data.order.status === "CONFIRMED") {
    window.setTimeout(() => window.location.href = `/pages/order-tracking.html?id=${encodeURIComponent(orderId)}`, 900);
  } else if (verified.data.order.groupOrder) {
    document.querySelector("#sandboxPay").disabled = true;
  }
});
