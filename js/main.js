/* ==========================================================================
   ARYANCREATES — PAGE BEHAVIOUR
   1. Copyright year
   2. Scroll reveal
   3. Project filters
   4. Offline screen
   5. Service worker registration
   6. Contact form (email draft)
   ========================================================================== */

(function () {
  "use strict";

  /* ------------------------------------------------------------------------
     1. Copyright year
     ------------------------------------------------------------------------ */

  document.querySelectorAll("[data-year]").forEach(function (element) {
    element.textContent = String(new Date().getFullYear());
  });

  /* ------------------------------------------------------------------------
     2. Scroll reveal
     Elements are only hidden when JavaScript is available (see animations.css).
     ------------------------------------------------------------------------ */

  const revealElements = document.querySelectorAll(".reveal");

  if ("IntersectionObserver" in window) {
    const revealObserver = new IntersectionObserver(
      function (entries, observer) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      {
        rootMargin: "0px 0px -8% 0px",
        threshold: 0.08
      }
    );

    revealElements.forEach(function (element) {
      revealObserver.observe(element);
    });
  } else {
    revealElements.forEach(function (element) {
      element.classList.add("is-visible");
    });
  }

  /* ------------------------------------------------------------------------
     3. Project filters
     Filters are progressive enhancement: without JavaScript every card shows.
     ------------------------------------------------------------------------ */

  document.querySelectorAll("[data-filter-group]").forEach(function (filterBar) {
    const targetSelector = filterBar.getAttribute("data-filter-target");
    const grid = targetSelector ? document.querySelector(targetSelector) : null;

    if (!grid) {
      return;
    }

    const buttons = filterBar.querySelectorAll("[data-filter]");
    const countElement = filterBar.querySelector("[data-filter-count]");
    const cards = grid.querySelectorAll("[data-category]");

    function applyFilter(filter) {
      let visibleCount = 0;

      buttons.forEach(function (button) {
        const isActive = button.getAttribute("data-filter") === filter;
        button.setAttribute("aria-pressed", String(isActive));
      });

      cards.forEach(function (card) {
        const categories = (card.getAttribute("data-category") || "").split(" ");
        const matches = filter === "all" || categories.indexOf(filter) !== -1;

        card.hidden = !matches;

        if (matches) {
          visibleCount += 1;
          // A filtered-in card may not have been observed yet.
          card.classList.add("is-visible");
        }
      });

      if (countElement) {
        countElement.textContent = visibleCount + (visibleCount === 1 ? " project" : " projects");
      }
    }

    buttons.forEach(function (button) {
      button.addEventListener("click", function () {
        applyFilter(button.getAttribute("data-filter"));
      });
    });
  });

  /* ------------------------------------------------------------------------
     4. Offline screen
     The overlay is created once and reused. It appears when the browser goes
     offline, including a cold load served from the service worker cache.
     ------------------------------------------------------------------------ */

  const offlineMarkup = [
    '<div class="offline-screen" id="offline-screen" role="alertdialog" aria-modal="true"',
    ' aria-labelledby="offline-title" aria-describedby="offline-message" hidden>',
    '  <div class="offline-visual" aria-hidden="true">',
    '    <span class="offline-ring ring-1">',
    '      <svg viewBox="0 0 100 100" focusable="false"><circle cx="50" cy="50" r="49"></circle></svg>',
    "    </span>",
    '    <span class="offline-ring ring-2"></span>',
    '    <span class="offline-ring ring-3"></span>',
    '    <span class="offline-dot offline-dot--1"></span>',
    '    <span class="offline-dot offline-dot--2"></span>',
    '    <span class="offline-dot offline-dot--3"></span>',
    '    <span class="offline-core">!</span>',
    "  </div>",
    '  <p class="offline-kicker">SIGNAL LOST</p>',
    '  <h2 id="offline-title">You\u2019re offline.</h2>',
    '  <p class="offline-message" id="offline-message">The internet took a short break. Your connection dropped, but this page is still here.</p>',
    '  <div class="offline-actions">',
    '    <button class="button button-primary" type="button" data-offline-retry>Try again</button>',
    '    <a class="button button-secondary" href="/">Go to homepage</a>',
    "  </div>",
    '  <p class="offline-hint">Reconnect to keep exploring AryanCreates.</p>',
    "</div>"
  ].join("\n");

  document.body.insertAdjacentHTML("beforeend", offlineMarkup);

  const offlineScreen = document.getElementById("offline-screen");
  const offlineRetry = offlineScreen ? offlineScreen.querySelector("[data-offline-retry]") : null;
  const offlineMessage = document.getElementById("offline-message");
  let offlineVisible = false;
  let previouslyFocused = null;

  function showOfflineScreen() {
    if (!offlineScreen || offlineVisible) {
      return;
    }

    offlineVisible = true;
    previouslyFocused = document.activeElement;
    offlineScreen.hidden = false;
    document.body.classList.add("is-offline");

    if (offlineRetry) {
      offlineRetry.focus();
    }
  }

  function hideOfflineScreen() {
    if (!offlineScreen || !offlineVisible) {
      return;
    }

    offlineVisible = false;
    offlineScreen.hidden = true;
    document.body.classList.remove("is-offline");

    if (previouslyFocused && typeof previouslyFocused.focus === "function") {
      previouslyFocused.focus();
    }
  }

  if (offlineScreen) {
    if (!navigator.onLine) {
      showOfflineScreen();
    }

    window.addEventListener("offline", showOfflineScreen);
    window.addEventListener("online", hideOfflineScreen);

    // Keep keyboard focus inside the dialog while it is open.
    offlineScreen.addEventListener("keydown", function (event) {
      if (event.key !== "Tab" || !offlineVisible) {
        return;
      }

      const focusable = offlineScreen.querySelectorAll(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );

      if (focusable.length === 0) {
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });

    if (offlineRetry) {
      offlineRetry.addEventListener("click", async function () {
        const originalLabel = offlineRetry.textContent;
        offlineRetry.disabled = true;
        offlineRetry.textContent = "Checking\u2026";

        try {
          const controller = new AbortController();
          const timeout = window.setTimeout(function () {
            controller.abort();
          }, 5000);

          await fetch(window.location.href, {
            method: "HEAD",
            cache: "no-store",
            signal: controller.signal
          });

          window.clearTimeout(timeout);
          hideOfflineScreen();
        } catch (error) {
          if (offlineMessage) {
            offlineMessage.textContent =
              "Still offline. Check your Wi-Fi or mobile data, then try again.";
          }

          offlineScreen.classList.remove("is-shaking");
          // Force a reflow so the animation can replay.
          void offlineScreen.offsetWidth;
          offlineScreen.classList.add("is-shaking");
        } finally {
          offlineRetry.disabled = false;
          offlineRetry.textContent = originalLabel;
        }
      });
    }
  }

  /* ------------------------------------------------------------------------
     5. Service worker registration
     Only registers on HTTPS (and localhost) so the site keeps working when the
     connection drops. The worker itself lives in /sw.js.
     ------------------------------------------------------------------------ */

  const isLocalhost =
    window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
  const serviceWorkerSupported = "serviceWorker" in navigator;
  const secureContext = window.location.protocol === "https:" || isLocalhost;
  // Add ?no-sw to a URL during development to skip the cached worker.
  const serviceWorkerDisabled = new URLSearchParams(window.location.search).has("no-sw");

  if (!serviceWorkerDisabled && serviceWorkerSupported && secureContext) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("/sw.js").catch(function () {
        // Offline support is an enhancement; the site works without it.
      });
    });
  }

  /* ------------------------------------------------------------------------
     6. Contact form
     The site has no backend. The form composes a mailto: draft, so the visitor
     sends the message from their own email app. Nothing is stored here.
     ------------------------------------------------------------------------ */

  const CONTACT_EMAIL = "aryankumar.1st@gmail.com";
  const contactForm = document.querySelector("[data-contact-form]");

  if (contactForm) {
    const formNote = contactForm.querySelector("[data-form-note]");
    const formStatus = contactForm.querySelector("[data-form-status]");
    const submitButton = contactForm.querySelector('button[type="submit"]');
    const emailIsValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(CONTACT_EMAIL);

    if (!emailIsValid) {
      if (submitButton) {
        submitButton.disabled = true;
      }

      if (formNote) {
        formNote.textContent =
          "The email form is not connected yet. Please reach out through GitHub in the meantime.";
      }
    } else if (formNote) {
      formNote.textContent =
        "This form opens your email app with the details filled in. Nothing is sent or stored by this website.";
    }

    contactForm.addEventListener("submit", function (event) {
      event.preventDefault();

      if (formStatus) {
        formStatus.classList.remove("is-error");
        formStatus.textContent = "";
      }

      if (!emailIsValid) {
        if (formStatus) {
          formStatus.classList.add("is-error");
          formStatus.textContent =
            "The email form is not connected yet. Please use GitHub in the meantime.";
        }
        return;
      }

      if (!contactForm.checkValidity()) {
        contactForm.reportValidity();
        return;
      }

      const data = new FormData(contactForm);
      const name = String(data.get("name") || "").trim();
      const email = String(data.get("email") || "").trim();
      const topicSelect = contactForm.querySelector('[name="topic"]');
      const topic = topicSelect ? topicSelect.options[topicSelect.selectedIndex].text : "Website enquiry";
      const message = String(data.get("message") || "").trim();

      const subject = "AryanCreates enquiry \u2014 " + topic;
      const body =
        "Hi Aryan,\n\n" +
        message +
        "\n\n\u2014 " +
        name +
        "\n" +
        email;

      const mailtoLink =
        "mailto:" +
        CONTACT_EMAIL +
        "?subject=" +
        encodeURIComponent(subject) +
        "&body=" +
        encodeURIComponent(body);

      window.location.href = mailtoLink;

      if (formStatus) {
        formStatus.textContent =
          "Your email app should open with the message ready to send.";
      }
    });
  }
})();
