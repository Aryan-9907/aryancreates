/* ==========================================================================
   ARYANCREATES — THEME
   Handles the light/dark toggle, remembers the choice in localStorage and
   follows the device preference when the visitor has not chosen manually.
   The first-paint theme is set by a tiny inline script in each page head.
   ========================================================================== */

(function () {
  "use strict";

  const STORAGE_KEY = "aryancreates-theme";
  const root = document.documentElement;
  const toggle = document.querySelector("[data-theme-toggle]");
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  const systemPreference = window.matchMedia("(prefers-color-scheme: dark)");

  const themeColors = {
    light: "#faf9f6",
    dark: "#131118"
  };

  /** Read the theme currently applied to the document. */
  function getTheme() {
    return root.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  /** Keep the button label and pressed state in sync with the theme. */
  function updateToggle(theme) {
    if (!toggle) {
      return;
    }

    const nextTheme = theme === "dark" ? "light" : "dark";
    toggle.setAttribute("aria-pressed", String(theme === "dark"));
    toggle.setAttribute("aria-label", "Switch to " + nextTheme + " theme");
    toggle.setAttribute("title", "Switch to " + nextTheme + " theme");
  }

  /** Apply a theme and optionally save it for future visits. */
  function applyTheme(theme, options) {
    const settings = options || {};

    if (theme !== "light" && theme !== "dark") {
      return;
    }

    if (settings.animate !== false) {
      root.classList.add("theme-switching");
      window.setTimeout(function () {
        root.classList.remove("theme-switching");
      }, 300);
    }

    root.setAttribute("data-theme", theme);

    if (themeColorMeta) {
      themeColorMeta.setAttribute("content", themeColors[theme]);
    }

    updateToggle(theme);

    if (settings.persist !== false) {
      try {
        localStorage.setItem(STORAGE_KEY, theme);
      } catch (error) {
        // Storage can be unavailable in private browsing. The theme still works.
      }
    }
  }

  // Initialise the button for the theme set by the inline head script.
  updateToggle(getTheme());

  if (toggle) {
    toggle.addEventListener("click", function () {
      applyTheme(getTheme() === "dark" ? "light" : "dark");
    });
  }

  // Only follow system changes when the visitor has not made a choice.
  function handleSystemChange(event) {
    let savedTheme = null;

    try {
      savedTheme = localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      savedTheme = null;
    }

    if (!savedTheme) {
      applyTheme(event.matches ? "dark" : "light", { persist: false });
    }
  }

  if (typeof systemPreference.addEventListener === "function") {
    systemPreference.addEventListener("change", handleSystemChange);
  } else if (typeof systemPreference.addListener === "function") {
    // Older Safari support.
    systemPreference.addListener(handleSystemChange);
  }
})();
