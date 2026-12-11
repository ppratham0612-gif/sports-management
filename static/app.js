const API = "/api/events";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

let events = [];

const els = {
  form: document.getElementById("event-form"),
  formTitle: document.getElementById("form-title"),
  formError: document.getElementById("form-error"),
  submitBtn: document.getElementById("submit-btn"),
  cancelBtn: document.getElementById("cancel-btn"),
  id: document.getElementById("event-id"),
  name: document.getElementById("name"),
  sport: document.getElementById("sport"),
  date: document.getElementById("event_date"),
  time: document.getElementById("event_time"),
  venue: document.getElementById("venue"),
  capacity: document.getElementById("capacity"),
  list: document.getElementById("event-list"),
  empty: document.getElementById("empty"),
  summary: document.getElementById("summary"),
  search: document.getElementById("search"),
  sportFilter: document.getElementById("sport-filter"),
  timeFilter: document.getElementById("time-filter"),
};

// ---------- API helper ----------
async function api(path = "", options = {}) {
  const res = await fetch(API + path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Try again.");
  return data;
}

async function loadEvents() {
  try {
    events = await api();
    render();
  } catch (err) {
    els.summary.textContent = "Couldn't load events. Is the server running?";
  }
}

// ---------- Helpers ----------
function todayISO() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatTime(t) {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${suffix}`;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function showError(message) {
  els.formError.textContent = message;
  els.formError.hidden = !message;
}

// ---------- Rendering ----------
function updateSportFilter() {
  const current = els.sportFilter.value;
  const sports = [...new Set(events.map((e) => e.sport))].sort();
  els.sportFilter.replaceChildren(new Option("All sports", ""));
  sports.forEach((s) => els.sportFilter.append(new Option(s, s)));
  els.sportFilter.value = sports.includes(current) ? current : "";
}

function filteredEvents() {
  const q = els.search.value.trim().toLowerCase();
  const sport = els.sportFilter.value;
  const when = els.timeFilter.value;
  const today = todayISO();

  return events.filter((e) => {
    if (sport && e.sport !== sport) return false;
    if (when === "upcoming" && e.event_date < today) return false;
    if (when === "past" && e.event_date >= today) return false;
    if (q && !(e.name + " " + e.venue).toLowerCase().includes(q)) return false;
    return true;
  });
}

function buildLane(ev) {
  const today = todayISO();
  const [year, month, day] = ev.event_date.split("-").map(Number);
  const full = ev.participants >= ev.capacity;

  const li = el("li", "lane" + (ev.event_date < today ? " past" : ""));

  const dateBlock = el("div", "date-block");
  dateBlock.append(el("span", "day", String(day)), el("span", "mon", MONTHS[month - 1]));
  dateBlock.title = String(year);

  const body = el("div", "lane-body");
  body.append(el("h3", "", ev.name));

  const meta = el("p", "meta");
  meta.append(el("span", "sport-tag", ev.sport));
  const details = [formatTime(ev.event_time), ev.venue].filter(Boolean).join(" at ");
  meta.append(document.createTextNode(details));
  body.append(meta);

  const spots = el("div", "spots");
  const bar = el("div", "spots-bar");
  const fill = el("div", "spots-fill" + (full ? " full" : ""));
  fill.style.width = Math.min(100, (ev.participants / ev.capacity) * 100) + "%";
  bar.append(fill);
  spots.append(bar, el("div", "spots-text", `${ev.participants} of ${ev.capacity} spots taken`));
  body.append(spots);

  const actions = el("div", "lane-actions");
  const joinBtn = el("button", "btn primary small", full ? "Full" : "Register");
  joinBtn.disabled = full;
  joinBtn.addEventListener("click", () => changeRegistration(ev.id, "register"));

  const leaveBtn = el("button", "btn ghost small", "Unregister");
  leaveBtn.disabled = ev.participants === 0;
  leaveBtn.addEventListener("click", () => changeRegistration(ev.id, "unregister"));

  const editBtn = el("button", "btn ghost small", "Edit");
  editBtn.addEventListener("click", () => startEdit(ev));

  const delBtn = el("button", "btn danger small", "Delete");
  delBtn.addEventListener("click", () => removeEvent(ev));

  actions.append(joinBtn, leaveBtn, editBtn, delBtn);
  li.append(dateBlock, body, actions);
  return li;
}

function render() {
  updateSportFilter();
  const upcoming = events.filter((e) => e.event_date >= todayISO()).length;
  els.summary.textContent = events.length
    ? `${upcoming} upcoming of ${events.length} total events`
    : "No events yet";

  const visible = filteredEvents();
  els.list.replaceChildren(...visible.map(buildLane));
  els.empty.hidden = visible.length > 0;
}

// ---------- Actions ----------
async function changeRegistration(id, action) {
  try {
    const updated = await api(`/${id}/${action}`, { method: "POST" });
    events = events.map((e) => (e.id === id ? updated : e));
    render();
  } catch (err) {
    alert(err.message);
  }
}

async function removeEvent(ev) {
  if (!confirm(`Delete "${ev.name}"? This can't be undone.`)) return;
  try {
    await api(`/${ev.id}`, { method: "DELETE" });
    events = events.filter((e) => e.id !== ev.id);
    if (els.id.value === String(ev.id)) resetForm();
    render();
  } catch (err) {
    alert(err.message);
  }
}

function startEdit(ev) {
  els.id.value = ev.id;
  els.name.value = ev.name;
  els.sport.value = ev.sport;
  els.date.value = ev.event_date;
  els.time.value = ev.event_time;
  els.venue.value = ev.venue;
  els.capacity.value = ev.capacity;
  els.formTitle.textContent = "Edit event";
  els.submitBtn.textContent = "Save changes";
  els.cancelBtn.hidden = false;
  showError("");
  els.name.focus();
  els.form.scrollIntoView({ behavior: "smooth", block: "start" });
}

function resetForm() {
  els.form.reset();
  els.id.value = "";
  els.capacity.value = 20;
  els.formTitle.textContent = "Add an event";
  els.submitBtn.textContent = "Add event";
  els.cancelBtn.hidden = true;
  showError("");
}

els.form.addEventListener("submit", async (e) => {
  e.preventDefault();
  showError("");

  const payload = {
    name: els.name.value,
    sport: els.sport.value,
    event_date: els.date.value,
    event_time: els.time.value,
    venue: els.venue.value,
    capacity: els.capacity.value,
  };
  const editingId = els.id.value;

  try {
    if (editingId) {
      const updated = await api(`/${editingId}`, { method: "PUT", body: JSON.stringify(payload) });
      events = events.map((ev) => (ev.id === updated.id ? updated : ev));
    } else {
      const created = await api("", { method: "POST", body: JSON.stringify(payload) });
      events.push(created);
      events.sort((a, b) => (a.event_date + a.event_time).localeCompare(b.event_date + b.event_time));
    }
    resetForm();
    render();
  } catch (err) {
    showError(err.message);
  }
});

els.cancelBtn.addEventListener("click", resetForm);
[els.search, els.sportFilter, els.timeFilter].forEach((control) =>
  control.addEventListener("input", render)
);

loadEvents();