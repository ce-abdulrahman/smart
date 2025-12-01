// ===== Configuration =====

// localStorage key
const STORAGE_KEY = "smart_vocab_items_v1";

// Review timing (milliseconds)
const BASE_REVIEW_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const REVIEW_CHECK_INTERVAL_MS = 60 * 1000; // check every 1 minute
const MASTERED_THRESHOLD = 3; // reviews needed to mark mastered

// Speech language hints (you can adapt to your preferred languages)
const ENGLISH_LANG_HINT = "en";
const TRANSLATION_LANG_HINT = "ar"; // or "ku" if available in voices

// ===== State =====
let items = [];
let currentFilter = "all";
let currentReviewItemId = null;
let notificationDismissedUntil = 0;

// ===== Utility: Storage =====
function loadItems() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed;
  } catch (e) {
    console.error("Failed to load items", e);
    return [];
  }
}

function saveItems() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

// ===== Utility: IDs and time =====
function createId() {
  return "itm_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
}

// ===== Speech synthesis =====
function getVoiceMatching(langHint) {
  const synth = window.speechSynthesis;
  if (!synth) return null;
  const voices = synth.getVoices();
  if (!voices || voices.length === 0) return null;
  const lower = langHint.toLowerCase();
  let voice = voices.find((v) => v.lang.toLowerCase().startsWith(lower));
  if (!voice) {
    voice = voices.find((v) => v.lang.toLowerCase().includes(lower));
  }
  return voice || null;
}

function speakText(text, langHint) {
  if (!("speechSynthesis" in window)) {
    alert("Speech synthesis is not supported in this browser.");
    return;
  }
  if (!text || text.trim().length === 0) return;

  const synth = window.speechSynthesis;
  const utter = new SpeechSynthesisUtterance(text);
  if (langHint) {
    utter.lang = langHint;
    const voice = getVoiceMatching(langHint);
    if (voice) {
      utter.voice = voice;
    }
  }
  synth.cancel();
  synth.speak(utter);
}

// ===== Rendering =====
function updateSummary() {
  const total = items.length;
  const newCount = items.filter((i) => i.status === "new").length;
  const learningCount = items.filter((i) => i.status === "learning").length;
  const masteredCount = items.filter((i) => i.status === "mastered").length;

  document.getElementById("summary-total").textContent = total;
  document.getElementById("summary-new").textContent = newCount;
  document.getElementById("summary-learning").textContent = learningCount;
  document.getElementById("summary-mastered").textContent = masteredCount;

  const now = Date.now();
  const due = items.filter((i) => i.nextReviewTime && i.nextReviewTime <= now && i.status !== "mastered");

  const summaryReview = document.getElementById("summary-review");
  if (due.length === 0) {
    summaryReview.textContent = "No items are due for review at the moment.";
  } else {
    summaryReview.textContent = `You have ${due.length} item(s) due for review.`;
  }
}

function renderItems() {
  const listEl = document.getElementById("items-list");
  const emptyMsg = document.getElementById("empty-message");

  listEl.innerHTML = "";

  let visibleItems = items;
  if (currentFilter !== "all") {
    visibleItems = items.filter((i) => i.status === currentFilter);
  }

  if (visibleItems.length === 0) {
    emptyMsg.style.display = "block";
  } else {
    emptyMsg.style.display = "none";
  }

  visibleItems.forEach((item) => {
    const card = document.createElement("article");
    card.className = "item-card";
    if (item.status === "mastered") {
      card.classList.add("item-mastered");
    }
    card.dataset.id = item.id;

    const main = document.createElement("div");
    main.className = "item-main";

    const english = document.createElement("div");
    english.className = "item-english";
    english.textContent = item.english;

    const translation = document.createElement("div");
    translation.className = "item-translation";
    translation.textContent = item.translation;

    const note = document.createElement("div");
    note.className = "item-note";
    note.textContent = item.note ? item.note : "No note provided.";

    main.appendChild(english);
    main.appendChild(translation);
    main.appendChild(note);

    const meta = document.createElement("div");
    meta.className = "item-meta";

    const statusBadge = document.createElement("span");
    statusBadge.className = "status-badge";
    if (item.status === "new") statusBadge.classList.add("status-new");
    if (item.status === "learning") statusBadge.classList.add("status-learning");
    if (item.status === "mastered") statusBadge.classList.add("status-mastered");
    statusBadge.textContent =
      item.status === "new" ? "New" : item.status === "learning" ? "Learning" : "Mastered";

    const actions = document.createElement("div");
    actions.className = "item-actions";

    const speakEnBtn = document.createElement("button");
    speakEnBtn.className = "btn ghost-btn small-btn";
    speakEnBtn.textContent = "🔊 EN";
    speakEnBtn.dataset.action = "speak-en";

    const speakTrBtn = document.createElement("button");
    speakTrBtn.className = "btn ghost-btn small-btn";
    speakTrBtn.textContent = "🔊 TR";
    speakTrBtn.dataset.action = "speak-tr";

    const reviewBtn = document.createElement("button");
    reviewBtn.className = "btn secondary-btn small-btn";
    reviewBtn.textContent = "Review";
    reviewBtn.dataset.action = "review";

    const editBtn = document.createElement("button");
    editBtn.className = "btn ghost-btn small-btn";
    editBtn.textContent = "Edit";
    editBtn.dataset.action = "edit";

    const deleteBtn = document.createElement("button");
    deleteBtn.className = "btn ghost-btn small-btn";
    deleteBtn.textContent = "Delete";
    deleteBtn.dataset.action = "delete";

    actions.appendChild(speakEnBtn);
    actions.appendChild(speakTrBtn);
    actions.appendChild(reviewBtn);
    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);

    meta.appendChild(statusBadge);
    meta.appendChild(actions);

    card.appendChild(main);
    card.appendChild(meta);
    listEl.appendChild(card);
  });

  updateSummary();
}

// ===== Item operations =====
function addItem(english, translation, note) {
  const now = Date.now();
  const item = {
    id: createId(),
    english: english.trim(),
    translation: translation.trim(),
    note: (note || "").trim(),
    status: "new",
    reviewCount: 0,
    nextReviewTime: now + BASE_REVIEW_INTERVAL_MS,
    createdAt: now,
    updatedAt: now,
  };
  items.push(item);
  saveItems();
  renderItems();
}

function findItemById(id) {
  return items.find((i) => i.id === id);
}

function deleteItem(id) {
  items = items.filter((i) => i.id !== id);
  saveItems();
  renderItems();
}

function editItem(item) {
  const newEnglish = prompt("Edit English text:", item.english);
  if (newEnglish === null) return;

  const newTranslation = prompt("Edit translation:", item.translation);
  if (newTranslation === null) return;

  const newNote = prompt("Edit note (optional):", item.note || "");
  if (newNote === null) return;

  item.english = newEnglish.trim();
  item.translation = newTranslation.trim();
  item.note = newNote.trim();
  item.updatedAt = Date.now();
  saveItems();
  renderItems();
}

// ===== Review handling =====
function computeNextReviewTime(item, remembered) {
  const now = Date.now();
  if (remembered) {
    const step = Math.max(1, item.reviewCount);
    return now + step * BASE_REVIEW_INTERVAL_MS;
  } else {
    return now + BASE_REVIEW_INTERVAL_MS;
  }
}

function updateItemAfterReview(item, remembered) {
  if (remembered) {
    item.reviewCount = (item.reviewCount || 0) + 1;
    if (item.reviewCount >= MASTERED_THRESHOLD) {
      item.status = "mastered";
    } else if (item.status === "new") {
      item.status = "learning";
    }
  } else {
    item.reviewCount = Math.max(0, (item.reviewCount || 0) - 1);
    if (item.status === "mastered") {
      item.status = "learning";
    }
  }
  item.nextReviewTime = computeNextReviewTime(item, remembered);
  item.updatedAt = Date.now();
  saveItems();
  renderItems();
}

// ===== Notification system =====
function showNotification(dueCount) {
  const bar = document.getElementById("notification-bar");
  const textEl = document.getElementById("notification-text");
  textEl.textContent = `You have ${dueCount} vocabulary item(s) to review.`;
  bar.classList.remove("hidden");
}

function hideNotification() {
  const bar = document.getElementById("notification-bar");
  bar.classList.add("hidden");
}

function requestBrowserNotifications() {
  if (!("Notification" in window)) return;
  if (Notification.permission === "default") {
    Notification.requestPermission().catch(() => {});
  }
}

function showBrowserNotification(dueCount) {
  if (!("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  new Notification("Vocabulary Review", {
    body: `You have ${dueCount} item(s) ready for review.`,
    silent: false,
  });
}

function checkForDueItems() {
  const now = Date.now();
  const due = items.filter((i) => i.nextReviewTime && i.nextReviewTime <= now && i.status !== "mastered");

  const summaryReview = document.getElementById("summary-review");
  if (due.length === 0) {
    summaryReview.textContent = "No items are due for review at the moment.";
    hideNotification();
    return;
  } else {
    summaryReview.textContent = `You have ${due.length} item(s) due for review.`;
  }

  // If user dismissed notification recently, do not show again until some time passes
  if (now < notificationDismissedUntil) return;

  showNotification(due.length);
  showBrowserNotification(due.length);
}

// ===== Review modal UI =====
function openReviewModal(item) {
  currentReviewItemId = item.id;

  const modal = document.getElementById("review-modal");
  const englishEl = document.getElementById("review-english");
  const translationEl = document.getElementById("review-translation");
  const noteEl = document.getElementById("review-note");

  englishEl.textContent = item.english;
  translationEl.textContent = item.translation;
  translationEl.classList.add("blurred");
  noteEl.textContent = item.note || "No note provided.";

  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");
}

function closeReviewModal() {
  const modal = document.getElementById("review-modal");
  modal.classList.add("hidden");
  modal.setAttribute("aria-hidden", "true");
  currentReviewItemId = null;
}

// ===== Event handlers =====
document.addEventListener("DOMContentLoaded", () => {
  // Load items
  items = loadItems();
  renderItems();

  // Ensure voices are loaded for speech
  if ("speechSynthesis" in window) {
    window.speechSynthesis.onvoiceschanged = () => {};
  }

  requestBrowserNotifications();

  // Form submission
  const addForm = document.getElementById("add-form");
  addForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const englishInput = document.getElementById("english-input");
    const translationInput = document.getElementById("translation-input");
    const noteInput = document.getElementById("note-input");

    const english = englishInput.value.trim();
    const translation = translationInput.value.trim();
    const note = noteInput.value.trim();

    if (!english || !translation) return;

    addItem(english, translation, note);
    englishInput.value = "";
    translationInput.value = "";
    noteInput.value = "";
    englishInput.focus();
  });

  // Filter selection
  const filterSelect = document.getElementById("filter-select");
  filterSelect.addEventListener("change", () => {
    currentFilter = filterSelect.value;
    renderItems();
  });

  // Delegated actions in list
  const itemsList = document.getElementById("items-list");
  itemsList.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;

    const card = btn.closest(".item-card");
    if (!card) return;
    const id = card.dataset.id;
    const item = findItemById(id);
    if (!item) return;

    const action = btn.dataset.action;
    if (action === "speak-en") {
      speakText(item.english, ENGLISH_LANG_HINT);
    } else if (action === "speak-tr") {
      speakText(item.translation, TRANSLATION_LANG_HINT);
    } else if (action === "review") {
      openReviewModal(item);
    } else if (action === "edit") {
      editItem(item);
    } else if (action === "delete") {
      if (confirm("Delete this item?")) {
        deleteItem(id);
      }
    }
  });

  // Notification actions
  document.getElementById("notification-review-btn").addEventListener("click", () => {
    const now = Date.now();
    const due = items.filter((i) => i.nextReviewTime && i.nextReviewTime <= now && i.status !== "mastered");
    if (due.length > 0) {
      openReviewModal(due[0]);
    }
    hideNotification();
  });

  document.getElementById("notification-dismiss-btn").addEventListener("click", () => {
    notificationDismissedUntil = Date.now() + 5 * 60 * 1000; // 5 minutes
    hideNotification();
  });

  // Modal buttons
  document.getElementById("modal-close-btn").addEventListener("click", () => {
    closeReviewModal();
  });

  document.getElementById("review-toggle-translation").addEventListener("click", () => {
    const translationEl = document.getElementById("review-translation");
    translationEl.classList.toggle("blurred");
  });

  document.getElementById("review-speak-english").addEventListener("click", () => {
    if (!currentReviewItemId) return;
    const item = findItemById(currentReviewItemId);
    if (!item) return;
    speakText(item.english, ENGLISH_LANG_HINT);
  });

  document.getElementById("review-speak-translation").addEventListener("click", () => {
    if (!currentReviewItemId) return;
    const item = findItemById(currentReviewItemId);
    if (!item) return;
    speakText(item.translation, TRANSLATION_LANG_HINT);
  });

  document.getElementById("review-remember-btn").addEventListener("click", () => {
    if (!currentReviewItemId) return;
    const item = findItemById(currentReviewItemId);
    if (!item) return;
    updateItemAfterReview(item, true);
    closeReviewModal();
  });

  document.getElementById("review-forgot-btn").addEventListener("click", () => {
    if (!currentReviewItemId) return;
    const item = findItemById(currentReviewItemId);
    if (!item) return;
    updateItemAfterReview(item, false);
    closeReviewModal();
  });

  // Close modal when clicking backdrop
  document.getElementById("review-modal").addEventListener("click", (e) => {
    if (e.target.classList.contains("modal-backdrop")) {
      closeReviewModal();
    }
  });

  // Keyboard escape to close modal
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeReviewModal();
    }
  });

  // Initial review check and interval
  checkForDueItems();
  setInterval(checkForDueItems, REVIEW_CHECK_INTERVAL_MS);
});
