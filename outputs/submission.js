(() => {
  const guestbook = document.querySelector(".guestbook");
  const success = document.getElementById("screen-success");
  const errorMessage = document.querySelector(".submission-error");
  const endpoint = location.protocol === "file:" ? "" :
    document.querySelector('meta[name="guestbook-submit-endpoint"]').content;
  let saving = false;
  let restarting = false;
  let submissionId = null;
  let closedBookOverlay = null;
  let stopClosedBookAlignment = null;
  const restartButton = success.querySelector(".success-restart");
  const coverImage = success.querySelector(".closed-polaroid-image");
  const coverVideo = coverImage.querySelector("video");
  const coverPoster = coverImage.querySelector("img");
  coverVideo.defaultMuted = coverVideo.muted = true;
  coverVideo.playsInline = true;

  // Start loading early, while the cover is still hidden. Keep the poster
  // in place if the browser cannot buffer or play the video.
  const coverReady = Promise.all([
    coverPoster.decode?.().catch(() => {}),
    new Promise((resolve) => {
      if (coverVideo.readyState >= 2 || coverVideo.error) { resolve(); return; }
      const finish = () => {
        window.clearTimeout(timeout);
        coverVideo.removeEventListener("loadeddata", finish);
        coverVideo.removeEventListener("error", finish);
        resolve();
      };
      const timeout = window.setTimeout(finish, 3000);
      coverVideo.addEventListener("loadeddata", finish);
      coverVideo.addEventListener("error", finish);
      if (coverVideo.networkState === 0) coverVideo.load();
    }),
  ]);

  function playClosedCover() {
    // Leave the still covering the video until a real frame is available.
    const showPoster = () => coverImage.classList.remove("is-starting", "is-playing");
    const reveal = () => {
      if (!coverVideo.paused && coverVideo.readyState >= 2) {
        coverImage.classList.add("is-playing");
        coverImage.classList.remove("is-starting");
      }
    };
    try {
      coverImage.classList.add("is-starting");
      const playback = coverVideo.play();
      Promise.resolve(playback).then(() => {
        if (coverVideo.requestVideoFrameCallback) coverVideo.requestVideoFrameCallback(reveal);
        else window.requestAnimationFrame(() => window.requestAnimationFrame(reveal));
      }).catch(showPoster);
    } catch { showPoster(); }
  }
  coverVideo.addEventListener("error", () => coverImage.classList.remove("is-starting", "is-playing"));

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
    // Upload directly to private Storage so large photos do not pass through
    // the hosting function's request-size limit. Only the server can sign.
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 180000);
    const post = async (url, data) => {
      const response = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data), signal: controller.signal,
      });
      if (!response.ok) throw new Error("Submission failed.");
      return response.json();
    };
    try {
      const files = await Promise.all(entry.photos.map(async photo => {
        const response = await fetch(photo.src, { signal: controller.signal });
        if (!response.ok) throw new Error("Photo could not be read.");
        return response.blob();
      }));
      const prepared = await post("/api/uploads", {
        id: entry.id, photos: files.map(file => ({ mime: file.type, size: file.size })),
      });
      if (prepared.saved && prepared.id === entry.id) return;
      if (!prepared.receipt || prepared.uploads?.length !== files.length) throw new Error("Upload setup failed.");
      // Limit simultaneous uploads on mobile connections.
      for (let i = 0; i < files.length; i += 4) {
        await Promise.all(files.slice(i, i + 4).map(async (file, offset) => {
          const response = await fetch(prepared.uploads[i + offset], {
            method: "PUT", headers: { "Content-Type": file.type }, body: file, signal: controller.signal,
          });
          if (!response.ok) throw new Error("Photo upload failed.");
        }));
      }
      const result = await post(endpoint, {
        id: entry.id, receipt: prepared.receipt, note: entry.note, stamps: entry.stamps,
        photos: entry.photos.map(({ name, aspect, x, y, width, rotation, order }) =>
          ({ name, aspect, x, y, width, rotation, order })),
      });
      if (!result.saved || result.id !== entry.id) throw new Error("Save was not confirmed.");
    } finally { window.clearTimeout(timeout); }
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
      // Use the same cover artwork and proportions as the turning exterior.
      // The old full-spread sketch had fixed 16px / 8px overhangs, which
      // exceeded the closed cover's proportional overhang on small books.
      cover.append(cleanClone(success.querySelector(".closed-cover-art")));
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

  // Once the turn reaches -180deg, the cover is coplanar with the slot.
  // Retire the entire 3D scene and its spread-sized bounds in the same task.
  function alignStaticClosedBook(overlay, slot) {
    const target = slot.getBoundingClientRect();
    const style = getComputedStyle(slot);
    const width = parseFloat(style.width);
    const height = parseFloat(style.height);
    if (!width || !height) return;
    Object.assign(overlay.style, {
      left: `${target.left + target.width / 2 - width / 2}px`,
      top: `${target.top + target.height / 2 - height / 2}px`,
      width: `${width}px`,
      height: `${height}px`,
      transformOrigin: "center center",
      transform: "rotate(-.2deg)",
    });
  }

  function keepClosedBookAligned(overlay, slot) {
    const update = () => {
      alignStaticClosedBook(overlay, slot);
    };
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    observer?.observe(slot);
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    success.addEventListener("scroll", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
      success.removeEventListener("scroll", update);
    };
  }

  async function closeBook() {
    const source = document.querySelector(isMobileViewport()
      ? "#screen-photos .photo-book" : "#screen-notes .notes-book");
    const [pages] = await Promise.all([renderClosingPages(source), coverReady]);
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

      // The final leaf and the slot have the same projected cover geometry.
      // Keep the actual cover, discard all page frames, and resize the fixed
      // wrapper to the cover itself before releasing the animation fills.
      const cover = leaf.querySelector(".closed-book");
      overlay.classList.add("is-closed");
      overlay.replaceChildren(cover);
      alignStaticClosedBook(overlay, slot);
      animations.forEach((animation) => animation?.cancel());
      overlay.removeAttribute("aria-hidden");
      showScreen("success", { focus: false });
      window.history.replaceState({ screen: "success" }, "", "#success");
      success.classList.remove("is-measuring");
      success.inert = false;
      guestbook.inert = false;
      const message = success.querySelector(".success-message");
      message.style.opacity = "0";
      closedBookOverlay = overlay;
      stopClosedBookAlignment = keepClosedBookAligned(overlay, slot);
      playClosedCover();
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
    restartButton.disabled = true;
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
      stamps: placedNoteStamps.map(({ name, color, x, y, width, rotation, pageWidth }) =>
        ({ name, color, x, y, width, rotation, pageWidth })),
    };
    try {
      await saveEntry(entry);
    } catch {
      errorMessage.textContent = "Your entry couldn’t be saved. Your work is still here. Please try Finish again.";
      errorMessage.hidden = false;
      saving = false;
      restartButton.disabled = false;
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
      success.inert = false;
      guestbook.inert = false;
      showScreen("success");
      playClosedCover();
      window.history.replaceState({ screen: "success" }, "", "#success");
    } finally {
      saving = false;
      restartButton.disabled = false;
    }
  }

  async function leaveAnotherMemory() {
    if (saving || restarting || !submissionConfirmed) return;
    restarting = true;
    restartButton.disabled = true;
    guestbook.inert = true;
    success.inert = true;
    try {
      // The saved entry remains untouched. A new ID is allocated on the
      // next submission; retries within that entry still reuse its ID.
      submissionId = null;
      submissionConfirmed = false;
      const finishButton = document.getElementById("finish-button");
      finishButton.disabled = false;
      finishButton.removeAttribute("aria-busy");
      finishButton.querySelector("span").textContent = "finish";
      try { sessionStorage.removeItem("celeste-submitted"); } catch {}
      resetGuestbookDraft();
      showScreen("welcome", { focus: false });
      // Keep the submitted scene visible above the intro until it fades.
      success.hidden = false;
      success.inert = true;
      window.history.replaceState({ screen: "welcome" }, "", "#welcome");
      const fades = await Promise.all([
        animate(success, [{ opacity: 1 }, { opacity: 0 }], { duration: 400, easing: "ease" }),
        ...(closedBookOverlay ? [
          animate(closedBookOverlay, [{ opacity: 1 }, { opacity: 0 }], { duration: 400, easing: "ease" }),
        ] : []),
      ]);
      success.hidden = true;
      stopClosedBookAlignment?.();
      stopClosedBookAlignment = null;
      if (closedBookOverlay) {
        const cover = closedBookOverlay.querySelector(".closed-book");
        if (cover) success.querySelector(".success-book-slot").append(cover);
        closedBookOverlay.remove();
        closedBookOverlay = null;
      }
      fades.forEach((fade) => fade?.cancel());
      coverVideo.pause();
      try { coverVideo.currentTime = 0; } catch {}
      coverImage.classList.remove("is-starting", "is-playing");
    } finally {
      success.hidden = true;
      success.inert = true;
      guestbook.inert = false;
      const heading = document.getElementById("welcome-title");
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
      restartButton.disabled = false;
      restarting = false;
    }
  }

  document.getElementById("finish-button").addEventListener("click", () => void submit());
  restartButton.addEventListener("click", () => void leaveAnotherMemory());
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
      void coverReady.then(playClosedCover);
    }
  } catch {}
})();
