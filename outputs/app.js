const screens = ["welcome", "photos", "notes", "review"];
const screenLabels = {
  welcome: "Welcome",
  photos: "Photos",
  notes: "Notes and stamps",
  review: "Review",
};

function screenNameFromHash() {
  const name = window.location.hash.slice(1).replace(/^screen-/, "");
  return screens.includes(name) ? name : "welcome";
}

function placeNotesPageForMobile(mobileBookMode) {
  const sharedPage = document.getElementById("mobile-notes-page-content");
  const notesBook = document.querySelector("#screen-notes .notes-book");
  const stampsPage = document.querySelector(".notes-stamps-page");
  const writingPage = document.querySelector(".notes-writing-page");
  if (!sharedPage || !notesBook || !stampsPage || !writingPage) return;

  if (mobileBookMode) {
    if (stampsPage.parentElement !== sharedPage || writingPage.parentElement !== sharedPage) {
      sharedPage.append(stampsPage, writingPage);
    }
    return;
  }

  const gutter = notesBook.querySelector(":scope > .book-gutter");
  notesBook.insertBefore(stampsPage, gutter);
  notesBook.insertBefore(writingPage, gutter);
}

function showScreen(name, { push = false, focus = true } = {}) {
  const target = screens.includes(name) ? name : "welcome";
  const mobile = window.matchMedia("(max-width: 719px)").matches;
  const mobileBookMode = mobile && (target === "photos" || target === "notes");
  const mobilePhotoView = mobileBookMode && target === "photos";
  const mobileNotesView = mobileBookMode && target === "notes";
  const guestbook = document.querySelector(".guestbook");
  placeNotesPageForMobile(mobileBookMode);
  guestbook.classList.toggle("is-mobile-book-mode", mobileBookMode);
  guestbook.classList.toggle("is-mobile-photo-page", mobilePhotoView);
  guestbook.classList.toggle("is-mobile-notes-page", mobileNotesView);
  if (mobile && !mobileNotesView) {
    setMobileStampToolboxOpen(false);
    setMobileNoteKeyboardOpen(false);
    if (selectedStampName) clearNoteStampSelection({ deselectPlaced: true });
  }
  const photoPage = document.querySelector("#screen-photos .photo-entry-page");
  const mobileNotesPage = document.getElementById("mobile-notes-page-content");
  if (photoPage) {
    photoPage.inert = mobileNotesView;
    photoPage.toggleAttribute("aria-hidden", mobileNotesView);
  }
  if (mobileNotesPage) {
    mobileNotesPage.inert = !mobileNotesView;
    mobileNotesPage.toggleAttribute("aria-hidden", !mobileNotesView);
  }
  for (const screen of screens) {
    const section = document.getElementById(`screen-${screen}`);
    const sharedPhotoScreen = mobileBookMode && screen === "photos";
    section.hidden = screen !== target && !sharedPhotoScreen;
    section.inert = screen !== target && !sharedPhotoScreen;
    if (screen === target || sharedPhotoScreen) section.removeAttribute("aria-hidden");
    section.classList.toggle("is-current", screen === target || sharedPhotoScreen);
  }
  if (mobileBookMode) {
    document.getElementById("screen-photos").setAttribute("aria-labelledby", mobileNotesView ? "notes-title" : "photos-title");
  } else {
    document.getElementById("screen-photos").setAttribute("aria-labelledby", "photos-title");
  }

  document.title = `${screenLabels[target]} · Celeste’s Travel Journal`;
  if (push && window.location.hash !== `#${target}`) {
    window.history.pushState({ screen: target }, "", `#${target}`);
  }

  if (focus) {
    const heading = target === "notes" && mobileNotesView
      ? document.getElementById("notes-title")
      : document.querySelector(`#screen-${target} h1`);
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      heading.focus({ preventScroll: true });
    }
  }
}

let pageTurnTimer = null;

function turnIntoPhotoStep() {
  const guestbook = document.querySelector(".guestbook");
  const photosScreen = document.getElementById("screen-photos");
  const turningPage = document.querySelector("#screen-welcome .welcome-spread > .note-preview-page");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const mobile = window.matchMedia("(max-width: 719px)").matches;

  // Prepare the mobile spread before the flip finishes so revealing the photo
  // screen doesn't swap its single-page layout for the two-page book layout.
  if (mobile) {
    placeNotesPageForMobile(true);
    guestbook.classList.add("is-mobile-book-mode", "is-mobile-photo-page");
    guestbook.classList.remove("is-mobile-notes-page");
  }

  photosScreen.hidden = false;
  photosScreen.inert = true;
  photosScreen.setAttribute("aria-hidden", "true");
  guestbook.classList.add("is-turning-to-photos");

  window.clearTimeout(pageTurnTimer);

  const revealPhotoPage = () => {
    if (guestbook.classList.contains("has-flipped-to-photos")) return;
    window.clearTimeout(pageTurnTimer);
    guestbook.classList.add("has-flipped-to-photos");

    const completeTransition = (push = false) => {
      guestbook.classList.remove("is-zooming-to-mobile-photo");
      guestbook.classList.remove("is-turning-to-photos");
      guestbook.classList.remove("has-flipped-to-photos");
      showScreen("photos", { push, focus: true });
    };

    if (mobile && !reducedMotion) {
      showScreen("photos", { push: true, focus: false });
      pageTurnTimer = window.setTimeout(() => {
        guestbook.classList.add("is-zooming-to-mobile-photo");
        pageTurnTimer = window.setTimeout(() => completeTransition(false), 700);
      }, 240);
      return;
    }

    pageTurnTimer = window.setTimeout(() => completeTransition(true), reducedMotion ? 40 : 190);
  };

  const handlePageTurnEnd = (event) => {
    if (event.target !== turningPage || event.animationName !== "right-page-turn") return;
    turningPage.removeEventListener("animationend", handlePageTurnEnd);
    revealPhotoPage();
  };

  if (reducedMotion || !turningPage) {
    revealPhotoPage();
    return;
  }

  turningPage.addEventListener("animationend", handlePageTurnEnd);
  pageTurnTimer = window.setTimeout(() => {
    turningPage.removeEventListener("animationend", handlePageTurnEnd);
    revealPhotoPage();
  }, 1300);
}

function turnBackToWelcome() {
  const guestbook = document.querySelector(".guestbook");
  const welcomeScreen = document.getElementById("screen-welcome");
  const photosScreen = document.getElementById("screen-photos");
  const turningPage = document.querySelector("#screen-photos .photo-book > .photo-entry-page");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const desktop = window.matchMedia("(min-width: 720px)").matches;

  if (reducedMotion || !desktop || !turningPage) {
    showScreen("welcome", { push: true, focus: true });
    return;
  }

  welcomeScreen.hidden = false;
  welcomeScreen.inert = true;
  welcomeScreen.setAttribute("aria-hidden", "true");
  photosScreen.inert = true;
  photosScreen.setAttribute("aria-hidden", "true");
  guestbook.classList.add("is-turning-to-welcome");
  window.clearTimeout(pageTurnTimer);
  let turnFinished = false;

  const revealWelcomePage = () => {
    if (turnFinished) return;
    turnFinished = true;
    window.clearTimeout(pageTurnTimer);
    pageTurnTimer = window.setTimeout(() => {
      guestbook.classList.remove("is-turning-to-welcome");
      showScreen("welcome", { push: true, focus: true });
    }, 190);
  };

  const handlePageTurnEnd = (event) => {
    if (event.target !== turningPage || event.animationName !== "left-page-turn-back") return;
    turningPage.removeEventListener("animationend", handlePageTurnEnd);
    revealWelcomePage();
  };

  turningPage.addEventListener("animationend", handlePageTurnEnd);
  pageTurnTimer = window.setTimeout(() => {
    turningPage.removeEventListener("animationend", handlePageTurnEnd);
    revealWelcomePage();
  }, 1300);
}

function turnToNotesStep() {
  const guestbook = document.querySelector(".guestbook");
  const photosScreen = document.getElementById("screen-photos");
  const notesScreen = document.getElementById("screen-notes");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const mobile = window.matchMedia("(max-width: 719px)").matches;

  if (reducedMotion) {
    showScreen("notes", { push: true, focus: true });
    return;
  }

  if (mobile) {
    const sharedNotesPage = document.getElementById("mobile-notes-page-content");
    notesScreen.hidden = false;
    notesScreen.inert = true;
    notesScreen.setAttribute("aria-hidden", "true");
    photosScreen.inert = false;
    photosScreen.removeAttribute("aria-hidden");
    if (sharedNotesPage) {
      sharedNotesPage.inert = false;
      sharedNotesPage.removeAttribute("aria-hidden");
    }
    const photoPage = photosScreen.querySelector(".photo-entry-page");
    if (photoPage) {
      photoPage.inert = true;
      photoPage.setAttribute("aria-hidden", "true");
    }
    guestbook.classList.remove("has-panned-to-notes", "has-panned-to-photos", "is-panning-to-photos");
    guestbook.classList.add("is-mobile-book-mode", "is-panning-to-notes");
    window.clearTimeout(pageTurnTimer);
    requestAnimationFrame(() => guestbook.classList.add("has-panned-to-notes"));
    pageTurnTimer = window.setTimeout(() => {
      guestbook.classList.remove("is-panning-to-notes", "has-panned-to-notes");
      showScreen("notes", { push: true, focus: true });
    }, 660);
    return;
  }

  notesScreen.hidden = false;
  notesScreen.inert = true;
  notesScreen.setAttribute("aria-hidden", "true");
  photosScreen.inert = true;
  photosScreen.setAttribute("aria-hidden", "true");
  guestbook.classList.add("is-fading-to-notes");
  window.clearTimeout(pageTurnTimer);
  requestAnimationFrame(() => guestbook.classList.add("has-faded-to-notes"));
  pageTurnTimer = window.setTimeout(() => {
    guestbook.classList.remove("is-fading-to-notes", "has-faded-to-notes");
    showScreen("notes", { push: true, focus: true });
  }, 440);
}

function turnBackToPhotosStep() {
  const guestbook = document.querySelector(".guestbook");
  const notesScreen = document.getElementById("screen-notes");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (reducedMotion) {
    showScreen("photos", { push: true, focus: true });
    return;
  }

  notesScreen.inert = true;
  notesScreen.setAttribute("aria-hidden", "true");
  const sharedNotesPage = document.getElementById("mobile-notes-page-content");
  if (sharedNotesPage) {
    sharedNotesPage.inert = true;
    sharedNotesPage.setAttribute("aria-hidden", "true");
  }
  guestbook.classList.remove("has-panned-to-notes", "has-panned-to-photos", "is-panning-to-notes");
  guestbook.classList.add("is-mobile-book-mode", "is-mobile-notes-page", "is-panning-to-photos");
  window.clearTimeout(pageTurnTimer);
  requestAnimationFrame(() => guestbook.classList.add("has-panned-to-photos"));
  pageTurnTimer = window.setTimeout(() => {
    guestbook.classList.remove("is-panning-to-photos", "has-panned-to-photos");
    showScreen("photos", { push: true, focus: true });
  }, 660);
}

function fadeToReviewStep() {
  const guestbook = document.querySelector(".guestbook");
  const notesScreen = document.getElementById("screen-notes");
  const reviewScreen = document.getElementById("screen-review");
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    showScreen("review", { push: true, focus: true });
    return;
  }

  reviewScreen.hidden = false;
  reviewScreen.inert = true;
  reviewScreen.setAttribute("aria-hidden", "true");
  notesScreen.inert = true;
  notesScreen.setAttribute("aria-hidden", "true");
  if (window.matchMedia("(max-width: 719px)").matches) {
    const sharedNotesPage = document.getElementById("mobile-notes-page-content");
    if (sharedNotesPage) {
      sharedNotesPage.inert = true;
      sharedNotesPage.setAttribute("aria-hidden", "true");
    }
  }
  guestbook.classList.add("is-fading-to-review");
  window.clearTimeout(pageTurnTimer);
  requestAnimationFrame(() => guestbook.classList.add("has-faded-to-review"));
  pageTurnTimer = window.setTimeout(() => {
    guestbook.classList.remove("is-fading-to-review", "has-faded-to-review");
    showScreen("review", { push: true, focus: true });
  }, 440);
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-go]");
  if (!button) return;
  event.preventDefault();
  if (button.dataset.go === "photos") {
    if (!document.getElementById("screen-welcome").hidden) {
      if (!document.querySelector(".guestbook").classList.contains("is-turning-to-photos")) turnIntoPhotoStep();
      return;
    }
    if (!document.getElementById("screen-notes").hidden && window.matchMedia("(max-width: 719px)").matches) {
      if (!document.querySelector(".guestbook").classList.contains("is-panning-to-photos")) turnBackToPhotosStep();
      return;
    }
  }
  if (button.dataset.go === "welcome" && !document.getElementById("screen-photos").hidden) {
    if (!document.querySelector(".guestbook").classList.contains("is-turning-to-welcome")) turnBackToWelcome();
    return;
  }
  if (button.dataset.go === "notes" && !document.getElementById("screen-photos").hidden) {
    const guestbook = document.querySelector(".guestbook");
    if (!guestbook.classList.contains("is-fading-to-notes") && !guestbook.classList.contains("is-panning-to-notes")) turnToNotesStep();
    return;
  }
  if (button.dataset.go === "review" && !document.getElementById("screen-notes").hidden) {
    if (!document.querySelector(".guestbook").classList.contains("is-fading-to-review")) fadeToReviewStep();
    return;
  }
  showScreen(button.dataset.go, { push: true });
});

window.addEventListener("popstate", () => showScreen(screenNameFromHash(), { focus: false }));
window.matchMedia("(max-width: 719px)").addEventListener("change", () => {
  if (isMobileViewport()) {
    setMobileStampToolboxOpen(false);
  } else {
    mobileStampToolboxOpen = false;
    document.querySelector(".guestbook").classList.remove("is-mobile-stamp-toolbox-open", "is-mobile-stamp-placement", "is-mobile-note-keyboard-open");
    document.documentElement.classList.remove("is-mobile-note-keyboard-open");
    document.body.classList.remove("is-mobile-note-keyboard-open");
    mobileStampToolbox.removeAttribute("aria-hidden");
    mobileStampToolbox.removeAttribute("role");
    mobileStampToolbox.removeAttribute("aria-modal");
    clearNoteStampSelection();
  }
  showScreen(screenNameFromHash(), { focus: false });
});

const noteMessage = document.getElementById("note-message");
const reviewNoteBody = document.getElementById("review-note-body");
const noteWritingPage = document.querySelector(".notes-writing-page");
const noteStampLayer = document.getElementById("note-stamp-layer");
const reviewStampLayer = document.getElementById("review-stamp-layer");
const inkStampVariants = new Map([
  ["#171615", "black"],
  ["#a44b4b", "dark-red"],
  ["#d9ad43", "black"],
  ["#365a77", "dark-blue"],
  ["#38614f", "dark-green"],
]);
let selectedStampName = null;
let selectedInkColor = "#171615";
let placedNoteStampSequence = 0;
const placedNoteStamps = [];
let activePlacedNoteStamp = null;
const mobileStampToolbox = document.getElementById("mobile-stamp-toolbox");
const mobileStampOpenButton = document.querySelector(".mobile-stamp-open");
const mobileStampCloseButton = document.querySelector(".mobile-stamp-close");
const mobileStampPlacement = document.getElementById("mobile-stamp-placement");
const mobileStampPlacementCopy = document.getElementById("mobile-stamp-placement-copy");
let mobileStampToolboxOpen = false;

function isMobileViewport() {
  return window.matchMedia("(max-width: 719px)").matches;
}

function updateMobileStampPlacement() {
  const placing = isMobileViewport() && Boolean(selectedStampName);
  document.querySelector(".guestbook").classList.toggle("is-mobile-stamp-placement", placing);
  mobileStampPlacement.hidden = !placing;
  mobileStampOpenButton.hidden = placing;
  if (!placing) return;

  const stampChoice = document.querySelector(`.stamp-choice[data-stamp-name="${selectedStampName}"]`);
  const inkChoice = document.querySelector(".crayon-swatch.selected");
  const stampLabel = stampChoice?.getAttribute("aria-label")?.replace(/\s+stamp$/i, "") || "Destination";
  const inkLabel = inkChoice?.getAttribute("aria-label").replace(/\s+ink$/i, "") || "Black";
  const suffix = placedNoteStamps.length ? " Tap the page to place another, or drag a stamp to edit it." : " Tap anywhere on the page to place it.";
  mobileStampPlacementCopy.textContent = `${stampLabel} · ${inkLabel} ink.${suffix}`;
}

function setMobileStampToolboxOpen(open, { restoreFocus = false } = {}) {
  if (!isMobileViewport()) return;
  mobileStampToolboxOpen = open;
  document.querySelector(".guestbook").classList.toggle("is-mobile-stamp-toolbox-open", open);
  mobileStampToolbox.setAttribute("aria-hidden", String(!open));
  if (open) {
    mobileStampToolbox.setAttribute("role", "dialog");
    mobileStampToolbox.setAttribute("aria-modal", "true");
    noteMessage.blur();
    mobileStampCloseButton.focus({ preventScroll: true });
  } else {
    mobileStampToolbox.removeAttribute("role");
    mobileStampToolbox.removeAttribute("aria-modal");
    if (restoreFocus) {
      const focusTarget = selectedStampName
        ? mobileStampPlacement.querySelector('[data-stamp-action="change"]')
        : mobileStampOpenButton;
      focusTarget.focus({ preventScroll: true });
    }
  }
}

function setMobileNoteKeyboardOpen(open) {
  if (!isMobileViewport()) return;
  if (open && mobileStampToolboxOpen) setMobileStampToolboxOpen(false);
  document.documentElement.classList.toggle("is-mobile-note-keyboard-open", open);
  document.body.classList.toggle("is-mobile-note-keyboard-open", open);
  document.querySelector(".guestbook").classList.toggle("is-mobile-note-keyboard-open", open);
  updateMobileKeyboardInset();
}

function updateMobileKeyboardInset() {
  const guestbook = document.querySelector(".guestbook");
  if (!isMobileViewport() || !guestbook.classList.contains("is-mobile-note-keyboard-open")) {
    guestbook.style.removeProperty("--mobile-keyboard-inset");
    return;
  }
  const viewport = window.visualViewport;
  const inset = viewport ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
  guestbook.style.setProperty("--mobile-keyboard-inset", `${inset}px`);
}

function clearNoteStampSelection({ deselectPlaced = false } = {}) {
  selectedStampName = null;
  document.querySelectorAll(".stamp-choice").forEach((choice) => {
    choice.classList.remove("selected");
    choice.setAttribute("aria-pressed", "false");
  });
  noteStampLayer.querySelector(".note-stamp-cursor-preview")?.remove();
  noteWritingPage.classList.remove("placing-note-stamp");
  if (deselectPlaced) {
    activePlacedNoteStamp = null;
    placedNoteStamps.forEach(paintNoteStamp);
  }
  updateMobileStampPlacement();
}

function stampAsset(name, color = selectedInkColor) {
  const variant = inkStampVariants.get(color) || "black";
  return `assets/stamps/${name}-${variant}.png`;
}

function stampTintFilter(color = selectedInkColor) {
  return color === "#d9ad43"
    ? "brightness(0) saturate(100%) invert(72%) sepia(53%) saturate(645%) hue-rotate(3deg) brightness(94%) contrast(90%)"
    : "";
}

function updateNoteInk(swatch) {
  const color = swatch.style.getPropertyValue("--ink").trim();
  selectedInkColor = color;
  document.querySelectorAll(".stamp-choice").forEach((stamp) => {
    const image = stamp.querySelector(".stamp-tint");
    image.src = stampAsset(stamp.dataset.stampName, color);
    image.style.filter = stampTintFilter(color);
  });
}

function pagePoint(event) {
  const rect = noteStampLayer.getBoundingClientRect();
  const margin = isMobileViewport() ? 1 : 4;
  return {
    x: clamp((event.clientX - rect.left) / Math.max(1, rect.width) * 100, margin, 100 - margin),
    y: clamp((event.clientY - rect.top) / Math.max(1, rect.height) * 100, margin, 100 - margin),
  };
}

function paintNoteStamp(stamp) {
  stamp.element.style.left = `${stamp.x}%`;
  stamp.element.style.top = `${stamp.y}%`;
  stamp.element.style.width = `${stamp.width}px`;
  stamp.element.style.transform = `translate(-50%, -50%) rotate(${stamp.rotation}deg)`;
  stamp.element.classList.toggle("is-active", activePlacedNoteStamp === stamp.id);
  if (stamp.reviewElement) {
    const pageWidth = noteStampLayer.clientWidth || 1;
    stamp.reviewElement.style.left = `${stamp.x}%`;
    stamp.reviewElement.style.top = `${stamp.y}%`;
    stamp.reviewElement.style.width = `${stamp.width / pageWidth * 100}%`;
    stamp.reviewElement.style.transform = `translate(-50%, -50%) rotate(${stamp.rotation}deg)`;
  }
}

function placeNoteStampAt(x, y) {
  const id = `note-stamp-${++placedNoteStampSequence}`;
  const element = document.createElement("div");
  element.className = "placed-note-stamp";
  element.setAttribute("role", "group");
  element.setAttribute("aria-label", `${selectedStampName} stamp. Drag to move; use the top handle to rotate and bottom handle to resize.`);
  const image = document.createElement("img");
  image.src = stampAsset(selectedStampName, selectedInkColor);
  image.alt = `${selectedStampName} stamp`;
  image.draggable = false;
  image.style.filter = stampTintFilter(selectedInkColor);
  const rotateHandle = document.createElement("button");
  rotateHandle.className = "note-stamp-handle note-stamp-rotate";
  rotateHandle.type = "button";
  rotateHandle.setAttribute("aria-label", "Rotate stamp");
  rotateHandle.textContent = "↻";
  const resizeHandle = document.createElement("button");
  resizeHandle.className = "note-stamp-handle note-stamp-resize";
  resizeHandle.type = "button";
  resizeHandle.setAttribute("aria-label", "Resize stamp");
  const deleteHandle = document.createElement("button");
  deleteHandle.className = "note-stamp-delete";
  deleteHandle.type = "button";
  deleteHandle.setAttribute("aria-label", "Remove this stamp");
  deleteHandle.textContent = "×";
  element.append(image, rotateHandle, resizeHandle, deleteHandle);
  noteStampLayer.append(element);

  const stamp = { id, name: selectedStampName, color: selectedInkColor, x, y, width: 92, rotation: 0, element };
  const reviewElement = document.createElement("img");
  reviewElement.className = "review-placed-stamp";
  reviewElement.src = stampAsset(stamp.name, stamp.color);
  reviewElement.alt = "";
  reviewElement.style.filter = stampTintFilter(stamp.color);
  reviewStampLayer.append(reviewElement);
  stamp.reviewElement = reviewElement;
  placedNoteStamps.push(stamp);
  deleteHandle.addEventListener("click", (event) => {
    event.stopPropagation();
    stamp.element.remove();
    stamp.reviewElement.remove();
    placedNoteStamps.splice(placedNoteStamps.indexOf(stamp), 1);
    if (activePlacedNoteStamp === stamp.id) activePlacedNoteStamp = null;
    placedNoteStamps.forEach(paintNoteStamp);
    updateMobileStampPlacement();
  });
  activePlacedNoteStamp = id;
  placedNoteStamps.forEach(paintNoteStamp);
  noteStampLayer.querySelector(".note-stamp-cursor-preview")?.remove();
  if (isMobileViewport()) {
    updateMobileStampPlacement();
  } else {
    clearNoteStampSelection();
  }
  return stamp;
}

noteWritingPage.addEventListener("pointermove", (event) => {
  if (!selectedStampName || event.target.closest(".placed-note-stamp")) return;
  let preview = noteStampLayer.querySelector(".note-stamp-cursor-preview");
  if (!preview) {
    preview = document.createElement("img");
    preview.className = "note-stamp-cursor-preview";
    preview.alt = "";
    preview.setAttribute("aria-hidden", "true");
    noteStampLayer.append(preview);
  }
  preview.src = stampAsset(selectedStampName, selectedInkColor);
  preview.style.filter = stampTintFilter(selectedInkColor);
  const point = pagePoint(event);
  preview.style.left = `${point.x}%`;
  preview.style.top = `${point.y}%`;
});
noteWritingPage.addEventListener("pointerleave", () => {
  noteStampLayer.querySelector(".note-stamp-cursor-preview")?.remove();
});
noteWritingPage.addEventListener("pointerdown", (event) => {
  if (!isMobileViewport() || selectedStampName || event.target.closest(".mobile-stamp-ui, .mobile-note-keyboard-done, .placed-note-stamp")) return;
  if (document.activeElement !== noteMessage) noteMessage.focus();
}, true);
noteWritingPage.addEventListener("pointerdown", (event) => {
  if (!isMobileViewport() || !selectedStampName || event.target.closest(".mobile-stamp-ui, .mobile-note-keyboard-done, .placed-note-stamp")) return;
  event.preventDefault();
  event.stopPropagation();
  const point = pagePoint(event);
  placeNoteStampAt(point.x, point.y);
}, true);
noteWritingPage.addEventListener("click", (event) => {
  if (isMobileViewport()) return;
  if (event.target.closest(".mobile-stamp-ui")) return;
  if (!selectedStampName || event.target.closest(".placed-note-stamp")) return;
  event.preventDefault();
  event.stopPropagation();
  const point = pagePoint(event);
  placeNoteStampAt(point.x, point.y);
}, true);

noteStampLayer.addEventListener("pointerdown", (event) => {
  const element = event.target.closest(".placed-note-stamp");
  if (!element) return;
  event.preventDefault();
  event.stopPropagation();
  const stamp = placedNoteStamps.find((item) => item.element === element);
  if (!stamp) return;
  activePlacedNoteStamp = stamp.id;
  placedNoteStamps.forEach(paintNoteStamp);
  if (isMobileViewport() && selectedStampName) clearNoteStampSelection();
  if (event.target.closest(".note-stamp-delete")) return;
  const action = event.target.closest(".note-stamp-handle")?.classList.contains("note-stamp-rotate")
    ? "rotate"
    : event.target.closest(".note-stamp-handle")?.classList.contains("note-stamp-resize") ? "resize" : "move";
  const rect = noteWritingPage.getBoundingClientRect();
  const centerX = rect.left + stamp.x / 100 * rect.width;
  const centerY = rect.top + stamp.y / 100 * rect.height;
  const startAngle = Math.atan2(event.clientY - centerY, event.clientX - centerX) * 180 / Math.PI;
  const startDistance = Math.hypot(event.clientX - centerX, event.clientY - centerY);
  const start = { x: stamp.x, y: stamp.y, rotation: stamp.rotation, width: stamp.width, centerX, centerY, startAngle, startDistance, action };
  const move = (moveEvent) => {
    const pageRect = noteWritingPage.getBoundingClientRect();
    if (start.action === "move") {
      const margin = isMobileViewport() ? 1 : 4;
      stamp.x = clamp(start.x + (moveEvent.clientX - event.clientX) / pageRect.width * 100, margin, 100 - margin);
      stamp.y = clamp(start.y + (moveEvent.clientY - event.clientY) / pageRect.height * 100, margin, 100 - margin);
    } else if (start.action === "rotate") {
      const angle = Math.atan2(moveEvent.clientY - start.centerY, moveEvent.clientX - start.centerX) * 180 / Math.PI;
      stamp.rotation = start.rotation + angle - start.startAngle;
    } else {
      const distance = Math.hypot(moveEvent.clientX - start.centerX, moveEvent.clientY - start.centerY);
      stamp.width = clamp(start.width + (distance - start.startDistance) * 1.7, 42, Math.min(240, pageRect.width * .72));
    }
    paintNoteStamp(stamp);
  };
  const finish = () => {
    document.removeEventListener("pointermove", move);
    document.removeEventListener("pointerup", finish);
    document.removeEventListener("pointercancel", finish);
  };
  document.addEventListener("pointermove", move);
  document.addEventListener("pointerup", finish, { once: true });
  document.addEventListener("pointercancel", finish, { once: true });
});

document.addEventListener("pointerdown", (event) => {
  if (!activePlacedNoteStamp || event.target.closest(".placed-note-stamp")) return;
  activePlacedNoteStamp = null;
  placedNoteStamps.forEach(paintNoteStamp);
}, true);

document.querySelectorAll(".crayon-swatch").forEach((swatch) => {
  swatch.addEventListener("click", () => {
    document.querySelectorAll(".crayon-swatch").forEach((item) => {
      item.classList.remove("selected");
      item.setAttribute("aria-pressed", "false");
    });
    swatch.classList.add("selected");
    swatch.setAttribute("aria-pressed", "true");
    updateNoteInk(swatch);
    updateMobileStampPlacement();
  });
});
updateNoteInk(document.querySelector(".crayon-swatch.selected"));
if (isMobileViewport()) setMobileStampToolboxOpen(false);
else mobileStampToolbox.removeAttribute("aria-hidden");
updateMobileStampPlacement();

mobileStampOpenButton.addEventListener("click", () => setMobileStampToolboxOpen(true));
mobileStampCloseButton.addEventListener("click", () => setMobileStampToolboxOpen(false, { restoreFocus: true }));
mobileStampToolbox.addEventListener("click", (event) => {
  if (event.target === mobileStampToolbox) setMobileStampToolboxOpen(false, { restoreFocus: true });
});

const mobileStampDrawerGrip = mobileStampToolbox.querySelector(".mobile-stamp-drawer-grip");
let mobileStampDrawerTouchY = null;
mobileStampDrawerGrip.addEventListener("pointerdown", (event) => {
  mobileStampDrawerTouchY = event.clientY;
  mobileStampDrawerGrip.setPointerCapture(event.pointerId);
});
mobileStampDrawerGrip.addEventListener("pointerup", (event) => {
  if (mobileStampDrawerTouchY !== null && event.clientY - mobileStampDrawerTouchY > 55) {
    setMobileStampToolboxOpen(false, { restoreFocus: true });
  }
  mobileStampDrawerTouchY = null;
});
mobileStampDrawerGrip.addEventListener("pointercancel", () => { mobileStampDrawerTouchY = null; });

mobileStampPlacement.addEventListener("click", (event) => {
  const action = event.target.closest("[data-stamp-action]")?.dataset.stampAction;
  if (!action) return;
  if (action === "add" || action === "change") {
    setMobileStampToolboxOpen(true);
  } else if (action === "cancel") {
    clearNoteStampSelection({ deselectPlaced: true });
    mobileStampOpenButton.focus({ preventScroll: true });
  } else if (action === "done") {
    clearNoteStampSelection({ deselectPlaced: true });
    noteMessage.focus();
  }
});

document.querySelector(".mobile-note-keyboard-done").addEventListener("click", () => noteMessage.blur());

document.querySelectorAll(".stamp-choice").forEach((stamp) => {
  stamp.addEventListener("click", () => {
    if (isMobileViewport() && document.querySelector(".guestbook").classList.contains("is-mobile-notes-page")) {
      document.querySelectorAll(".stamp-choice").forEach((item) => {
        item.classList.remove("selected");
        item.setAttribute("aria-pressed", "false");
      });
      selectedStampName = stamp.dataset.stampName;
      stamp.classList.add("selected");
      stamp.setAttribute("aria-pressed", "true");
      activePlacedNoteStamp = null;
      placedNoteStamps.forEach(paintNoteStamp);
      noteStampLayer.querySelector(".note-stamp-cursor-preview")?.remove();
      noteWritingPage.classList.add("placing-note-stamp");
      setMobileStampToolboxOpen(false);
      updateMobileStampPlacement();
      mobileStampPlacement.querySelector('[data-stamp-action="done"]').focus({ preventScroll: true });
      return;
    }

    const togglingOff = selectedStampName === stamp.dataset.stampName;
    document.querySelectorAll(".stamp-choice").forEach((item) => {
      item.classList.remove("selected");
      item.setAttribute("aria-pressed", "false");
    });
    selectedStampName = togglingOff ? null : stamp.dataset.stampName;
    if (selectedStampName) {
      stamp.classList.add("selected");
      stamp.setAttribute("aria-pressed", "true");
    }
    noteStampLayer.querySelector(".note-stamp-cursor-preview")?.remove();
    noteWritingPage.classList.toggle("placing-note-stamp", Boolean(selectedStampName));
    updateNoteInk(document.querySelector(".crayon-swatch.selected"));
    updateMobileStampPlacement();
  });
});

noteMessage.addEventListener("focus", () => {
  if (!isMobileViewport()) return;
  if (mobileStampToolboxOpen) setMobileStampToolboxOpen(false);
  if (selectedStampName) clearNoteStampSelection({ deselectPlaced: true });
  setMobileNoteKeyboardOpen(true);
});
noteMessage.addEventListener("blur", () => setMobileNoteKeyboardOpen(false));
window.visualViewport?.addEventListener("resize", updateMobileKeyboardInset);
window.visualViewport?.addEventListener("scroll", updateMobileKeyboardInset);
window.addEventListener("resize", updateMobileKeyboardInset);

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (mobileStampToolboxOpen) {
    setMobileStampToolboxOpen(false, { restoreFocus: true });
  } else if (selectedStampName) {
    clearNoteStampSelection({ deselectPlaced: true });
  }
});

noteMessage.addEventListener("input", () => {
  if (noteMessage.value.length > 650) noteMessage.value = noteMessage.value.slice(0, 650);
  reviewNoteBody.textContent = noteMessage.value.trim() || "Hope you are doing well. Add a note and a stamp to remember where we met and the little things along the way.";
});

const photoCanvas = document.getElementById("photo-canvas");
const photoLayer = document.getElementById("photo-layer");
const photoUpload = document.getElementById("photo-upload");
const photoAddButton = document.getElementById("photo-add-button");
const photoStatus = document.getElementById("photo-status");
const reviewPhotoCanvas = document.getElementById("review-photo-canvas");
const photos = [];
const photoElements = new Map();
let selectedPhotoId = null;
let photoSequence = 0;
let photoOrder = 0;
let dragState = null;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const photoMaxWidth = (photo) => photo.aspect > 1 ? 82 : 68;

function setPhotoStyle(photo, element) {
  element.style.left = `${photo.x}%`;
  element.style.top = `${photo.y}%`;
  element.style.width = `${photo.width}%`;
  element.style.aspectRatio = photo.aspect;
  element.style.transform = `translate(-50%, -50%) rotate(${photo.rotation}deg)`;
  element.style.zIndex = String(photo.order);
}

function selectPhoto(id) {
  selectedPhotoId = id;
  const selected = photos.find((photo) => photo.id === id);
  if (selected) {
    selected.order = ++photoOrder;
    setPhotoStyle(selected, photoElements.get(id));
    setPhotoStyle(selected, selected.reviewElement);
  }
  photos.forEach((photo, index) => {
    const element = photoElements.get(photo.id);
    if (!element) return;
    element.classList.toggle("is-selected", photo.id === id);
    element.setAttribute("aria-label", `Photo ${index + 1}. Drag to arrange. Use the bottom-right corner to resize, top-right corner to rotate, and top-left button to remove. Use arrow keys to move it. ${photo.id === id ? "Selected." : ""}`);
  });
  if (selected) photoStatus.textContent = `Photo ${photos.indexOf(selected) + 1} selected. Use the bottom-right corner to resize, the top-right corner to rotate, and × at the top-left to remove it.`;
  else if (photos.length) photoStatus.textContent = "No photo selected. Tap a photo to select it.";
}

function addPhotoToReview(photo) {
  const element = document.createElement("div");
  element.className = "placed-photo review-placed-photo";
  element.setAttribute("aria-hidden", "true");
  const image = document.createElement("img");
  image.src = photo.src;
  image.alt = "";
  element.append(image);
  reviewPhotoCanvas.append(element);
  photo.reviewElement = element;
  setPhotoStyle(photo, element);
}

function createPhoto(file, src, aspect) {
  const id = `photo-${++photoSequence}`;
  const index = photos.length;
  const positions = [[50, 50], [43, 43], [59, 54], [43, 61], [59, 39], [50, 67]];
  const rotations = [-3, 4, -6, 2, 5, -2];
  const [x, y] = positions[index % positions.length];
  const photo = {
    id,
    src,
    name: file.name,
    aspect: clamp(aspect, .52, 1.8),
    x,
    y,
    width: 43 - (index % 3) * 3,
    rotation: rotations[index % rotations.length],
    order: ++photoOrder,
  };
  const element = document.createElement("div");
  element.className = "placed-photo";
  element.dataset.photoId = id;
  element.tabIndex = 0;
  element.setAttribute("role", "group");
  const image = document.createElement("img");
  image.src = src;
  image.alt = `Uploaded photo ${index + 1}`;
  image.draggable = false;
  const resizeHandle = document.createElement("span");
  resizeHandle.className = "photo-resize-handle";
  resizeHandle.setAttribute("aria-hidden", "true");
  const rotateHandle = document.createElement("span");
  rotateHandle.className = "photo-rotate-handle";
  rotateHandle.setAttribute("aria-hidden", "true");
  const deleteHandle = document.createElement("button");
  deleteHandle.className = "photo-delete-handle";
  deleteHandle.type = "button";
  deleteHandle.setAttribute("aria-label", "Remove this photo");
  deleteHandle.textContent = "×";
  element.append(image, resizeHandle, rotateHandle, deleteHandle);

  deleteHandle.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    removePhoto(id);
  });

  element.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (event.target.closest(".photo-delete-handle")) return;
    event.preventDefault();
    selectPhoto(id);
    const bounds = photoCanvas.getBoundingClientRect();
    const centerX = bounds.left + (photo.x / 100) * bounds.width;
    const centerY = bounds.top + (photo.y / 100) * bounds.height;
    dragState = {
      id,
      mode: event.target.closest(".photo-resize-handle") ? "resize" : event.target.closest(".photo-rotate-handle") ? "rotate" : "move",
      startX: event.clientX,
      startY: event.clientY,
      x: photo.x,
      y: photo.y,
      width: photo.width,
      rotation: photo.rotation,
      centerX,
      centerY,
      startAngle: Math.atan2(event.clientY - centerY, event.clientX - centerX),
      bounds,
    };
    element.setPointerCapture(event.pointerId);
  });

  element.addEventListener("pointermove", (event) => {
    if (!dragState || dragState.id !== id) return;
    const dx = event.clientX - dragState.startX;
    const dy = event.clientY - dragState.startY;
    if (dragState.mode === "resize") {
      photo.width = clamp(dragState.width + (dx / dragState.bounds.width) * 100, 18, photoMaxWidth(photo));
    } else if (dragState.mode === "rotate") {
      const angle = Math.atan2(event.clientY - dragState.centerY, event.clientX - dragState.centerX);
      let delta = angle - dragState.startAngle;
      if (delta > Math.PI) delta -= Math.PI * 2;
      if (delta < -Math.PI) delta += Math.PI * 2;
      photo.rotation = dragState.rotation + (delta * 180) / Math.PI;
    } else {
      photo.x = clamp(dragState.x + (dx / dragState.bounds.width) * 100, 8, 92);
      photo.y = clamp(dragState.y + (dy / dragState.bounds.height) * 100, 8, 92);
    }
    setPhotoStyle(photo, element);
    setPhotoStyle(photo, photo.reviewElement);
  });

  const stopDragging = () => { if (dragState?.id === id) dragState = null; };
  element.addEventListener("pointerup", stopDragging);
  element.addEventListener("pointercancel", stopDragging);
  element.addEventListener("lostpointercapture", stopDragging);
  element.addEventListener("keydown", (event) => {
    const move = event.shiftKey ? 3 : 1.5;
    if (event.key === "ArrowLeft") photo.x = clamp(photo.x - move, 8, 92);
    else if (event.key === "ArrowRight") photo.x = clamp(photo.x + move, 8, 92);
    else if (event.key === "ArrowUp") photo.y = clamp(photo.y - move, 8, 92);
    else if (event.key === "ArrowDown") photo.y = clamp(photo.y + move, 8, 92);
    else if (event.key === "+" || event.key === "=") photo.width = clamp(photo.width + 4, 18, photoMaxWidth(photo));
    else if (event.key === "-") photo.width = clamp(photo.width - 4, 18, 68);
    else if (event.key.toLowerCase() === "r") photo.rotation += 10;
    else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      removePhoto(id);
      return;
    } else return;
    event.preventDefault();
    setPhotoStyle(photo, element);
    setPhotoStyle(photo, photo.reviewElement);
  });

  photos.push(photo);
  photoElements.set(id, element);
  photoLayer.append(element);
  addPhotoToReview(photo);
  photoCanvas.classList.add("has-photos");
  reviewPhotoCanvas.parentElement.classList.add("has-photos");
  selectPhoto(id);
}

function removePhoto(id) {
  const index = photos.findIndex((photo) => photo.id === id);
  if (index < 0) return;
  photos[index].reviewElement?.remove();
  photoElements.get(id)?.remove();
  photoElements.delete(id);
  photos.splice(index, 1);
  const next = photos[Math.min(index, photos.length - 1)];
  if (next) selectPhoto(next.id);
  else {
    selectedPhotoId = null;
    photoCanvas.classList.remove("has-photos");
    reviewPhotoCanvas.parentElement.classList.remove("has-photos");
    photoStatus.textContent = "Photo removed. Tap the camera to add another.";
  }
}

function readPhoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error(`Could not open ${file.name}.`));
      image.onload = () => resolve({ src: reader.result, aspect: image.naturalWidth / image.naturalHeight });
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

document.getElementById("screen-photos").addEventListener("click", (event) => {
  if (event.target.closest(".placed-photo")) return;
  if (selectedPhotoId) selectPhoto(null);
});

photoAddButton.addEventListener("click", () => photoUpload.click());
photoUpload.addEventListener("change", async () => {
  const files = Array.from(photoUpload.files || []).filter((file) => file.type.startsWith("image/"));
  photoUpload.value = "";
  if (!files.length) return;
  let added = 0;
  for (const file of files) {
    try {
      const image = await readPhoto(file);
      createPhoto(file, image.src, image.aspect);
      added += 1;
    } catch (error) {
      photoStatus.textContent = error.message;
    }
  }
  if (added) photoStatus.textContent = `${added} photo${added === 1 ? "" : "s"} added. Drag to arrange them.`;
});

showScreen(screenNameFromHash(), { focus: false });
