(() => {
  const storageKey = "dinein-delivery-location";
  const profileRoles = new Set(["CONSUMER"]);
  const mapStyleUrl = "https://tiles.openfreemap.org/styles/liberty";
  let profilePromise;
  let selectedLocation = null;
  let saveQueue = Promise.resolve();

  function isValidLocation(location) {
    return location &&
      typeof location.address === "string" &&
      Number.isFinite(Number(location.latitude)) &&
      Number(location.latitude) >= -90 &&
      Number(location.latitude) <= 90 &&
      Number.isFinite(Number(location.longitude)) &&
      Number(location.longitude) >= -180 &&
      Number(location.longitude) <= 180;
  }

  function readStoredLocation() {
    try {
      const location = JSON.parse(localStorage.getItem(storageKey) || "null");
      return isValidLocation(location) ? location : null;
    } catch (error) {
      console.error("Could not read the saved delivery location.", error);
      return null;
    }
  }

  function storeLocation(location) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(location));
      return true;
    } catch (error) {
      console.error("Could not save the delivery location on this device.", error);
      return false;
    }
  }

  async function getProfile() {
    if (!profilePromise) {
      profilePromise = fetch("/api/auth/profile", { credentials: "include" })
        .then(async response => {
          if (response.status === 401) return null;
          const result = await response.json();
          if (!response.ok || !result.success) throw new Error(result.message || "Could not load your saved address.");
          return result.data.user;
        });
    }
    return profilePromise;
  }

  function addressFromFeature(feature) {
    const properties = feature.properties || {};
    const city = properties.city || properties.town || properties.village || properties.municipality || "";
    const address = [
      properties.housenumber,
      properties.street,
      properties.name,
      properties.suburb,
      properties.district,
      city,
      properties.state,
      properties.postcode,
      properties.country
    ].filter((part, index, parts) => part && parts.indexOf(part) === index).join(", ");
    const [longitude, latitude] = feature.geometry.coordinates;
    return {
      address: address || city || "Selected map location",
      city,
      latitude: Number(latitude),
      longitude: Number(longitude)
    };
  }

  function setStatus(root, message, isError = false) {
    const status = root.querySelector("[data-location-status]");
    status.textContent = message;
    status.classList.toggle("is-error", isError);
  }

  function updateHiddenFields(root, location) {
    root.querySelector("[data-location-latitude]").value = location ? String(location.latitude) : "";
    root.querySelector("[data-location-longitude]").value = location ? String(location.longitude) : "";
    root.querySelector("[data-location-city-input]").value = location?.city || "";
  }

  function updateMap(root, state, location) {
    const panel = root.querySelector("[data-location-map-panel]");
    const mapElement = root.querySelector("[data-location-map]");
    panel.hidden = !location;
    if (!location) return;

    if (!window.maplibregl) {
      setStatus(root, "The map library did not load. Check your connection and reload.", true);
      return false;
    }

    const position = [Number(location.longitude), Number(location.latitude)];
    if (!state.map) {
      state.map = new window.maplibregl.Map({
        container: mapElement,
        style: mapStyleUrl,
        center: position,
        zoom: 15,
        attributionControl: { compact: true }
      });
      state.map.scrollZoom.disable();
      state.map.once("load", () => {
        mapElement.querySelector(".maplibregl-ctrl-attrib-button")?.click();
      });
      state.map.on("error", event => {
        console.error("Could not load the address map.", event.error || event);
        setStatus(root, "Map tiles could not be loaded. Your address is still saved.", true);
      });
      state.marker = new window.maplibregl.Marker({ color: "#B99A63" })
        .setLngLat(position)
        .addTo(state.map);
    } else {
      state.map.jumpTo({ center: position, zoom: 15 });
      state.marker.setLngLat(position);
    }

    window.setTimeout(() => state.map.resize(), 100);
    root.querySelector("[data-location-map-address]").textContent = location.address;
    root.querySelector("[data-location-map-city]").textContent = location.city || "Delivery point";
    return true;
  }

  async function saveToAccount(root, state, location) {
    if (!state.user || !profileRoles.has(state.user.role)) return;
    const response = await fetch("/api/auth/profile", {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: state.user.name,
        phone: state.user.phone,
        deliveryAddress: location.address,
        deliveryLocation: {
          latitude: location.latitude,
          longitude: location.longitude,
          city: location.city || ""
        }
      })
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.message || "Could not save your address.");
    state.user = result.data.user;
    setStatus(root, "Address saved to your account.");
  }

  function commitLocation(root, state, location, { persist = true, fromAccount = false } = {}) {
    if (!isValidLocation(location)) {
      setStatus(root, "Choose a valid address from the suggestions.", true);
      return;
    }
    selectedLocation = {
      address: location.address,
      city: location.city || "",
      latitude: Number(location.latitude),
      longitude: Number(location.longitude)
    };
    state.selected = selectedLocation;
    root.querySelector("[data-location-address]").value = selectedLocation.address;
    root.querySelector("[data-location-suggestions]").hidden = true;
    updateHiddenFields(root, selectedLocation);
    const mapReady = updateMap(root, state, selectedLocation);
    const stored = storeLocation(selectedLocation);
    if (mapReady) {
      const isAccountLocation = state.user && profileRoles.has(state.user.role);
      setStatus(root, fromAccount
        ? "Saved address loaded from your account."
        : isAccountLocation && persist
          ? "Map updated. Saving this delivery address to your account…"
          : stored
            ? "Map updated. This address is saved on this device."
            : "Map updated, but this browser could not save the address.",
      !stored && !isAccountLocation);
    }
    window.dispatchEvent(new CustomEvent("dinein:locationchange", { detail: { ...selectedLocation } }));

    if (persist && state.user && profileRoles.has(state.user.role)) {
      const locationToSave = { ...selectedLocation };
      saveQueue = saveQueue
        .then(() => saveToAccount(root, state, locationToSave))
        .catch(error => {
          setStatus(root, error.message || "Could not save your address.", true);
          console.error("Could not save the delivery address to the account.", error);
        });
    }
  }

  async function searchAddresses(root, state, query) {
    if (state.searchController) state.searchController.abort();
    state.searchController = new AbortController();
    const response = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=5&lang=en`,
      { signal: state.searchController.signal }
    );
    if (!response.ok) throw new Error("Address search is temporarily unavailable.");
    const result = await response.json();
    const suggestions = root.querySelector("[data-location-suggestions]");
    suggestions.replaceChildren();

    if (!result.features?.length) {
      suggestions.hidden = true;
      setStatus(root, "No matching address found. Try adding your city.");
      return;
    }

    for (const feature of result.features) {
      const location = addressFromFeature(feature);
      if (!isValidLocation(location)) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "location-suggestion";
      button.setAttribute("role", "option");
      const icon = document.createElement("i");
      icon.className = "bi bi-geo-alt";
      const copy = document.createElement("span");
      const title = document.createElement("strong");
      title.textContent = location.address;
      const subtitle = document.createElement("small");
      subtitle.textContent = location.city || "Map location";
      copy.append(title, subtitle);
      button.append(icon, copy);
      button.addEventListener("click", () => commitLocation(root, state, location));
      suggestions.append(button);
    }

    suggestions.hidden = suggestions.childElementCount === 0;
    setStatus(root, suggestions.hidden ? "No usable address result. Try a more specific address." : "");
  }

  async function useCurrentLocation(root, state, button) {
    if (!navigator.geolocation) {
      setStatus(root, "This browser does not support location access.", true);
      return;
    }
    button.disabled = true;
    setStatus(root, "Waiting for your location permission…");
    navigator.geolocation.getCurrentPosition(async position => {
      const { latitude, longitude } = position.coords;
      let location = {
        address: "Current location",
        city: "",
        latitude,
        longitude
      };
      let addressLookupFailed = false;
      try {
        const response = await fetch(
          `https://photon.komoot.io/reverse?lon=${encodeURIComponent(longitude)}&lat=${encodeURIComponent(latitude)}&lang=en`
        );
        if (!response.ok) throw new Error("Reverse address lookup failed.");
        const result = await response.json();
        if (result.features?.[0]) location = addressFromFeature(result.features[0]);
      } catch (error) {
        addressLookupFailed = true;
        console.error("Could not look up the current location address.", error);
      }
      commitLocation(root, state, location);
      if (addressLookupFailed) {
        setStatus(root, "Your map pin is ready, but the street address could not be looked up.", true);
      }
      button.disabled = false;
    }, error => {
      const message = error.code === 1
        ? "Location permission was denied. You can enter an address instead."
        : "Could not read your current location. Please try again or enter an address.";
      setStatus(root, message, true);
      button.disabled = false;
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
  }

  function renderPicker(root, context) {
    const compact = context === "home" || context === "hotels";
    const id = {
      home: "cityInput",
      hotels: "cityFilter",
      checkout: "deliveryAddress",
      profile: "deliveryAddressInput",
      dashboard: "consumerDeliveryAddress"
    }[context] || `deliveryAddress-${Math.random().toString(36).slice(2)}`;
    root.classList.add("location-picker", compact ? "location-picker-compact" : "location-picker-card");
    root.innerHTML = `
      <label class="${compact ? "visually-hidden" : "location-label"}" for="${id}">Delivery address</label>
      <div class="location-input-row">
        <i class="bi bi-geo-alt-fill" aria-hidden="true"></i>
        <input id="${id}" class="location-address-input" data-location-address name="deliveryAddress" type="text"
          autocomplete="street-address" placeholder="Enter your delivery address" aria-autocomplete="list" aria-controls="${id}-suggestions">
        <button class="location-current-button" type="button" data-use-current-location aria-label="Use my current location" title="Use my current location">
          <i class="bi bi-crosshair" aria-hidden="true"></i>
        </button>
      </div>
      <div id="${id}-suggestions" class="location-suggestions" data-location-suggestions role="listbox" hidden></div>
      <p class="location-helper">GPS is requested only when you tap the location button.</p>
      <div class="location-map-panel" data-location-map-panel hidden>
        <div class="location-map-heading">
          <div><strong data-location-map-address></strong><small data-location-map-city></small></div>
          <span class="location-map-badge">Delivery pin</span>
        </div>
        <div class="location-map" data-location-map role="img" aria-label="Map showing your selected delivery address"></div>
        <div class="location-map-footer"><button class="location-save-button" type="button" data-save-location>Save address</button></div>
      </div>
      <input type="hidden" name="deliveryLatitude" data-location-latitude>
      <input type="hidden" name="deliveryLongitude" data-location-longitude>
      <input type="hidden" name="deliveryCity" data-location-city-input>
      <p class="location-status" data-location-status role="status" aria-live="polite"></p>`;
  }

  function renderCityInput(root, context) {
    const id = context === "home" ? "cityInput" : "cityFilter";
    root.classList.add("search-field");
    root.innerHTML = `
      <i class="bi bi-geo-alt" aria-hidden="true"></i>
      <label class="visually-hidden" for="${id}">City</label>
      <input id="${id}" type="text" placeholder="${context === "home" ? "City or area" : "Filter by city"}" autocomplete="address-level2">`;
    if (context === "hotels") {
      root.querySelector("input").value = new URLSearchParams(window.location.search).get("city") || "";
    }
  }

  async function initializePicker(root) {
    const context = root.dataset.locationPicker;
    const state = { context, map: null, marker: null, selected: null, user: null, timer: null, searchController: null };
    if (context === "home" || context === "hotels") {
      try {
        state.user = await getProfile();
      } catch (error) {
        console.error("Could not verify the account for the delivery map.", error);
        renderCityInput(root, context);
        return;
      }
      if (!state.user || !profileRoles.has(state.user.role)) {
        renderCityInput(root, context);
        return;
      }
    }
    renderPicker(root, context);
    const addressInput = root.querySelector("[data-location-address]");
    const suggestions = root.querySelector("[data-location-suggestions]");
    const currentButton = root.querySelector("[data-use-current-location]");

    addressInput.addEventListener("input", () => {
      state.selected = null;
      selectedLocation = null;
      updateHiddenFields(root, null);
      root.querySelector("[data-location-map-panel]").hidden = true;
      window.clearTimeout(state.timer);
      const query = addressInput.value.trim();
      if (query.length < 3) {
        suggestions.hidden = true;
        return;
      }
      setStatus(root, "Searching addresses…");
      state.timer = window.setTimeout(() => {
        searchAddresses(root, state, query).catch(error => {
          if (error.name === "AbortError") return;
          setStatus(root, error.message || "Address search failed.", true);
          console.error("Address search failed.", error);
        });
      }, 500);
    });

    addressInput.addEventListener("keydown", event => {
      if (event.key === "Escape") suggestions.hidden = true;
      if (event.key === "Enter" && !suggestions.hidden) {
        event.preventDefault();
        suggestions.querySelector("button")?.click();
      }
    });

    currentButton.addEventListener("click", () => useCurrentLocation(root, state, currentButton));
    root.querySelector("[data-save-location]").addEventListener("click", async () => {
      if (!state.selected) {
        setStatus(root, "Choose an address before saving.", true);
        return;
      }
      if (state.user && profileRoles.has(state.user.role)) {
        try {
          await saveToAccount(root, state, state.selected);
        } catch (error) {
          setStatus(root, error.message || "Could not save your address.", true);
          console.error("Could not save the delivery address to the account.", error);
        }
      } else {
        storeLocation(state.selected);
        setStatus(root, "Address saved on this device. Sign in to sync it to your account.");
      }
    });

    const storedLocation = readStoredLocation();
    if (!state.user) {
      try {
        state.user = await getProfile();
      } catch (error) {
        setStatus(root, error.message, true);
        console.error("Could not load the saved delivery address.", error);
      }
    }

    const accountLocation = state.user?.deliveryLocation && state.user.deliveryAddress
      ? { ...state.user.deliveryLocation, address: state.user.deliveryAddress }
      : null;
    const initialLocation = accountLocation || storedLocation;
    if (initialLocation && isValidLocation(initialLocation)) {
      commitLocation(root, state, initialLocation, {
        persist: Boolean(state.user && !accountLocation),
        fromAccount: Boolean(accountLocation)
      });
      if (state.user && !accountLocation && profileRoles.has(state.user.role)) {
        setStatus(root, "Saved device address found. Syncing it to your account…");
      }
    }
  }

  window.DineInLocation = {
    getSelectedLocation: () => selectedLocation
  };

  document.querySelectorAll("[data-location-picker]").forEach(root => {
    initializePicker(root).catch(error => {
      setStatus(root, error.message || "Could not initialize the location picker.", true);
      console.error("Could not initialize the location picker.", error);
    });
  });
})();
