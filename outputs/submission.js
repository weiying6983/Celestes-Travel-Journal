(() => {
  const guestbook = document.querySelector(".guestbook");
  const success = document.getElementById("screen-success");
  const errorMessage = document.querySelector(".submission-error");
  const endpoint = document.querySelector('meta[name="guestbook-submit-endpoint"]').content;
  let saving = false;
  let submissionId = null;

  function makeId() {
    return globalThis.crypto?.randomUUID?.() ||
      `entry-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function saveOnDevice(entry) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("celestes-travel-journal", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("entries", { keyPath: "id" });
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("Storage is busy."));
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction("entries", "readwrite");
        transaction.objectStore("entries").put(entry);
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onerror = transaction.onabort = () => { db.close(); reject(transaction.error); };
      };
    });
  }

  async function saveEntry(entry) {
    if (!endpoint) {
      await saveOnDevice(entry);
      return;
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 45000);
    let response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entry),
        signal: controller.signal,
      });
    } finally { window.clearTimeout(timeout); }
    if (!response.ok) throw new Error("Submission failed.");
    const result = await response.json();
    if (!result.saved || result.id !== entry.id) throw new Error("Save was not confirmed.");
  }

  function cleanClone(element) {
    const clone = element.cloneNode(true);
    clone.removeAttribute("id");
    clone.querySelectorAll("[id]").forEach((child) => child.removeAttribute("id"));
    return clone;
  }

  // Measure text with the browser's line-breaking rules before painting it.
  // The mirror is removed immediately and never participates in the scene.
  function measureNote(width, padding) {
    const style = getComputedStyle(noteMessage);
    const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const mirror = document.createElement("div");
    Object.assign(mirror.style, {
      position: "fixed", left: "-10000px", top: "0", visibility: "hidden",
      width: `${Math.max(1, width - padding * 2)}px`, font,
      lineHeight: style.lineHeight, letterSpacing: style.letterSpacing,
      whiteSpace: "pre-wrap", overflowWrap: "break-word", direction: style.direction,
    });
    const text = document.createTextNode(noteMessage.value);
    mirror.append(text);
    document.body.append(mirror);
    try {
      const bounds = mirror.getBoundingClientRect();
      const range = document.createRange();
      const items = [];
      let offset = 0;
      for (const character of noteMessage.value) {
        const end = offset + character.length;
        if (character !== "\n" && character !== "\r") {
          range.setStart(text, offset);
          range.setEnd(text, end);
          const rect = range.getBoundingClientRect();
          if (rect.height) {
            const y = rect.top - bounds.top + padding;
            const x = rect.left - bounds.left + padding;
            const last = items[items.length - 1];
            if (last && Math.abs(last.y - y) < .5) {
              last.text += character;
              last.x = Math.min(last.x, x);
            } else items.push({ text: character, x, y });
          }
        }
        offset = end;
      }
      return { items, padding, font, fontSize: parseFloat(style.fontSize), color: style.color, direction: style.direction };
    } finally { mirror.remove(); }
  }

  async function renderClosingPages(source) {
    const mobile = isMobileViewport();
    // Mobile Preview lays out each leaf at editor size, then scales it by 1/2.
    const width = mobile ? source.clientWidth : source.clientWidth / 2;
    const height = mobile ? source.clientHeight * 2 : source.clientHeight;
    if (!width || !height) throw new Error("Book dimensions are unavailable.");
    const images = [
      ...photos.map((photo) => photo.reviewElement.querySelector("img")),
      ...placedNoteStamps.map((stamp) => stamp.reviewElement),
    ];
    await Promise.all([document.fonts?.ready, ...images.map((image) => image.decode())]);
    const lines = measureNote(width, width * (mobile ? .09 : .08));
    const density = Math.min(window.devicePixelRatio || 1, 2);
    const make = (draw) => ClosingPageRenderer.createPage(width, height, density, draw, () => document.createElement("canvas"));
    return {
      left: make((ctx) => ClosingPageRenderer.drawPhotos(ctx, width, height, photos, mobile)),
      right: make((ctx) => ClosingPageRenderer.drawNotes(ctx, width, height, lines, placedNoteStamps)),
    };
  }

  function makeClosingBook(bounds, pages, coverSize) {
    const overlay = document.createElement("div");
    overlay.className = "closing-book";
    overlay.setAttribute("aria-hidden", "true");
    Object.assign(overlay.style, {
      left: `${bounds.left}px`, top: `${bounds.top}px`,
      width: `${bounds.width}px`, height: `${bounds.height}px`,
    });
    overlay.style.setProperty("--cover-width", `${coverSize.width}px`);
    overlay.style.setProperty("--cover-height", `${coverSize.height}px`);
    overlay.style.setProperty("--cover-fit-x", String(bounds.width / 2 / coverSize.width));
    overlay.style.setProperty("--cover-fit-y", String(bounds.height / coverSize.height));
    // Each physical leaf owns only its own page. Keeping a full spread inside
    // the rotating leaf lets composited photos escape the half-page clip.
    function makePage(side) {
      const page = document.createElement("div");
      page.className = `closing-page closing-page-${side}`;
      const cover = document.createElement("div");
      cover.className = "closing-cover-half";
      cover.append(cleanClone(document.querySelector("#screen-welcome .book-cover-sketch")));
      const surface = document.createElement("div");
      surface.className = "closing-page-surface";
      const content = pages[side];
      content.className = "closing-page-bitmap";
      content.setAttribute("aria-hidden", "true");
      const gutter = cleanClone(document.querySelector("#screen-welcome .book-gutter"));
      surface.append(content, gutter);
      page.append(cover, surface);
      return page;
    }

    const base = document.createElement("div");
    base.className = "closing-base";
    base.append(makePage("left"));
    const leaf = document.createElement("div");
    leaf.className = "closing-leaf";
    const front = document.createElement("div");
    front.className = "closing-leaf-front";
    front.append(makePage("right"));
    const back = document.createElement("div");
    back.className = "closing-leaf-back";
    // Move the actual submitted cover into the turning leaf. Its text is
    // laid out at the final size and the inverse scale fits it to the leaf.
    back.append(success.querySelector(".closed-book"));
    leaf.append(front, back);
    // The zoom/translation belongs to the outer overlay. Both the stationary
    // page and the rotating cover share this separate 3D scene.
    const scene = document.createElement("div");
    scene.className = "closing-scene";
    scene.append(base, leaf);
    overlay.append(scene);
    return overlay;
  }

  async function animate(element, frames, options) {
    if (!element.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = element.animate(frames, { fill: "both", ...options });
    try { await animation.finished; } catch { /* A cancelled animation can be skipped. */ }
    return animation;
  }

  // Keep the original scene and its final transforms. The slot supplies the
  // responsive destination without ever rendering a second closed book.
  function alignClosedBook(overlay, slot, bounds) {
    const target = slot.getBoundingClientRect();
    const style = getComputedStyle(slot);
    const size = { width: parseFloat(style.width), height: parseFloat(style.height) };
    if (!size.width || !size.height) return null;
    const { dx, dy, scaleX, scaleY } = ClosingPageRenderer.coverHandoff(bounds, target, size);
    overlay.style.setProperty("--cover-width", `${size.width}px`);
    overlay.style.setProperty("--cover-height", `${size.height}px`);
    overlay.style.setProperty("--cover-fit-x", String(bounds.width / 2 / size.width));
    overlay.style.setProperty("--cover-fit-y", String(bounds.height / size.height));
    return `translate(${dx}px, ${dy}px) rotate(-.2deg) scale(${scaleX}, ${scaleY})`;
  }

  function keepClosedBookAligned(overlay, slot, bounds) {
    const update = () => {
      const transform = alignClosedBook(overlay, slot, bounds);
      if (transform) overlay.style.transform = transform;
    };
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(update).observe(slot);
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    success.addEventListener("scroll", update);
  }

  async function closeBook() {
    const source = document.querySelector(isMobileViewport()
      ? "#screen-photos .photo-book" : "#screen-notes .notes-book");
    const pages = await renderClosingPages(source);
    const controls = isMobileViewport()
      ? document.querySelectorAll("#screen-review .progress, #screen-review .step-actions, #screen-review .review-thank-you")
      : document.querySelectorAll("#screen-notes .progress, #screen-notes .step-actions, .desktop-review-thanks");
    const fades = await Promise.all(Array.from(controls, (element) =>
      animate(element, [{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: "ease" })
    ));
    controls.forEach((element) => { element.style.visibility = "hidden"; });
    fades.forEach((animation) => animation?.cancel());

    success.classList.add("is-measuring");
    success.hidden = false;
    success.inert = true;
    const bounds = source.getBoundingClientRect();
    const slot = success.querySelector(".success-book-slot");
    const slotStyle = getComputedStyle(slot);
    const coverSize = { width: parseFloat(slotStyle.width), height: parseFloat(slotStyle.height) };
    if (!coverSize.width || !coverSize.height) throw new Error("Closed cover dimensions are unavailable.");
    const overlay = makeClosingBook(bounds, pages, coverSize);
    const finalTransform = alignClosedBook(overlay, slot, bounds);
    if (!finalTransform) throw new Error("Closed cover dimensions are unavailable.");
    overlay.style.visibility = "hidden";
    document.body.append(overlay);
    // Suppress the original as a single composited group. Visibility alone
    // can be overridden by descendants in the desktop review layer.
    const previousOpacity = source.style.getPropertyValue("opacity");
    const previousPriority = source.style.getPropertyPriority("opacity");
    source.style.setProperty("opacity", "0", "important");
    guestbook.classList.remove("has-persistent-spine");
    overlay.style.removeProperty("visibility");
    const leaf = overlay.querySelector(".closing-leaf");
    try {
      const animations = await Promise.all([
        animate(overlay, [
          { transform: "translate(0, 0) scale(1)" },
          { transform: finalTransform },
        ], { duration: 900, easing: "cubic-bezier(.42, .04, .2, 1)" }),
        animate(leaf, [
          { transform: "rotateY(0deg)" }, { transform: "rotateY(-180deg)" },
        ], { duration: 900, easing: "cubic-bezier(.42, .04, .2, 1)" }),
      ]);

      // Pin the exact last frame before releasing the animation fills. Never
      // resize or reparent the scene, even for a frame.
      overlay.style.transform = finalTransform;
      leaf.style.transform = "rotateY(-180deg)";
      animations.forEach((animation) => animation?.cancel());
      overlay.querySelector(".closing-base").remove();
      leaf.querySelector(".closing-leaf-front").remove();
      overlay.removeAttribute("aria-hidden");
      showScreen("success", { focus: false });
      window.history.replaceState({ screen: "success" }, "", "#success");
      success.classList.remove("is-measuring");
      success.inert = false;
      guestbook.inert = false;
      const message = success.querySelector(".success-message");
      message.style.opacity = "0";
      keepClosedBookAligned(overlay, slot, bounds);
    } finally {
      // Restore the editor only after it is hidden by showScreen.
      if (previousOpacity) source.style.setProperty("opacity", previousOpacity, previousPriority);
      else source.style.removeProperty("opacity");
    }
    guestbook.classList.remove("has-persistent-spine");
    const message = success.querySelector(".success-message");
    controls.forEach((element) => element.style.removeProperty("visibility"));
    const heading = document.getElementById("success-title");
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    const fade = await animate(message, [{ opacity: 0 }, { opacity: 1 }], { duration: 450, easing: "ease" });
    message.style.removeProperty("opacity");
    fade?.cancel();
  }

  async function submit() {
    if (saving || submissionConfirmed) return;
    saving = true;
    guestbook.inert = true;
    errorMessage.hidden = true;
    const buttons = [document.getElementById("finish-button"), document.querySelector("#screen-notes [data-finish]")].filter(Boolean);
    buttons.forEach((button) => {
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      button.querySelector("span").textContent = "saving…";
    });
    submissionId ||= makeId();
    const entry = {
      id: submissionId,
      createdAt: new Date().toISOString(),
      note: noteMessage.value,
      photos: photos.map(({ src, name, aspect, x, y, width, rotation, order }) =>
        ({ src, name, aspect, x, y, width, rotation, order })),
      stamps: placedNoteStamps.map(({ name, color, x, y, width, rotation }) =>
        ({ name, color, x, y, width, rotation })),
    };
    try {
      await saveEntry(entry);
    } catch {
      errorMessage.textContent = "Your entry couldn’t be saved. Your work is still here. Please try Finish again.";
      errorMessage.hidden = false;
      saving = false;
      guestbook.inert = false;
      buttons.forEach((button) => {
        button.disabled = false;
        button.removeAttribute("aria-busy");
        button.querySelector("span").textContent = "finish";
      });
      return;
    }
    submissionConfirmed = true;
    try { sessionStorage.setItem("celeste-submitted", "saved"); } catch {}
    try {
      await closeBook();
    } catch {
      // The save is already confirmed. Show the ending even if animation fails.
      const cover = document.querySelector(".closing-book .closed-book");
      if (cover) success.querySelector(".success-book-slot").append(cover);
      document.querySelectorAll(".closing-book").forEach((element) => element.remove());
      document.querySelectorAll("#screen-photos .photo-book, #screen-notes .notes-book, .progress, .step-actions, .review-thank-you, .desktop-review-thanks")
        .forEach((element) => element.style.removeProperty("visibility"));
      success.classList.remove("is-measuring");
      guestbook.inert = false;
      showScreen("success");
      window.history.replaceState({ screen: "success" }, "", "#success");
    } finally { saving = false; }
  }

  document.getElementById("finish-button").addEventListener("click", () => void submit());
  window.addEventListener("popstate", (event) => {
    if (!saving) return;
    event.stopImmediatePropagation();
    window.history.pushState({ screen: "review" }, "", "#review");
  }, { capture: true });
  try {
    const saved = sessionStorage.getItem("celeste-submitted");
    if (saved && location.hash === "#success") {
      submissionConfirmed = true;
      showScreen("success", { focus: false });
    }
  } catch {}
})();
