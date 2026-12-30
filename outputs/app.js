const screens = ["welcome", "photos", "notes", "review", "success"];
const screenLabels = {
  welcome: "Welcome",
  photos: "Photos",
  notes: "Notes and stamps",
  review: "Review",
  success: "Thank you",
};

let submissionConfirmed = false;

// Load the bundled and any configured licensed faces before turning a page.
// Failed fonts still settle so navigation remains available offline.
let journalFontsSettled = !document.fonts;
const journalFontsReady = document.fonts
  ? Promise.all(Array.from(document.fonts, (face) => face.load().catch(() => {})))
  : Promise.resolve();
let waitingForJournalFonts = false;
journalFontsReady.then(() => { journalFontsSettled = true; });

function screenNameFromHash() {
  const name = window.location.hash.slice(1).replace(/^screen-/, "");
  if (name === "success" && !submissionConfirmed) return "welcome";
  return screens.includes(name) ? name : "welcome";
}

let desktopReviewPrepared = false;
let mobileReviewPrepared = false;
let spineScreen = null;

function prepareMobileReview() {
  const content = document.querySelector(".mobile-review-content");
  const pages = [".review-photo-page", ".review-note-page"].map((selector) => {
    const page = document.querySelector(`#screen-review ${selector}`).cloneNode(true);
    page.removeAttribute("id");
    page.querySelectorAll("[id]").forEach((element) => element.removeAttribute("id"));
    return page;
  });
  pages[1].querySelector("textarea").value = noteMessage.value;
  content.replaceChildren(...pages);
  mobileReviewPrepared = true;
  return content;
}

// Fit the shared spread and its cover to the same left edge as the editor
// controls. The layout slot stays fixed while the book scales as a unit.
function syncMobileReviewPosition() {
  if (!window.matchMedia("(max-width: 719px)").matches) return;
  const guestbook = document.querySelector(".guestbook");
  const slot = document.querySelector("#screen-photos .photo-book-slot");
  if (!slot?.getClientRects().length) return;
  const width = slot.getBoundingClientRect().width;
  const styles = window.getComputedStyle(guestbook);
  const controlOffset = parseFloat(styles.getPropertyValue("--mobile-control-offset"));
  const coverBleed = parseFloat(styles.getPropertyValue("--mobile-cover-bleed"));
  if (!width || !Number.isFinite(controlOffset) || !Number.isFinite(coverBleed)) return;
  const scale = Math.min(1, (width - 2 * controlOffset) / (width + 2 * coverBleed));
  guestbook.style.setProperty("--mobile-review-scale", String(scale));

  // Center the book and its caption together between the fixed controls.
  // Measure the caption without moving it or changing the shared book slot.
  const progress = document.querySelector("#screen-review .progress");
  const actions = document.querySelector("#screen-review .step-actions");
  const thanks = document.querySelector("#screen-review .review-thank-you");
  if (!thanks?.getClientRects().length || !progress || !actions) return;
  const slotBounds = slot.getBoundingClientRect();
  const availableCenter = (progress.getBoundingClientRect().bottom + actions.getBoundingClientRect().top) / 2;
  const captionHeight = thanks.getBoundingClientRect().height;
  const captionGap = parseFloat(styles.getPropertyValue("--mobile-review-caption-gap"));
  if (!Number.isFinite(captionGap)) return;
  const offset = availableCenter - (slotBounds.top + slotBounds.height / 2) - (captionGap + captionHeight) / 2;
  guestbook.style.setProperty("--mobile-review-offset", `${offset}px`);
}

// The desktop book shares one stationary spine, including during both flips.
// Keep its geometry tied to the book only when the layout changes.
function syncBookSpine() {
  const guestbook = document.querySelector(".guestbook");
  const spine = guestbook.querySelector(".persistent-book-spine");
  const desktop = window.matchMedia("(min-width: 720px)").matches;
  const book = document.querySelector(spineScreen === "welcome"
    ? "#screen-welcome .welcome-spread"
    : spineScreen === "photos" ? "#screen-photos .photo-book" : "#screen-notes .notes-book");
  if (!desktop || !spineScreen || !book || !book.getClientRects().length) {
    guestbook.classList.remove("has-persistent-spine");
    return;
  }
  const bounds = book.getBoundingClientRect();
  const root = guestbook.getBoundingClientRect();
  const size = window.getComputedStyle(book);
  const width = parseFloat(size.width);
  const height = parseFloat(size.height);
  Object.assign(spine.style, {
    width: `${width}px`,
    height: `${height}px`,
    left: `${bounds.left + bounds.width / 2 - root.left - width / 2}px`,
    top: `${bounds.top + bounds.height / 2 - root.top - height / 2}px`,
  });
  guestbook.classList.add("has-persistent-spine");
}

function prepareDesktopReview() {
  const content = document.querySelector(".desktop-review-content");
  const photoPage = content.querySelector(".desktop-review-photos");
  const notePage = content.querySelector(".desktop-review-notes");
  const copy = (element) => {
    const clone = element.cloneNode(true);
    clone.removeAttribute("id");
    clone.querySelectorAll("[id]").forEach((child) => child.removeAttribute("id"));
    return clone;
  };
  const note = copy(document.querySelector("#screen-review .review-copy"));
  note.querySelector("textarea").value = noteMessage.value;
  photoPage.replaceChildren(copy(document.getElementById("review-photo-canvas")));
  notePage.replaceChildren(note, copy(document.getElementById("review-stamp-layer")));
  document.getElementById("desktop-review-summary").textContent =
    `${photos.length} photos. ${reviewStampLayer.children.length} stamps. ${noteMessage.value}`;
  desktopReviewPrepared = true;
  return content;
}

function setDesktopReviewControls(active) {
  const notes = document.getElementById("screen-notes");
  const progress = notes.querySelector(".progress");
  const dots = progress.querySelectorAll(".progress-dot");
  const lines = progress.querySelectorAll(".progress-line");
  dots[2].classList.toggle("is-filled", active);
  lines[1].classList.toggle("is-filled", active);
  progress.setAttribute("aria-label", active ? "Step 3 of 3" : "Step 2 of 3");
  progress.querySelector(".sr-only").textContent = active ? "Step 3 of 3: review" : "Step 2 of 3: notes and stamps";
  const [back, next] = notes.querySelectorAll(".step-actions button");
  back.dataset.go = active ? "notes" : "photos";
  next.querySelector("span").textContent = active ? "finish" : "next";
  if (active) {
    delete next.dataset.go;
    next.dataset.finish = "";
  } else {
    delete next.dataset.finish;
    next.dataset.go = "review";
  }
  document.getElementById("desktop-review-title").hidden = !active;
  document.getElementById("desktop-review-summary").hidden = !active;
  document.querySelector(".notes-stamps-page").inert = active;
  document.querySelector(".notes-writing-page").inert = active;
  notes.setAttribute("aria-labelledby", active ? "desktop-review-title" : "notes-title");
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

// The existing animation uses the small spread and a scale transform.
// Switch to that equivalent geometry before starting a transition, so the
// animation can run unchanged. Restore the sharp layout after it finishes.
function prepareMobileEditorAnimation(signal) {
  const guestbook = document.querySelector(".guestbook");
  const book = document.querySelector("#screen-photos .photo-book");
  guestbook.classList.add("is-preparing-mobile-editor-animation", "is-mobile-editor-legacy");
  void book.offsetWidth;
  guestbook.classList.remove("is-preparing-mobile-editor-animation");
  const restore = () => guestbook.classList.remove("is-mobile-editor-legacy");
  signal?.addEventListener("abort", restore, { once: true });
  return restore;
}

function showScreen(name, { push = false, focus = true } = {}) {
  const target = submissionConfirmed ? "success" : screens.includes(name) ? name : "welcome";
  if (target === "review") reviewNoteBody.value = noteMessage.value;
  const mobile = window.matchMedia("(max-width: 719px)").matches;
  const desktopReview = !mobile && target === "review";
  const mobileBookMode = mobile && (target === "photos" || target === "notes" || target === "review");
  const mobilePhotoView = mobileBookMode && target === "photos";
  const mobileNotesView = mobileBookMode && target === "notes";
  const mobileReviewView = mobileBookMode && target === "review";
  const guestbook = document.querySelector(".guestbook");
  if (desktopReview && !desktopReviewPrepared) prepareDesktopReview();
  if (!desktopReview) desktopReviewPrepared = false;
  if (mobileReviewView && !mobileReviewPrepared) prepareMobileReview();
  if (!mobileReviewView) mobileReviewPrepared = false;
  guestbook.classList.toggle("is-desktop-review", desktopReview);
  setDesktopReviewControls(desktopReview);
  placeNotesPageForMobile(mobileBookMode);
  guestbook.classList.toggle("is-mobile-book-mode", mobileBookMode);
  guestbook.classList.toggle("is-mobile-photo-page", mobilePhotoView);
  guestbook.classList.toggle("is-mobile-notes-page", mobileNotesView);
  guestbook.classList.toggle("is-mobile-review-page", mobileReviewView);
  const mobileReviewContent = document.querySelector(".mobile-review-content");
  mobileReviewContent.inert = !mobileReviewView;
  mobileReviewContent.setAttribute("aria-hidden", String(!mobileReviewView));
  if (mobile && !mobileNotesView) {
    setMobileStampToolboxOpen(false);
    setMobileNoteKeyboardOpen(false);
    if (selectedStampName) clearNoteStampSelection({ deselectPlaced: true });
  }
  const photoPage = document.querySelector("#screen-photos .photo-entry-page");
  const mobileNotesPage = document.getElementById("mobile-notes-page-content");
  if (photoPage) {
    photoPage.inert = mobileNotesView || mobileReviewView;
    photoPage.toggleAttribute("aria-hidden", mobileNotesView || mobileReviewView);
  }
  if (mobileNotesPage) {
    mobileNotesPage.inert = !mobileNotesView;
    mobileNotesPage.toggleAttribute("aria-hidden", !mobileNotesView);
  }
  for (const screen of screens) {
    const section = document.getElementById(`screen-${screen}`);
    const sharedPhotoScreen = mobileBookMode && screen === "photos";
    const sharedNotesScreen = desktopReview && screen === "notes";
    const visible = (screen === target && !(desktopReview && screen === "review")) || sharedPhotoScreen || sharedNotesScreen;
    section.hidden = !visible;
    section.inert = !visible;
    if (visible) section.removeAttribute("aria-hidden");
    section.classList.toggle("is-current", visible);
  }
  if (mobileReviewView) syncMobileReviewPosition();
  spineScreen = target;
  syncBookSpine();
  if (mobileBookMode) {
    document.getElementById("screen-photos").setAttribute("aria-labelledby", mobileReviewView ? "review-title" : mobileNotesView ? "notes-title" : "photos-title");
  } else {
    document.getElementById("screen-photos").setAttribute("aria-labelledby", "photos-title");
  }

  document.title = `${screenLabels[target]} · Celeste’s Travel Journal`;
  if (push && window.location.hash !== `#${target}`) {
    window.history.pushState({ screen: target }, "", `#${target}`);
  }

  if (focus) {
    const heading = desktopReview ? document.getElementById("desktop-review-title") : target === "notes" && mobileNotesView
      ? document.getElementById("notes-title")
      : document.querySelector(`#screen-${target} h1`);
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      heading.focus({ preventScroll: true });
    }
  }
}

let pageTurnTimer = null;
let cancelWelcomeTurn = null;
let cancelDesktopReviewTransition = null;
let cancelReverseStepTransition = null;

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
      if (mobile) cancelWelcomeTurn = null;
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
    if (event.target !== turningPage || !["right-page-turn", "right-page-turn-mobile"].includes(event.animationName)) return;
    turningPage.removeEventListener("animationend", handlePageTurnEnd);
    revealPhotoPage();
  };

  if (reducedMotion || !turningPage) {
    revealPhotoPage();
    return;
  }

  if (mobile) {
    cancelWelcomeTurn = () => {
      window.clearTimeout(pageTurnTimer);
      turningPage.removeEventListener("animationend", handlePageTurnEnd);
      guestbook.classList.remove("is-turning-to-photos", "has-flipped-to-photos", "is-zooming-to-mobile-photo");
      cancelWelcomeTurn = null;
    };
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
  const mobile = window.matchMedia("(max-width: 719px)").matches;

  if (reducedMotion || !turningPage) {
    showScreen("welcome", { push: true, focus: true });
    return;
  }

  window.clearTimeout(pageTurnTimer);
  photosScreen.inert = true;
  let restoreEditorLayout = () => {};
  const cleanUp = () => {
    window.clearTimeout(pageTurnTimer);
    turningPage.removeEventListener("animationend", handlePageTurnEnd);
    book.removeEventListener("transitionend", handleZoomEnd);
    guestbook.classList.remove("is-zooming-out-to-welcome", "is-turning-to-welcome");
    restoreEditorLayout();
    cancelWelcomeTurn = null;
  };
  const book = document.querySelector("#screen-photos .photo-book");
  const finish = () => {
    // On mobile, retire the outgoing book before releasing its 3D/zoom state.
    // Otherwise the filled reverse face can be recomposited at rest.
    if (mobile) {
      showScreen("welcome", { push: true, focus: true });
      cleanUp();
    } else {
      cleanUp();
      showScreen("welcome", { push: true, focus: true });
    }
  };
  const startFlip = () => {
    window.clearTimeout(pageTurnTimer);
    book.removeEventListener("transitionend", handleZoomEnd);
    welcomeScreen.hidden = false;
    welcomeScreen.inert = true;
    welcomeScreen.setAttribute("aria-hidden", "true");
    photosScreen.setAttribute("aria-hidden", "true");
    guestbook.classList.add("is-turning-to-welcome");
    turningPage.addEventListener("animationend", handlePageTurnEnd);
    pageTurnTimer = window.setTimeout(finishFlip, 1300);
  };
  const finishFlip = () => {
    turningPage.removeEventListener("animationend", handlePageTurnEnd);
    window.clearTimeout(pageTurnTimer);
    pageTurnTimer = window.setTimeout(finish, 190);
  };
  const handleZoomEnd = (event) => {
    if (event.target === book && event.propertyName === "transform") startFlip();
  };
  const handlePageTurnEnd = (event) => {
    if (event.target === turningPage && ["left-page-turn-back", "left-page-turn-back-mobile"].includes(event.animationName)) finishFlip();
  };
  cancelWelcomeTurn = cleanUp;

  if (mobile && book) {
    restoreEditorLayout = prepareMobileEditorAnimation();
    // Flush the current zoomed transform before starting the reverse transition.
    window.getComputedStyle(book).transform;
    book.addEventListener("transitionend", handleZoomEnd);
    guestbook.classList.add("is-zooming-out-to-welcome");
    pageTurnTimer = window.setTimeout(startFlip, 750);
  } else {
    startFlip();
  }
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
    const { signal, cleanUp } = beginReverseStep(["is-panning-to-notes", "has-panned-to-notes"]);
    prepareMobileEditorAnimation(signal);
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
    requestAnimationFrame(() => {
      if (!signal.aborted) guestbook.classList.add("has-panned-to-notes");
    });
    pageTurnTimer = window.setTimeout(() => {
      if (signal.aborted) return;
      showScreen("notes", { push: true, focus: true });
      cleanUp();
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

  if (!window.matchMedia("(max-width: 719px)").matches) {
    void reverseDesktopToPhotos();
    return;
  }

  const { signal, cleanUp } = beginReverseStep(["is-panning-to-photos", "has-panned-to-photos"]);
  prepareMobileEditorAnimation(signal);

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
  requestAnimationFrame(() => {
    if (!signal.aborted) guestbook.classList.add("has-panned-to-photos");
  });
  pageTurnTimer = window.setTimeout(() => {
    if (signal.aborted) return;
    showScreen("photos", { push: true, focus: true });
    cleanUp();
  }, 660);
}

function beginReverseStep(classes) {
  cancelReverseStepTransition?.();
  const guestbook = document.querySelector(".guestbook");
  const controller = new AbortController();
  const cleanUp = () => {
    controller.abort();
    window.clearTimeout(pageTurnTimer);
    guestbook.classList.remove(...classes);
    cancelReverseStepTransition = null;
  };
  cancelReverseStepTransition = cleanUp;
  return { signal: controller.signal, cleanUp };
}

async function reverseDesktopToPhotos() {
  const guestbook = document.querySelector(".guestbook");
  const photosScreen = document.getElementById("screen-photos");
  const notesScreen = document.getElementById("screen-notes");
  const { signal, cleanUp } = beginReverseStep(["is-fading-to-notes", "has-faded-to-notes", "is-returning-to-photos"]);
  photosScreen.hidden = false;
  photosScreen.inert = true;
  photosScreen.setAttribute("aria-hidden", "true");
  notesScreen.inert = true;
  notesScreen.setAttribute("aria-hidden", "true");
  guestbook.classList.add("is-fading-to-notes", "has-faded-to-notes", "is-returning-to-photos");
  // Start at the forward transition's end state before reversing it.
  const progress = notesScreen.querySelector(".progress");
  void progress.offsetWidth;
  const fade = waitForOpacityFade(progress, signal);
  guestbook.classList.remove("has-faded-to-notes");
  await fade;
  if (signal.aborted) return;
  showScreen("photos", { push: true, focus: true });
  cleanUp();
}

async function reverseReviewToNotes() {
  const guestbook = document.querySelector(".guestbook");
  const notesScreen = document.getElementById("screen-notes");
  const reviewScreen = document.getElementById("screen-review");
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    showScreen("notes", { push: true, focus: true });
    return;
  }

  if (window.matchMedia("(min-width: 720px)").matches) {
    const { signal, cleanUp } = beginReverseStep(["is-preparing-desktop-review", "has-desktop-review-content", "is-returning-from-desktop-review"]);
    notesScreen.inert = true;
    guestbook.classList.add("is-preparing-desktop-review", "has-desktop-review-content", "is-returning-from-desktop-review");
    guestbook.classList.remove("is-desktop-review");
    setDesktopReviewControls(false);
    const content = document.querySelector(".desktop-review-content");
    void content.offsetWidth;
    const fade = waitForOpacityFade(content, signal);
    guestbook.classList.remove("has-desktop-review-content");
    await fade;
    if (signal.aborted) return;
    showScreen("notes", { push: true, focus: true });
    cleanUp();
    return;
  }

  await transitionMobileReview(false);
}

async function waitForMobileTransition(element, properties, signal) {
  if (signal.aborted) return;
  // Flush the new styles so the browser has created the CSS transitions.
  void element.offsetWidth;
  const transitions = element.getAnimations().filter((animation) =>
    properties.includes(animation.transitionProperty));
  if (!transitions.length) return;

  let onAbort;
  const aborted = new Promise((resolve) => {
    onAbort = resolve;
    signal.addEventListener("abort", onAbort, { once: true });
  });
  await Promise.race([
    Promise.all(transitions.map((animation) => animation.finished.catch(() => {}))),
    aborted,
  ]);
  signal.removeEventListener("abort", onAbort);
}

async function fadeMobileReviewThanksOut(thanks, signal) {
  if (signal.aborted) return false;
  const opacity = window.getComputedStyle(thanks).opacity;
  const fade = thanks.animate([{ opacity }, { opacity: 0 }], {
    duration: 360,
    easing: "ease",
    fill: "both",
  });
  // Keep the final opacity in place until the review screen is hidden. Also
  // release the animation and inline style if navigation interrupts the zoom.
  signal.addEventListener("abort", () => {
    fade.cancel();
    thanks.style.removeProperty("opacity");
  }, { once: true });
  try {
    await fade.finished;
  } catch {
    return false;
  }
  if (signal.aborted) return false;
  thanks.style.opacity = "0";
  fade.cancel();
  return true;
}

async function playMobileReviewAnimation(element, frames, signal) {
  if (signal.aborted) return false;
  const animation = element.animate(frames, {
    duration: 360,
    easing: "ease",
    fill: "both",
  });
  const cancel = () => animation.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    await animation.finished;
    return !signal.aborted;
  } catch {
    return false;
  } finally {
    signal.removeEventListener("abort", cancel);
    animation.cancel();
  }
}

async function transitionMobileReview(toReview) {
  if (cancelReverseStepTransition) return;
  const guestbook = document.querySelector(".guestbook");
  const book = document.querySelector("#screen-photos .photo-book");
  const notesScreen = document.getElementById("screen-notes");
  const reviewScreen = document.getElementById("screen-review");
  const thanks = reviewScreen.querySelector(".review-thank-you");
  const { signal, cleanUp } = beginReverseStep([
    "is-mobile-book-transition", "is-preparing-mobile-review", "is-mobile-review-zoom-controlled",
  ]);
  let zoomStart;
  if (toReview) {
    const content = prepareMobileReview();
    await Promise.all(Array.from(content.querySelectorAll("img"), (image) => image.decode().catch(() => {})));
    if (signal.aborted) return;
    prepareMobileEditorAnimation(signal);
    // Hide the text before mounting Preview, and hold it in its layout slot.
    thanks.style.opacity = "0";
    signal.addEventListener("abort", () => thanks.style.removeProperty("opacity"), { once: true });
    const source = window.getComputedStyle(book);
    zoomStart = { transform: source.transform, transformOrigin: source.transformOrigin };
    guestbook.classList.add("is-mobile-review-zoom-controlled");
    guestbook.classList.add("is-preparing-mobile-review");
    reviewScreen.hidden = false;
    reviewScreen.inert = true;
    reviewScreen.setAttribute("aria-hidden", "true");
    syncMobileReviewPosition();
    notesScreen.inert = true;
  } else {
    reviewScreen.inert = true;
    // Do not change any book classes until the text is fully invisible.
    const fadedOut = await fadeMobileReviewThanksOut(thanks, signal);
    if (signal.aborted) return;
    if (!fadedOut) {
      cleanUp();
      showScreen("review", { focus: false });
      return;
    }
  }

  guestbook.classList.add("is-mobile-book-transition");
  // Commit the source geometry before changing the transform.
  void book.offsetWidth;
  if (toReview) {
    showScreen("review", { push: true, focus: false });
    guestbook.classList.remove("is-preparing-mobile-review");
    const target = window.getComputedStyle(book);
    const zoomEnd = { transform: target.transform, transformOrigin: target.transformOrigin };
    const zoomed = await playMobileReviewAnimation(book, [zoomStart, zoomEnd], signal);
    if (signal.aborted) return;
    if (zoomed) {
      // The underlying book styles are already at the final size and position.
      await playMobileReviewAnimation(thanks, [{ opacity: 0 }, { opacity: 1 }], signal);
      if (signal.aborted) return;
    }
  } else {
    guestbook.classList.remove("is-mobile-review-page");
    guestbook.classList.add("is-mobile-notes-page");
    await waitForMobileTransition(book, ["transform", "transform-origin"], signal);
  }
  if (signal.aborted) return;
  if (!toReview) showScreen("notes", { push: true, focus: true });
  else {
    const heading = document.getElementById("review-title");
    heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
  }
  cleanUp();
}

function waitForOpacityFade(element, signal) {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const finish = () => {
      window.clearTimeout(timer);
      element.removeEventListener("transitionend", onEnd);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const onEnd = (event) => {
      if (event.target === element && event.propertyName === "opacity") finish();
    };
    const timer = window.setTimeout(finish, 420);
    element.addEventListener("transitionend", onEnd);
    signal.addEventListener("abort", finish, { once: true });
  });
}

async function fadeDesktopToReview() {
  if (cancelDesktopReviewTransition) return;
  const guestbook = document.querySelector(".guestbook");
  const notesScreen = document.getElementById("screen-notes");
  const content = prepareDesktopReview();
  const controller = new AbortController();
  const { signal } = controller;
  const cleanUp = () => {
    controller.abort();
    guestbook.classList.remove("is-preparing-desktop-review", "has-desktop-review-content");
    cancelDesktopReviewTransition = null;
  };
  cancelDesktopReviewTransition = cleanUp;
  notesScreen.inert = true;
  guestbook.classList.add("is-preparing-desktop-review");

  // Decode the read-only layer while it is transparent and the book stays put.
  void content.offsetWidth;
  await Promise.all([
    ...Array.from(content.querySelectorAll("img"), (image) => image.decode().catch(() => {})),
    document.fonts?.ready,
  ]);
  if (signal.aborted) return;

  const fade = waitForOpacityFade(content, signal);
  guestbook.classList.add("has-desktop-review-content");
  await fade;
  if (signal.aborted) return;
  showScreen("review", { push: true, focus: true });
  cleanUp();
}

function fadeToReviewStep() {
  const guestbook = document.querySelector(".guestbook");
  const notesScreen = document.getElementById("screen-notes");
  const reviewScreen = document.getElementById("screen-review");
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    showScreen("review", { push: true, focus: true });
    return;
  }

  if (window.matchMedia("(min-width: 720px)").matches) {
    void fadeDesktopToReview();
    return;
  }

  void transitionMobileReview(true);
}

document.addEventListener("click", (event) => {
  if (event.target.closest("[data-finish]")) {
    document.getElementById("finish-button").click();
    return;
  }
  const button = event.target.closest("[data-go]");
  if (!button) return;
  event.preventDefault();
  if (!journalFontsSettled) {
    if (!waitingForJournalFonts) {
      waitingForJournalFonts = true;
      void journalFontsReady.then(() => {
        waitingForJournalFonts = false;
        if (button.isConnected && !button.closest("[hidden], [inert]")) button.click();
      });
    }
    return;
  }
  if (button.dataset.go === "photos") {
    if (!document.getElementById("screen-welcome").hidden) {
      if (!document.querySelector(".guestbook").classList.contains("is-turning-to-photos")) turnIntoPhotoStep();
      return;
    }
    if (!document.getElementById("screen-notes").hidden) {
      if (!cancelReverseStepTransition) turnBackToPhotosStep();
      return;
    }
  }
  if (button.dataset.go === "welcome" && !document.getElementById("screen-photos").hidden) {
    if (!cancelWelcomeTurn) turnBackToWelcome();
    return;
  }
  if (button.dataset.go === "notes" && (
    document.querySelector(".guestbook").classList.contains("is-desktop-review") ||
    !document.getElementById("screen-review").hidden
  )) {
    if (!cancelReverseStepTransition) void reverseReviewToNotes();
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

window.addEventListener("popstate", () => {
  cancelWelcomeTurn?.();
  cancelDesktopReviewTransition?.();
  cancelReverseStepTransition?.();
  showScreen(screenNameFromHash(), { focus: false });
  if (submissionConfirmed) window.history.replaceState({ screen: "success" }, "", "#success");
});
window.matchMedia("(max-width: 719px)").addEventListener("change", () => {
  cancelWelcomeTurn?.();
  cancelDesktopReviewTransition?.();
  cancelReverseStepTransition?.();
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

  mobileStampPlacementCopy.textContent = "Tap anywhere on the page to place your stamp";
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
      const focusTarget = selectedStampName ? mobileStampPlacement : mobileStampOpenButton;
      focusTarget.focus({ preventScroll: true });
    }
  }
}

let mobileEditorViewport = null;

function rememberMobileEditorViewport() {
  if (!isMobileViewport()) return;
  const guestbook = document.querySelector(".guestbook");
  if (guestbook.style.getPropertyValue("--mobile-editor-locked-viewport-height")) return;
  const height = parseFloat(window.getComputedStyle(guestbook).minHeight);
  if (height > 0) {
    mobileEditorViewport = {
      height,
      visibleHeight: window.visualViewport?.height ?? window.innerHeight,
      width: window.innerWidth,
    };
  }
}

function lockMobileEditorViewport() {
  if (!isMobileViewport()) return;
  const guestbook = document.querySelector(".guestbook");
  if (guestbook.style.getPropertyValue("--mobile-editor-locked-viewport-height")) return;
  if (!mobileEditorViewport) rememberMobileEditorViewport();
  if (!mobileEditorViewport) return;
  const screen = document.querySelector("#screen-notes");
  const content = document.querySelector("#screen-notes .notes-content");
  if (screen && content) {
    const top = content.getBoundingClientRect().top - screen.getBoundingClientRect().top;
    guestbook.style.setProperty("--mobile-notes-content-top", `${top}px`);
  }
  guestbook.style.setProperty("--mobile-editor-locked-viewport-height", `${mobileEditorViewport.height}px`);
  guestbook.classList.toggle("has-locked-mobile-editor", true);
}

function unlockMobileEditorViewport(guestbook) {
  guestbook.style.removeProperty("--mobile-editor-locked-viewport-height");
  guestbook.style.removeProperty("--mobile-notes-content-top");
  guestbook.classList.toggle("has-locked-mobile-editor", false);
}

function setMobileNoteKeyboardOpen(open) {
  if (!isMobileViewport()) return;
  if (open && mobileStampToolboxOpen) setMobileStampToolboxOpen(false);
  const guestbook = document.querySelector(".guestbook");
  if (open) lockMobileEditorViewport();
  document.documentElement.classList.toggle("is-mobile-note-keyboard-open", open);
  document.body.classList.toggle("is-mobile-note-keyboard-open", open);
  guestbook.classList.toggle("is-mobile-note-keyboard-open", open);
  updateMobileKeyboardInset();
}

function updateMobileKeyboardInset() {
  const guestbook = document.querySelector(".guestbook");
  if (!isMobileViewport()) {
    unlockMobileEditorViewport(guestbook);
    guestbook.style.removeProperty("--mobile-note-visible-height");
    return;
  }
  const viewport = window.visualViewport;
  const keyboardOpen = guestbook.classList.contains("is-mobile-note-keyboard-open");
  const visibleHeight = viewport?.height ?? window.innerHeight;
  // Blur can occur before the keyboard finishes closing. Keep the original
  // stage until the visual viewport has recovered.
  if (!keyboardOpen && mobileEditorViewport &&
      (visibleHeight >= mobileEditorViewport.visibleHeight - 2 ||
       Math.abs(window.innerWidth - mobileEditorViewport.width) > 40)) {
    unlockMobileEditorViewport(guestbook);
  }
  if (keyboardOpen) {
    const field = noteMessage.closest(".notes-message-field");
    const bottom = (viewport?.offsetTop ?? 0) + visibleHeight;
    const available = bottom - field.getBoundingClientRect().top - 8;
    guestbook.style.setProperty("--mobile-note-visible-height", `${Math.max(48, Math.floor(available))}px`);
  } else {
    guestbook.style.removeProperty("--mobile-note-visible-height");
    rememberMobileEditorViewport();
  }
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

// Keep the actual picker images mounted and decoded. Switching visibility
// avoids a new image request or a blank frame when the ink changes.
const stampPickerImages = new WeakMap();
function prepareStampPickerImages() {
  const variants = new Set(inkStampVariants.values());
  document.querySelectorAll(".stamp-choice").forEach((stamp) => {
    const original = stamp.querySelector(".stamp-tint");
    const images = new Map();
    for (const variant of variants) {
      const image = variant === "black" ? original : original.cloneNode(false);
      image.src = `assets/stamps/${stamp.dataset.stampName}-${variant}.png`;
      image.decoding = "sync";
      image.setAttribute("aria-hidden", "true");
      image.classList.toggle("is-ink-active", variant === "black");
      if (image !== original) stamp.append(image);
      images.set(variant, image);
      image.decode?.().catch(() => {});
    }
    stampPickerImages.set(stamp, images);
  });
}

function updateNoteInk(swatch) {
  const color = swatch.style.getPropertyValue("--ink").trim();
  selectedInkColor = color;
  const variant = inkStampVariants.get(color) || "black";
  document.querySelectorAll(".stamp-choice").forEach((stamp) => {
    const images = stampPickerImages.get(stamp);
    for (const [name, image] of images) {
      image.classList.toggle("is-ink-active", name === variant);
      image.style.filter = name === variant ? stampTintFilter(color) : "";
    }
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
    stamp.reviewElement.style.left = `${stamp.x}%`;
    stamp.reviewElement.style.top = `${stamp.y}%`;
    stamp.reviewElement.style.width = `${stamp.width}px`;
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

  const stamp = { id, name: selectedStampName, color: selectedInkColor, x, y, width: 92, rotation: 0, pageWidth: noteWritingPage.clientWidth || 372, element };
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
  clearNoteStampSelection();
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
  if (!isMobileViewport() || selectedStampName || event.target.closest(".mobile-stamp-ui, .placed-note-stamp")) return;
  if (document.activeElement !== noteMessage) noteMessage.focus();
}, true);
noteWritingPage.addEventListener("pointerdown", (event) => {
  if (!isMobileViewport() || !selectedStampName || event.target.closest(".mobile-stamp-ui, .placed-note-stamp")) return;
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
      stamp.pageWidth = noteWritingPage.clientWidth || stamp.pageWidth;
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
prepareStampPickerImages();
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
      mobileStampPlacement.focus({ preventScroll: true });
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

// Capture the layout before a touch can open the software keyboard.
noteMessage.addEventListener("pointerdown", lockMobileEditorViewport);
noteMessage.addEventListener("pointercancel", () => {
  if (!isMobileViewport() || document.activeElement === noteMessage) return;
  updateMobileKeyboardInset();
});
noteMessage.addEventListener("pointerup", () => {
  if (!isMobileViewport()) return;
  requestAnimationFrame(() => {
    if (document.activeElement !== noteMessage) updateMobileKeyboardInset();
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
window.visualViewport?.addEventListener("resize", rememberMobileEditorViewport);
window.addEventListener("resize", rememberMobileEditorViewport);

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
  reviewNoteBody.value = noteMessage.value;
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
let photoUploadGeneration = 0;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const photoMaxWidth = (photo) => photo.aspect > 1 ? 82 : 68;

function setPhotoStyle(photo, element) {
  element.style.left = `${photo.x}%`;
  element.style.top = `${photo.y}%`;
  element.style.width = `${photo.width}%`;
  element.style.aspectRatio = photo.aspect;
  element.style.transform = `translate(-50%, -50%) rotate(${photo.rotation}deg)`;
  element.style.zIndex = String(photo.order);
  element.style.setProperty("--photo-order", String(photo.order));
  element.style.setProperty("--photo-image-aspect", String(photo.imageAspect || photo.aspect));
}

function mobilePhotoSpace() {
  const point = (name) => {
    const rect = photoLayer.querySelector(`.photo-coordinate-${name}`).getBoundingClientRect();
    return { x: rect.left, y: rect.top };
  };
  return PhotoGeometry.pageSpace(point("origin"), point("right"), point("bottom"));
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
    aspect: isMobileViewport() ? aspect : clamp(aspect, .52, 1.8),
    imageAspect: aspect,
    x,
    y,
    width: 43 - (index % 3) * 3,
    rotation: rotations[index % rotations.length],
    order: ++photoOrder,
  };
  if (isMobileViewport()) {
    const space = mobilePhotoSpace();
    if (space && photoLayer.clientWidth) {
      const scale = space.width / photoLayer.clientWidth;
      const extraHeight = (15 - 10 / photo.imageAspect) * scale;
      const fit = PhotoGeometry.maxResizeWidth(
        0, 0, extraHeight, photo.imageAspect, photo.rotation,
        space.width * x / 100, space.height * y / 100, space.width, space.height
      );
      photo.width = Math.min(photo.width, Math.max(1, fit));
    }
  }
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
    if (dragState && isMobileViewport()) return;
    event.preventDefault();
    selectPhoto(id);
    const mode = event.target.closest(".photo-resize-handle") ? "resize" : event.target.closest(".photo-rotate-handle") ? "rotate" : "move";
    if (isMobileViewport()) {
      const space = mobilePhotoSpace();
      if (!space || !photoLayer.clientWidth || !photoLayer.clientHeight) return;
      const start = space.point(event.clientX, event.clientY);
      const centerX = space.width * photo.x / 100;
      const centerY = space.height * photo.y / 100;
      dragState = {
        id, pointerId: event.pointerId, mobile: true, mode, start,
        x: photo.x, y: photo.y, width: photo.width, rotation: photo.rotation,
        centerX, centerY,
        frameWidth: element.offsetWidth / photoLayer.clientWidth * space.width,
        frameHeight: element.offsetHeight / photoLayer.clientHeight * space.height,
        startAngle: Math.atan2(start.y - centerY, start.x - centerX),
      };
      element.setPointerCapture(event.pointerId);
      return;
    }
    const bounds = photoCanvas.getBoundingClientRect();
    const centerX = bounds.left + (photo.x / 100) * bounds.width;
    const centerY = bounds.top + (photo.y / 100) * bounds.height;
    dragState = {
      id,
      mode,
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
    if (dragState.mobile) {
      if (event.pointerId !== dragState.pointerId) return;
      const space = mobilePhotoSpace();
      if (!space) return;
      const point = space.point(event.clientX, event.clientY);
      const dx = point.x - dragState.start.x;
      const dy = point.y - dragState.start.y;
      if (dragState.mode === "resize") {
        const maxWidth = PhotoGeometry.maxResizeWidth(
          dragState.width, dragState.frameWidth, dragState.frameHeight, photo.imageAspect || photo.aspect,
          dragState.rotation, dragState.centerX, dragState.centerY, space.width, space.height
        );
        photo.width = clamp(PhotoGeometry.resizedWidth(
          dragState.width, dragState.frameWidth, dragState.frameHeight, dx, dy, dragState.rotation
        ), Math.min(18, dragState.width), Math.min(photoMaxWidth(photo), maxWidth));
      } else if (dragState.mode === "rotate") {
        const angle = Math.atan2(point.y - dragState.centerY, point.x - dragState.centerX);
        let delta = angle - dragState.startAngle;
        if (delta > Math.PI) delta -= Math.PI * 2;
        if (delta < -Math.PI) delta += Math.PI * 2;
        photo.rotation = dragState.rotation + delta * 180 / Math.PI;
      } else {
        const extent = PhotoGeometry.extent(dragState.frameWidth, dragState.frameHeight, dragState.rotation);
        photo.x = PhotoGeometry.constrainCenter(dragState.centerX + dx, extent.x, space.width, dragState.centerX) / space.width * 100;
        photo.y = PhotoGeometry.constrainCenter(dragState.centerY + dy, extent.y, space.height, dragState.centerY) / space.height * 100;
      }
      setPhotoStyle(photo, element);
      setPhotoStyle(photo, photo.reviewElement);
      return;
    }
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

  const stopDragging = (event) => {
    if (dragState?.id === id && (!dragState.mobile || dragState.pointerId === event.pointerId)) dragState = null;
  };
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
  const generation = photoUploadGeneration;
  const files = Array.from(photoUpload.files || []).filter((file) => file.type.startsWith("image/"));
  photoUpload.value = "";
  if (!files.length) return;
  let added = 0;
  for (const file of files) {
    try {
      const image = await readPhoto(file);
      if (generation !== photoUploadGeneration) return;
      createPhoto(file, image.src, image.aspect);
      added += 1;
    } catch (error) {
      if (generation !== photoUploadGeneration) return;
      photoStatus.textContent = error.message;
    }
  }
  if (added) photoStatus.textContent = `${added} photo${added === 1 ? "" : "s"} added. Drag to arrange them.`;
});

// Clear only the editor's working copy. Saved entries live in the server
// store or IndexedDB and are deliberately untouched here.
function resetGuestbookDraft() {
  photoUploadGeneration += 1;
  dragState = null;
  selectedPhotoId = null;
  photos.forEach((photo) => photo.reviewElement?.remove());
  photoElements.forEach((element) => element.remove());
  photos.length = 0;
  photoElements.clear();
  photoSequence = 0;
  photoOrder = 0;
  photoUpload.value = "";
  photoCanvas.classList.remove("has-photos");
  reviewPhotoCanvas.parentElement.classList.remove("has-photos");
  photoStatus.textContent = "";

  activePlacedNoteStamp = null;
  placedNoteStamps.forEach((stamp) => {
    stamp.element.remove();
    stamp.reviewElement?.remove();
  });
  placedNoteStamps.length = 0;
  placedNoteStampSequence = 0;
  clearNoteStampSelection({ deselectPlaced: true });
  noteMessage.value = "";
  reviewNoteBody.value = "";
  const blackInk = document.querySelector('.crayon-swatch[aria-label="Black ink"]');
  document.querySelectorAll(".crayon-swatch").forEach((swatch) => {
    swatch.classList.toggle("selected", swatch === blackInk);
    swatch.setAttribute("aria-pressed", String(swatch === blackInk));
  });
  if (blackInk) updateNoteInk(blackInk);
  setMobileStampToolboxOpen(false);
  setMobileNoteKeyboardOpen(false);
  document.querySelector(".mobile-review-content").replaceChildren();
  document.querySelector(".desktop-review-photos").replaceChildren();
  document.querySelector(".desktop-review-notes").replaceChildren();
  document.getElementById("desktop-review-summary").textContent = "";
  desktopReviewPrepared = false;
  mobileReviewPrepared = false;
}

rememberMobileEditorViewport();
showScreen(screenNameFromHash(), { focus: false });
window.addEventListener("resize", syncBookSpine);
window.addEventListener("resize", syncMobileReviewPosition);
document.fonts?.ready.then(syncBookSpine);
document.fonts?.ready.then(syncMobileReviewPosition);
