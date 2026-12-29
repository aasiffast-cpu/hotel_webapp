(() => {
  const translations = {
    "Home": "گھر",
    "Discover nearby": "قریبی ریستوران دیکھیں",
    "Reserve a table": "میز ریزرو کریں",
    "Order your way": "اپنے انداز میں آرڈر کریں",
    "Plan your visit": "اپنے دورے کی منصوبہ بندی کریں",
    "Stay in the know": "اپ ڈیٹس سے باخبر رہیں",
    "Track your order": "اپنا آرڈر ٹریک کریں",
    "Biryani & more": "بریانی اور مزید",
    "Burgers & quick bites": "برگر اور فوری کھانے",
    "Fresh from the oven": "تندور سے تازہ",
    "Favorites from the grill": "گرل کے پسندیدہ کھانے",
    "Noodles & more": "نوڈلز اور مزید",
    "Juices & coolers": "جوس اور ٹھنڈے مشروبات",
    "More than a meal": "کھانے سے بڑھ کر",
    "Make dining your own.": "اپنے انداز میں کھانے کا لطف لیں۔",
    "Start exploring": "دریافت شروع کریں",
    "Find your favorite": "اپنی پسند تلاش کریں",
    "Smart Taste Match": "اسمارٹ ٹیسٹ میچ",
    "Discover dishes by cuisine, budget, prep time, or the flavors you love.": "کھانوں کی قسم، بجٹ، تیاری کے وقت یا اپنی پسند کے ذائقوں کے مطابق ڈشز تلاش کریں۔",
    "Find a match": "اپنی پسند تلاش کریں",
    "Celebrate together": "مل کر جشن منائیں",
    "Royal Moments": "رائل لمحات",
    "Plan a birthday, anniversary, or proposal when you reserve a table.": "میز ریزرو کرتے وقت سالگرہ، شادی کی سالگرہ یا پروپوزل کا منصوبہ بنائیں۔",
    "Plan a moment": "ایک خاص لمحہ بنائیں",
    "Your next table awaits": "آپ کی اگلی میز منتظر ہے",
    "Explore restaurants": "ریستوران دیکھیں",
    "Browse places around you, check out their menus, and choose how to dine.": "اپنے آس پاس کے ریستوران دیکھیں، ان کے مینو دیکھیں اور کھانے کا طریقہ منتخب کریں۔",
    "Browse restaurants": "ریستوران دیکھیں",
    "Partner with us": "ہمارے ساتھ شراکت کریں",
    "Dashboard": "ڈیش بورڈ",
    "Overview": "جائزہ",
    "Find restaurants": "ریستوران تلاش کریں",
    "Explore restaurants": "ریستوران دیکھیں",
    "Search food": "کھانا تلاش کریں",
    "My cart": "میری ٹوکری",
    "My orders": "میرے آرڈرز",
    "Reservations": "ریزرویشنز",
    "Support tickets": "سپورٹ ٹکٹس",
    "Support inbox": "سپورٹ ان باکس",
    "Profile": "پروفائل",
    "Logout": "لاگ آؤٹ",
    "Manage menu": "مینو مینج کریں",
    "Tables": "میزیں",
    "Incoming orders": "نئے آرڈرز",
    "Order history": "آرڈر ہسٹری",
    "Payments": "ادائیگیاں",
    "Reports": "رپورٹس",
    "Hotel dashboard": "ہوٹل ڈیش بورڈ",
    "Consumer dashboard": "کسٹمر ڈیش بورڈ",
    "Your dining activity": "آپ کی ڈائننگ سرگرمیاں",
    "Discover a new favorite or continue an active order.": "اپنی پسند کا نیا ریستوران ڈھونڈیں یا جاری آرڈر دیکھیں۔",
    "Your delivery area": "آپ کا ڈیلیوری کا علاقہ",
    "Where should we deliver?": "ہم کہاں ڈیلیور کریں؟",
    "Your saved address appears here when you sign in.": "سائن اِن کرنے پر آپ کا محفوظ پتہ یہاں نظر آئے گا۔",
    "Enter your delivery address": "اپنا ڈیلیوری کا پتہ درج کریں",
    "Use my current location": "میری موجودہ لوکیشن استعمال کریں",
    "GPS is requested only when you tap the location button.": "GPS صرف لوکیشن بٹن دبانے پر مانگا جاتا ہے۔",
    "Delivery pin": "ڈیلیوری پن",
    "Save address": "پتہ محفوظ کریں",
    "Searching addresses…": "پتے تلاش کیے جا رہے ہیں…",
    "Address search is temporarily unavailable.": "پتہ تلاش کرنا عارضی طور پر دستیاب نہیں۔",
    "No matching address found. Try adding your city.": "پتہ نہیں ملا۔ شہر کا نام بھی شامل کریں۔",
    "No usable address result. Try a more specific address.": "درست پتہ نہیں ملا۔ مزید تفصیل کے ساتھ تلاش کریں۔",
    "Choose a valid address from the suggestions.": "تجاویز میں سے درست پتہ منتخب کریں۔",
    "Choose an address before saving.": "محفوظ کرنے سے پہلے پتہ منتخب کریں۔",
    "Saved address loaded from your account.": "آپ کے اکاؤنٹ سے محفوظ پتہ لوڈ ہو گیا۔",
    "Map updated. This address is saved on this device.": "نقشہ اپ ڈیٹ ہو گیا۔ پتہ اس ڈیوائس پر محفوظ ہے۔",
    "Map updated. Saving this delivery address to your account…": "نقشہ اپ ڈیٹ ہو گیا۔ پتہ اکاؤنٹ میں محفوظ ہو رہا ہے…",
    "Map updated, but this browser could not save the address.": "نقشہ اپ ڈیٹ ہو گیا، مگر براؤزر پتہ محفوظ نہیں کر سکا۔",
    "Address saved to your account.": "پتہ آپ کے اکاؤنٹ میں محفوظ ہو گیا۔",
    "Address selected. It will be saved when you create your account.": "پتہ منتخب ہو گیا۔ اکاؤنٹ بناتے وقت محفوظ ہو جائے گا۔",
    "Address saved on this device. Sign in to sync it to your account.": "پتہ اس ڈیوائس پر محفوظ ہے۔ اکاؤنٹ میں منتقل کرنے کے لیے سائن اِن کریں۔",
    "This browser does not support location access.": "یہ براؤزر لوکیشن کی سہولت فراہم نہیں کرتا۔",
    "Location permission was denied. You can enter an address instead.": "لوکیشن کی اجازت نہیں ملی۔ آپ پتہ درج کر سکتے ہیں۔",
    "Could not read your current location. Please try again or enter an address.": "موجودہ لوکیشن حاصل نہیں ہو سکی۔ دوبارہ کوشش کریں یا پتہ درج کریں۔",
    "Your map pin is ready, but the street address could not be looked up.": "نقشے پر پن تیار ہے، مگر گلی کا پتہ معلوم نہیں ہو سکا۔",
    "Reserve a table": "میز ریزرو کریں",
    "Plan your visit": "اپنے دورے کی منصوبہ بندی کریں",
    "Upcoming reservations": "آنے والی ریزرویشنز",
    "Restaurant": "ریستوران",
    "Available table": "دستیاب میز",
    "Select a suitable table": "مناسب میز منتخب کریں",
    "Join the waitlist if no suitable table is available": "مناسب میز نہ ہو تو ویٹ لسٹ میں شامل ہوں",
    "Date and time": "تاریخ اور وقت",
    "Guests": "مہمان",
    "Confirm reservation": "ریزرویشن کی تصدیق کریں",
    "Cancel": "منسوخ کریں",
    "Reminder: your reservation is within the next 24 hours.": "یاد دہانی: آپ کی ریزرویشن اگلے 24 گھنٹوں میں ہے۔",
    "A table became available and your waitlist reservation is confirmed.": "میز دستیاب ہو گئی ہے اور آپ کی ویٹ لسٹ ریزرویشن کنفرم ہے۔",
    "Manage your menu": "اپنا مینو مینج کریں",
    "Add a dish": "ڈش شامل کریں",
    "Food name": "ڈش کا نام",
    "Category": "قسم",
    "Price (Rs.)": "قیمت (روپے)",
    "Prep (min)": "تیاری (منٹ)",
    "Description": "تفصیل",
    "Initial stock": "ابتدائی اسٹاک",
    "Unlimited if blank": "خالی چھوڑیں تو لامحدود",
    "Current dishes": "موجودہ ڈشز",
    "Dish": "ڈش",
    "Price": "قیمت",
    "Prep": "تیاری",
    "Availability": "دستیابی",
    "Stock (blank = unlimited)": "اسٹاک (خالی = لامحدود)",
    "Available": "دستیاب",
    "Unavailable": "دستیاب نہیں",
    "Disable": "بند کریں",
    "Enable": "فعال کریں",
    "Save": "محفوظ کریں",
    "Delete": "حذف کریں",
    "Home delivery": "گھر پر ڈیلیوری",
    "Delivery address": "ڈیلیوری کا پتہ",
    "The restaurant will assign a rider after accepting your order.": "ریستوران آرڈر قبول کرنے کے بعد رائیڈر مقرر کرے گا۔",
    "Delivery tracking": "ڈیلیوری ٹریکنگ",
    "Private rider link": "رائیڈر کا نجی لنک",
    "Customer support inbox": "کسٹمر سپورٹ ان باکس",
    "Support tickets": "سپورٹ ٹکٹس",
    "Help and order issues": "مدد اور آرڈر کے مسائل",
    "Your conversations": "آپ کی گفتگو",
    "Contact support": "سپورٹ سے رابطہ کریں",
    "What do you need help with?": "آپ کو کس بارے میں مدد چاہیے؟",
    "General support": "عمومی مدد",
    "Order dispute": "آرڈر کا تنازع",
    "Order": "آرڈر",
    "Subject": "موضوع",
    "Message": "پیغام",
    "Submit ticket": "ٹکٹ بھیجیں",
    "Reply": "جواب",
    "Send reply": "جواب بھیجیں",
    "Ticket status": "ٹکٹ کی حالت",
    "OPEN": "کھلا",
    "IN PROGRESS": "جاری ہے",
    "RESOLVED": "حل ہو گیا",
    "CLOSED": "بند",
    "Track your order": "اپنا آرڈر ٹریک کریں",
    "Order status": "آرڈر کی حالت",
    "Rider is on the way": "رائیڈر راستے میں ہے",
    "Order delivered": "آرڈر پہنچا دیا گیا",
    "Open rider live location": "رائیڈر کی لائیو لوکیشن دیکھیں",
    "Copy rider link": "رائیڈر لنک کاپی کریں",
    "Rider name": "رائیڈر کا نام",
    "Rider phone": "رائیڈر کا فون",
    "Assign / reassign rider": "رائیڈر مقرر / تبدیل کریں",
    "Copy": "کاپی",
    "English": "English",
    "Urdu": "اردو"
  };
  const originalText = new WeakMap();
  const originalAttributes = new WeakMap();
  let language = "en";

  function getLanguage() {
    try {
      return localStorage.getItem("dinein-language") === "ur" ? "ur" : "en";
    } catch {
      return "en";
    }
  }

  function translateText(node) {
    if (!originalText.has(node)) originalText.set(node, node.nodeValue);
    const original = originalText.get(node);
    const match = original.match(/^(\s*)(.*?)(\s*)$/s);
    const phrase = match[2];
    node.nodeValue = `${match[1]}${language === "ur" ? translations[phrase] || phrase : phrase}${match[3]}`;
  }

  function translateAttributes(element) {
    for (const attribute of ["placeholder", "title", "aria-label"]) {
      if (!element.hasAttribute(attribute)) continue;
      let originals = originalAttributes.get(element);
      if (!originals) {
        originals = {};
        originalAttributes.set(element, originals);
      }
      if (originals[attribute] === undefined) originals[attribute] = element.getAttribute(attribute);
      const original = originals[attribute];
      element.setAttribute(attribute, language === "ur" ? translations[original] || original : original);
    }
  }

  function translateTree(root) {
    if (root.nodeType === Node.TEXT_NODE) {
      if (!root.parentElement?.closest("[data-no-translate]")) translateText(root);
      return;
    }
    if (root.nodeType === Node.ELEMENT_NODE) translateAttributes(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (walker.currentNode.parentElement?.closest("[data-no-translate]")) continue;
      translateText(walker.currentNode);
    }
    if (root.nodeType === Node.ELEMENT_NODE) root.querySelectorAll("*").forEach(translateAttributes);
  }

  function setLanguage(nextLanguage) {
    language = nextLanguage;
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ur" ? "rtl" : "ltr";
    document.body.classList.toggle("lang-ur", language === "ur");
    translateTree(document.body);
    toggle.textContent = language === "ur" ? "English" : "اردو";
    toggle.setAttribute("aria-label", language === "ur" ? "Switch language to English" : "زبان اردو میں تبدیل کریں");
    try {
      localStorage.setItem("dinein-language", language);
    } catch {
      // Language selection still works for the current page if storage is unavailable.
    }
  }

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "btn btn-outline-royal btn-sm ms-2 lang-toggle-btn";
  toggle.dataset.noTranslate = "true";
  toggle.addEventListener("click", () => setLanguage(language === "ur" ? "en" : "ur"));
  const topbarActions = document.querySelector(".dashboard-topbar .topbar-actions");
  const navToggler = document.querySelector(".navbar .navbar-toggler");
  const host = document.querySelector(".navbar, .dashboard-topbar");
  if (topbarActions) {
    toggle.classList.remove("ms-2");
    topbarActions.prepend(toggle);
  } else if (navToggler && navToggler.parentElement) {
    toggle.classList.remove("ms-2");
    toggle.classList.add("me-2");
    navToggler.parentElement.insertBefore(toggle, navToggler);
  } else if (host) {
    host.append(toggle);
  } else {
    toggle.classList.add("position-fixed", "top-0", "end-0", "m-3");
    toggle.style.zIndex = "1050";
    document.body.append(toggle);
  }
  const rtlStyles = document.createElement("style");
  rtlStyles.textContent = "body.lang-ur{direction:rtl;text-align:right}body.lang-ur input,body.lang-ur textarea,body.lang-ur select{direction:rtl;text-align:right}";
  document.head.append(rtlStyles);

  setLanguage(getLanguage());
  new MutationObserver(records => {
    for (const record of records) {
      record.addedNodes.forEach(node => {
        if (node.nodeType === Node.ELEMENT_NODE || node.nodeType === Node.TEXT_NODE) translateTree(node);
      });
    }
  }).observe(document.body, { childList: true, subtree: true });
})();
