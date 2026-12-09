// ==UserScript==
// @name         Suno Local UI Tweak Auto Loader
// @namespace    suno-local-ui-tweaks
// @version      41.0
// @description  Automatically executes the Suno UI tweak stored by the existing local-file loader after every Suno page load.
// @match        https://suno.com/*
// @match        https://www.suno.com/*
// @run-at       document-idle
// @grant        none
// @inject-into  page
// ==/UserScript==

(() => {
  "use strict";

  const AUTO_GUARD = "__sunoLocalAutoLoaderV41";
  if (window[AUTO_GUARD]) return;
  window[AUTO_GUARD] = true;

  // Persistent local loader for the main Suno enhancement script.
  // The selected source file is stored in suno.com's localStorage.
  const CODE_KEY = "__suno_local_script_code_v1";
  const META_KEY = "__suno_local_script_meta_v1";
  const BUTTON_ID = "suno-local-script-delete-button";
  const OBSERVER_KEY = "__sunoLocalLoaderUiObserver";
  const NAV_GROUP = 'div.flex.flex-col.gap-px.px-3';
  const SIDEBAR = '[class~="group/sidebar"],aside,nav,[data-sidebar]';
  const normalizeLabel = value => String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
  const labelOf = el => normalizeLabel(el?.querySelector(".hxc-btn-label")?.textContent || el?.textContent);

  function findSidebarAnchor() {
    // Home is a confirmed, stable anchor in the December 2026 layout.
    const homes = [...document.querySelectorAll('a[href="/discover"],a[href="/home"],a[href="/"]')]
      .filter(el => labelOf(el) === "home");
    const home = homes.find(el => el.parentElement?.matches(NAV_GROUP) && el.getClientRects().length) ||
      homes.find(el => el.closest(SIDEBAR) && el.getClientRects().length) ||
      homes.find(el => el.parentElement?.matches(NAV_GROUP)) ||
      homes.find(el => el.closest(SIDEBAR)) || null;
    const sidebar = home?.closest('[class~="group/sidebar"],[data-sidebar],aside') || home?.closest('nav');
    const candidates = [...(sidebar || document).querySelectorAll('a,button')]
      .filter(el => el.id !== BUTTON_ID && (sidebar || el.parentElement?.matches(NAV_GROUP) || el.closest(SIDEBAR)));
    const pick = predicate => candidates.find(el => predicate(el) && el.getClientRects().length) || null;

    // Suno now displays "Earn credits" rather than "Earn Credits".
    const earn = pick(el => labelOf(el) === "earn credits" ||
      normalizeLabel(el.getAttribute("aria-label")) === "earn credits" ||
      el.getAttribute("href") === "/listen-and-rank");
    if (earn) return earn;

    // If Earn credits is absent, use another native navigation item rather than
    // assuming that the previous sibling of Labs is a button.
    return pick(el => el.getAttribute("href") === "/labs") ||
      pick(el => el.getAttribute("href") === "/notifications") || home;
  }

  function stopUiObserver() {
    window[OBSERVER_KEY]?.disconnect?.();
    delete window[OBSERVER_KEY];

    // Remove listeners left by older loader versions.
    const oldReposition = window.__sunoLocalLoaderReposition;
    if (oldReposition) {
      window.removeEventListener("resize", oldReposition);
      window.removeEventListener("scroll", oldReposition, true);
      delete window.__sunoLocalLoaderReposition;
    }
  }

  function deleteStoredScript(button) {
    localStorage.removeItem(CODE_KEY);
    localStorage.removeItem(META_KEY);
    stopUiObserver();
    button.remove();
    console.log("[Suno Local Loader] Stored script deleted.");
  }

  function syncDeleteButtonStyle(button, anchor) {
    // Navigation alignment is set on the nested content, not just the button.
    if (button.className !== anchor.className) button.className = anchor.className;

    const nativeContent = anchor.querySelector(".hxc-btn-content");
    const content = button.querySelector(".hxc-btn-content");
    if (!content) return;

    const syncClass = (target, source, fallback) => {
      if (!target) return;
      const classes = source?.getAttribute("class") || fallback;
      if (target.getAttribute("class") !== classes) target.setAttribute("class", classes);
    };

    syncClass(content, nativeContent, "hxc-btn-content justify-start");
    syncClass(content.querySelector("svg"),
      nativeContent?.querySelector("svg.hxc-btn-icon,svg"), "hxc-btn-icon");
    syncClass(content.querySelector('[data-suno-local-loader-label]'),
      nativeContent?.querySelector(".hxc-btn-label"),
      "hxc-btn-label overflow-hidden whitespace-nowrap transition-opacity duration-200 group-data-[show-content=false]/sidebar:opacity-0");
  }

  function createDeleteButton(anchor) {
    // Remove a button created by an older loader version, including the former
    // fixed-position body control.
    document.getElementById(BUTTON_ID)?.remove();

    const button = document.createElement("button");
    button.id = BUTTON_ID;
    button.type = "button";
    button.title = "Remove UI Tweak";
    button.setAttribute("aria-label", button.title);
    button.setAttribute("data-inactive", "");
    button.dataset.sunoLocalLoaderControl = "delete";
    button.dataset.sunoLocalLoaderVersion = "41";

    // Reuse Suno's own navigation classes so the control follows the sidebar
    // width, colors, hover effect and collapsed-state behavior automatically.
    button.className = anchor.className;

    button.innerHTML = `
      <span aria-hidden="true" class="hxc-btn-overlay-slot hxc-btn-border"></span>
      <span class="hxc-btn-content justify-start">
        <svg xmlns="http://www.w3.org/2000/svg"
             width="1em"
             height="1em"
             viewBox="0 0 24 24"
             fill="currentColor"
             class="hxc-btn-icon"
             aria-hidden="true">
          <path d="M9 3h6l1 2h4v2h-1.1l-1 13H6.1l-1-13H4V5h4l1-2Zm-1.9 4 .85 11h8.1l.85-11H7.1ZM9 9h2v7H9V9Zm4 0h2v7h-2V9Z"></path>
        </svg>
        <span data-suno-local-loader-label class="hxc-btn-label overflow-hidden whitespace-nowrap transition-opacity duration-200 group-data-[show-content=false]/sidebar:opacity-0">
          Remove UI Tweak
        </span>
      </span>`;

    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      deleteStoredScript(button);
    }, true);

    return button;
  }

  function mountDeleteButton() {
    if (!localStorage.getItem(CODE_KEY)) {
      document.getElementById(BUTTON_ID)?.remove();
      return false;
    }

    const anchor = findSidebarAnchor();
    const targetGroup = anchor?.parentElement;
    if (!anchor || !targetGroup) return false;

    let button = document.getElementById(BUTTON_ID);

    // Recreate controls from older versions or controls that React moved into a
    // different parent. A fresh button also guarantees the current Suno classes.
    if (!button || button.parentElement !== targetGroup || button.dataset.sunoLocalLoaderVersion !== "41") {
      button?.remove();
      button = createDeleteButton(anchor);
      targetGroup.insertBefore(button, anchor);
    } else if (button.nextElementSibling !== anchor) {
      targetGroup.insertBefore(button, anchor);
    }

    // Match the native button, content alignment, icon size and label classes.
    syncDeleteButtonStyle(button, anchor);

    return true;
  }

  function startUiObserver() {
    stopUiObserver();
    let pending = false;

    const scheduleMount = () => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        if (window[OBSERVER_KEY] === observer) mountDeleteButton();
      });
    };

    // Suno rebuilds parts of the sidebar with React. Reinsert the control after
    // navigation and layout changes without polling continuously.
    const observer = new MutationObserver(scheduleMount);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true
    });

    window[OBSERVER_KEY] = observer;
    scheduleMount();
  }

  function executeScript(code, fileName = "suno-local-script.txt") {
    mountDeleteButton();
    startUiObserver();

    const safeName = String(fileName).replace(/[^a-z0-9._-]+/gi, "-");
    new Function(`${code}\n//# sourceURL=${safeName}`)();
    console.log(`[Suno Local Loader] Executed: ${safeName}`);
  }

  function chooseLocalFile() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".txt,.js,text/plain,text/javascript,application/javascript";
    input.hidden = true;

    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return;

      try {
        const code = (await file.text())
          .replace(/^\s*javascript:/i, "")
          .trim();

        if (!code) throw new Error("The selected file is empty.");

        localStorage.setItem(CODE_KEY, code);
        localStorage.setItem(META_KEY, JSON.stringify({
          name: file.name,
          size: file.size,
          savedAt: new Date().toISOString()
        }));

        executeScript(code, file.name);
      } catch (error) {
        console.error("[Suno Local Loader] The file could not be loaded.", error);
        alert(`Could not load file:\n${error}`);
      }
    });

    document.documentElement.appendChild(input);
    input.click();
  }

  try {
    const code = localStorage.getItem(CODE_KEY);
    const metadata = JSON.parse(localStorage.getItem(META_KEY) || "{}");

    if (code) executeScript(code, metadata.name);
    else console.info("[Suno Local Auto Loader] No stored UI-tweak script found. Run the existing loader bookmarklet once and select the current Suno Tweaks TXT file.");
  } catch (error) {
    console.error("[Suno Local Loader] Loader error.", error);
    alert(`Suno loader error:\n${error}`);
  }
})();
