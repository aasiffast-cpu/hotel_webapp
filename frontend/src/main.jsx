import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import homeTemplate from "./page-templates/home.html?raw";

const pageTemplates = import.meta.glob("../pages/*.html", {
  eager: true,
  import: "default",
  query: "?raw"
});

const booleanAttributes = new Set([
  "allowfullscreen", "async", "autofocus", "autoplay", "checked", "controls", "default",
  "defer", "disabled", "formnovalidate", "hidden", "ismap", "itemscope", "loop",
  "multiple", "muted", "nomodule", "novalidate", "open", "readonly", "required",
  "reversed", "selected"
]);

const attributeNames = {
  acceptcharset: "acceptCharset",
  accesskey: "accessKey",
  autocomplete: "autoComplete",
  autofocus: "autoFocus",
  cellpadding: "cellPadding",
  cellspacing: "cellSpacing",
  class: "className",
  colspan: "colSpan",
  contenteditable: "contentEditable",
  crossorigin: "crossOrigin",
  enctype: "encType",
  for: "htmlFor",
  formnovalidate: "formNoValidate",
  maxlength: "maxLength",
  minlength: "minLength",
  novalidate: "noValidate",
  readonly: "readOnly",
  rowspan: "rowSpan",
  srcset: "srcSet",
  tabindex: "tabIndex"
};

function toStyleObject(element) {
  const styles = {};
  for (const property of element.style) {
    const key = property.startsWith("--")
      ? property
      : property.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
    styles[key] = element.style.getPropertyValue(property).trim();
  }
  return styles;
}

function toReactNode(node, key) {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue;
  if (node.nodeType !== Node.ELEMENT_NODE) return null;

  const tagName = node.tagName.toLowerCase();
  if (tagName === "script") return null;

  const props = { key };
  for (const attribute of node.attributes) {
    const name = attribute.name.toLowerCase();
    if (name.startsWith("on") || name === "selected") continue;
    if (name === "style") {
      props.style = toStyleObject(node);
      continue;
    }

    const propName = attributeNames[name] || attribute.name;
    if (name === "value" && tagName === "input") {
      props.defaultValue = attribute.value;
    } else if (name === "checked" && tagName === "input") {
      props.defaultChecked = true;
    } else if (booleanAttributes.has(name)) {
      props[propName] = true;
    } else {
      props[propName] = attribute.value;
    }
  }

  if (tagName === "textarea") {
    props.defaultValue = node.value || node.textContent;
    return React.createElement(tagName, props);
  }

  if (tagName === "select") {
    const selected = Array.from(node.options).filter(option => option.selected).map(option => option.value);
    if (node.multiple) props.defaultValue = selected;
    else if (selected.length) props.defaultValue = selected[0];
  }

  const children = Array.from(node.childNodes).map((child, index) => toReactNode(child, `${key}.${index}`));
  return React.createElement(tagName, props, ...children);
}

function PageRenderer({ source }) {
  const [scriptError, setScriptError] = useState("");
  const parsedPage = useMemo(() => new DOMParser().parseFromString(source, "text/html"), [source]);
  const content = useMemo(
    () => Array.from(parsedPage.body.childNodes).map((node, index) => toReactNode(node, `page.${index}`)),
    [parsedPage]
  );

  useEffect(() => {
    const previousTitle = document.title;
    const previousLanguage = document.documentElement.lang;
    const previousDirection = document.documentElement.dir;
    const previousBodyAttributes = Array.from(document.body.attributes)
      .map(attribute => [attribute.name, attribute.value]);
    const addedScripts = [];
    const addedStylesheets = [];
    let active = true;

    document.title = parsedPage.title || "Dineora";
    document.documentElement.lang = parsedPage.documentElement.lang || "en";
    document.documentElement.dir = parsedPage.documentElement.dir || "ltr";
    for (const attribute of Array.from(document.body.attributes)) {
      document.body.removeAttribute(attribute.name);
    }
    for (const attribute of parsedPage.body.attributes) {
      document.body.setAttribute(attribute.name, attribute.value);
    }

    const existingStylesheets = new Set(
      Array.from(document.head.querySelectorAll('link[rel="stylesheet"]')).map(link => link.href)
    );
    for (const original of parsedPage.head.querySelectorAll('link[rel="stylesheet"][href]')) {
      const stylesheetUrl = new URL(original.getAttribute("href"), window.location.href).href;
      if (existingStylesheets.has(stylesheetUrl)) continue;
      const stylesheet = document.createElement("link");
      stylesheet.rel = "stylesheet";
      stylesheet.href = stylesheetUrl;
      document.head.append(stylesheet);
      addedStylesheets.push(stylesheet);
      existingStylesheets.add(stylesheetUrl);
    }

    async function loadPageScripts() {
      for (const original of parsedPage.body.querySelectorAll("script")) {
        if (!active) return;
        const sourceUrl = original.getAttribute("src");
        if (sourceUrl?.includes("bootstrap.bundle.min.js") &&
            document.querySelector("script[data-global-bootstrap]")) continue;

        const script = document.createElement("script");
        for (const attribute of original.attributes) {
          if (attribute.name === "src" || attribute.name === "async" || attribute.name === "defer") continue;
          script.setAttribute(attribute.name, attribute.value);
        }
        addedScripts.push(script);

        if (sourceUrl) {
          script.async = false;
          script.src = sourceUrl;
          await new Promise((resolve, reject) => {
            script.addEventListener("load", resolve, { once: true });
            script.addEventListener("error", () => reject(new Error(`Unable to load page script: ${sourceUrl}`)), { once: true });
            document.body.append(script);
          });
        } else {
          script.textContent = original.textContent;
          document.body.append(script);
        }
      }
    }

    loadPageScripts().catch(error => {
      if (active) setScriptError(error.message);
    });

    const cleanups = [];
    document.querySelectorAll(".navbar-toggler[data-bs-target]").forEach(toggler => {
      const targetSelector = toggler.getAttribute("data-bs-target");
      const target = targetSelector ? document.querySelector(targetSelector) : null;
      if (!target) return;

      // Handle toggle directly so mobile menu works reliably inside React SPA without double-toggling.
      toggler.removeAttribute("data-bs-toggle");
      const onToggle = event => {
        event.preventDefault();
        const isOpen = target.classList.toggle("show");
        toggler.setAttribute("aria-expanded", String(isOpen));
      };
      const onLinkClick = () => {
        if (window.innerWidth < 992 && target.classList.contains("show")) {
          target.classList.remove("show");
          toggler.setAttribute("aria-expanded", "false");
        }
      };
      const onEscape = event => {
        if (event.key === "Escape" && target.classList.contains("show")) {
          target.classList.remove("show");
          toggler.setAttribute("aria-expanded", "false");
        }
      };
      toggler.addEventListener("click", onToggle);
      target.querySelectorAll("a").forEach(link => link.addEventListener("click", onLinkClick));
      document.addEventListener("keydown", onEscape);
      cleanups.push(() => {
        toggler.removeEventListener("click", onToggle);
        target.querySelectorAll("a").forEach(link => link.removeEventListener("click", onLinkClick));
        document.removeEventListener("keydown", onEscape);
      });
    });

    return () => {
      active = false;
      for (const cleanup of cleanups) cleanup();
      for (const script of addedScripts) script.remove();
      for (const stylesheet of addedStylesheets) stylesheet.remove();
      for (const attribute of Array.from(document.body.attributes)) {
        document.body.removeAttribute(attribute.name);
      }
      for (const [name, value] of previousBodyAttributes) {
        document.body.setAttribute(name, value);
      }
      document.title = previousTitle;
      document.documentElement.lang = previousLanguage;
      document.documentElement.dir = previousDirection;
    };
  }, [parsedPage]);

  return (
    <>
      {scriptError && <div className="alert alert-warning m-3" role="alert">{scriptError}</div>}
      {content}
    </>
  );
}

function App() {
  const pathname = window.location.pathname;
  const pageName = pathname.startsWith("/pages/") ? pathname.slice("/pages/".length) : "";
  const templateKey = `../pages/${pageName}`;
  const source = pathname === "/" || pathname === "/index.html"
    ? homeTemplate
    : pageTemplates[templateKey];

  if (!source) {
    return (
      <main className="container py-5">
        <h1>Page not found</h1>
        <a href="/">Return to Dineora</a>
      </main>
    );
  }

  return <PageRenderer source={source} />;
}

createRoot(document.getElementById("root")).render(<App />);
