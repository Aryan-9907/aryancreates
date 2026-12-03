/* ==========================================================================
   ARYANCREATES — NAVIGATION
   Mobile menu behaviour: open/close, Escape, outside click and resize reset.
   Active-page styling is marked in the HTML with aria-current="page".
   ========================================================================== */

(function () {
  "use strict";

  const menuToggle = document.querySelector(".menu-toggle");
  const navLinks = document.querySelector(".nav-links");

  if (!menuToggle || !navLinks) {
    return;
  }

  function isOpen() {
    return menuToggle.getAttribute("aria-expanded") === "true";
  }

  function openMenu() {
    menuToggle.setAttribute("aria-expanded", "true");
    menuToggle.setAttribute("aria-label", "Close navigation menu");
    navLinks.classList.add("is-open");
  }

  function closeMenu(returnFocus) {
    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.setAttribute("aria-label", "Open navigation menu");
    navLinks.classList.remove("is-open");

    if (returnFocus) {
      menuToggle.focus();
    }
  }

  menuToggle.addEventListener("click", function () {
    if (isOpen()) {
      closeMenu(false);
    } else {
      openMenu();
    }
  });

  // Close after following a link so the next page starts with a clean menu.
  navLinks.querySelectorAll("a").forEach(function (link) {
    link.addEventListener("click", function () {
      closeMenu(false);
    });
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && isOpen()) {
      closeMenu(true);
    }
  });

  document.addEventListener("click", function (event) {
    if (!isOpen()) {
      return;
    }

    const clickedInsideMenu = navLinks.contains(event.target);
    const clickedToggle = menuToggle.contains(event.target);

    if (!clickedInsideMenu && !clickedToggle) {
      closeMenu(false);
    }
  });

  // The desktop layout does not use the mobile panel.
  window.addEventListener("resize", function () {
    if (window.innerWidth > 980 && isOpen()) {
      closeMenu(false);
    }
  });
})();
