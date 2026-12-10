(() => {
  const cartLinks = [...document.querySelectorAll('a[href="/pages/cart.html"]')];
  if (!cartLinks.length) return;

  const toast = document.createElement("div");
  toast.className = "cart-notification-toast";
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");
  document.body.append(toast);

  let audioContext;
  let toastTimer;

  function getCartCount() {
    try {
      const cart = JSON.parse(localStorage.getItem("dinein-cart") || '{"items":[]}');
      if (!Array.isArray(cart.items)) return 0;
      return cart.items.reduce((total, item) => {
        const quantity = Number(item.quantity);
        return total + (Number.isSafeInteger(quantity) && quantity > 0 ? quantity : 0);
      }, 0);
    } catch {
      return 0;
    }
  }

  function updateCartBadges() {
    const count = getCartCount();
    cartLinks.forEach(link => {
      link.dataset.cartLabel ||= link.textContent.trim().replace(/\s+/g, " ");
      let badge = link.querySelector(".cart-count-badge");
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "cart-count-badge";
        link.append(badge);
      }
      badge.textContent = count > 99 ? "99+" : String(count);
      badge.hidden = count === 0;
      link.setAttribute("aria-label", count ? `${link.dataset.cartLabel}, ${count} ${count === 1 ? "item" : "items"}` : link.dataset.cartLabel);
      link.title = count ? `${count} ${count === 1 ? "item" : "items"} in your cart` : "Your cart";
    });
  }

  function playNotificationTone() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;

    try {
      audioContext ||= new AudioContext();
      const play = () => {
        const start = audioContext.currentTime;
        [880, 1174].forEach((frequency, index) => {
          const oscillator = audioContext.createOscillator();
          const gain = audioContext.createGain();
          const noteStart = start + index * 0.13;
          oscillator.type = "sine";
          oscillator.frequency.value = frequency;
          gain.gain.setValueAtTime(0.0001, noteStart);
          gain.gain.exponentialRampToValueAtTime(0.12, noteStart + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.2);
          oscillator.connect(gain);
          gain.connect(audioContext.destination);
          oscillator.start(noteStart);
          oscillator.stop(noteStart + 0.21);
        });
      };

      if (audioContext.state === "suspended") audioContext.resume().then(play).catch(() => {});
      else play();
    } catch (error) {
      console.warn("Cart notification sound could not be played.", error);
    }
  }

  function showAddedToast() {
    const count = getCartCount();
    toast.textContent = `Added to cart · ${count} ${count === 1 ? "item" : "items"}`;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 2400);
    playNotificationTone();
  }

  updateCartBadges();
  window.addEventListener("storage", event => {
    if (event.key === "dinein-cart") updateCartBadges();
  });
  window.addEventListener("dinein:cart-updated", event => {
    updateCartBadges();
    if (event.detail?.added) showAddedToast();
  });
})();
