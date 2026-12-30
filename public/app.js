const $ = (selector) => document.querySelector(selector);
const state = { mode: "login", user: null, projects: [], csrf: "" };
const notice = $("#notice");

function showNotice(message, isError = false) {
  notice.textContent = message;
  notice.classList.toggle("error", isError);
  notice.hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function hideNotice() { notice.hidden = true; }
async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    ...options,
    headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) }
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "The request could not be completed.");
  return data;
}
async function refreshCsrf() {
  const data = await request("/api/csrf");
  state.csrf = data.csrfToken;
}
async function api(path, method = "GET", body) {
  const options = { method };
  if (body !== undefined) options.body = JSON.stringify(body);
  if (method !== "GET") {
    if (!state.csrf) await refreshCsrf();
    options.headers = { "x-csrf-token": state.csrf };
  }
  return request(path, options);
}
function switchView(view) {
  const names = ["overview", "projects", "deployments", "services", "account"];
  names.forEach(name => {
    const section = name === "overview" ? $("#dashboard") : $("#view-" + name);
    if (section) section.hidden = name !== view;
  });
  $("#crumb").textContent = view[0].toUpperCase() + view.slice(1);
  document.querySelectorAll(".nav-link").forEach(button => button.classList.toggle("active", button.dataset.view === view));
  $("#page-title").innerHTML = view === "overview" ? 'Build something <em>brilliant.</em>' : view[0].toUpperCase() + view.slice(1);
  $("#page-subtitle").textContent = view === "overview" ? "A simple starting point for managing your cloud projects." : "Your NexCloud workspace.";
  $("#sidebar").classList.remove("open");
}
function projectCard(project) {
  const card = document.createElement("article");
  card.className = "project-card";
  const head = document.createElement("div"); head.className = "project-card-head";
  const glyph = document.createElement("span"); glyph.className = "project-glyph"; glyph.textContent = "▦";
  const title = document.createElement("h3"); title.textContent = project.name;
  head.append(glyph, title);
  const description = document.createElement("p"); description.textContent = project.description || "No description added.";
  const meta = document.createElement("div"); meta.className = "project-meta"; meta.textContent = "PROJECT · " + new Date(project.created_at).toLocaleDateString();
  card.append(head, description, meta);
  return card;
}
function renderProjects() {
  $("#project-count").textContent = state.projects.length;
  for (const target of [$("#recent-projects"), $("#all-projects")]) {
    target.replaceChildren();
    const list = target === $("#recent-projects") ? state.projects.slice(0, 4) : state.projects;
    if (!list.length) {
      const empty = document.createElement("div"); empty.className = "empty-projects";
      const title = document.createElement("b"); title.textContent = "No projects yet";
      const copy = document.createElement("span"); copy.textContent = "Create your first project to get started.";
      empty.append(title, copy); target.append(empty);
    } else list.forEach(project => target.append(projectCard(project)));
  }
}
function setSignedIn(user) {
  state.user = user;
  $("#auth-panel").hidden = Boolean(user);
  $("#dashboard").hidden = !user;
  $("#side-email").textContent = user?.email || "Guest workspace";
  $("#side-state").textContent = user ? "Signed in" : "Not signed in";
  $("#avatar").textContent = user?.email?.[0]?.toUpperCase() || "G";
  $("#account-email").textContent = user?.email || "—";
  $("#new-project-top").hidden = !user;
  if (!user) {
    state.projects = [];
    renderProjects();
  }
}
async function loadWorkspace() {
  const result = await api("/api/projects");
  state.projects = result.projects || [];
  renderProjects();
}
function openProjectDialog() {
  if (!state.user) return showNotice("Sign in before creating a project.", true);
  $("#project-dialog").showModal();
  $("#project-name").focus();
}
document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => switchView(button.dataset.view)));
$("#menu-toggle").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
$("#account-button").addEventListener("click", () => state.user ? switchView("account") : showNotice("Sign in to view your account."));
$("#new-project").addEventListener("click", openProjectDialog);
$("#new-project-top").addEventListener("click", openProjectDialog);
$("#close-dialog").addEventListener("click", () => $("#project-dialog").close());
$("#cancel-project").addEventListener("click", () => $("#project-dialog").close());
$("#delete-account-button").addEventListener("click", async () => {
  const confirmation = window.prompt("This permanently deletes your NexCloud account and projects. Type DELETE to confirm.");
  if (confirmation !== "DELETE") {
    if (confirmation !== null) showNotice("Account deletion cancelled. Type DELETE exactly to confirm.", true);
    return;
  }
  const button = $("#delete-account-button");
  button.disabled = true;
  button.textContent = "Deleting…";
  try {
    await api("/api/auth/account", "DELETE");
    state.csrf = "";
    setSignedIn(null);
    await refreshCsrf();
    switchView("overview");
    showNotice("Your NexCloud account and associated workspace data have been deleted.");
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = "Delete account";
  }
});
$("#logout-button").addEventListener("click", async () => {
  try {
    await api("/api/auth/logout", "POST");
    state.csrf = "";
    setSignedIn(null);
    await refreshCsrf();
    switchView("overview");
    showNotice("You have signed out.");
  } catch (error) { showNotice(error.message, true); }
});
document.querySelectorAll(".auth-tab").forEach(button => button.addEventListener("click", () => {
  state.mode = button.dataset.mode;
  document.querySelectorAll(".auth-tab").forEach(tab => tab.classList.toggle("selected", tab === button));
  $("#auth-submit").textContent = state.mode === "login" ? "Sign in" : "Create account";
  $("#password").autocomplete = state.mode === "login" ? "current-password" : "new-password";
}));
$("#auth-form").addEventListener("submit", async event => {
  event.preventDefault(); hideNotice();
  const submit = $("#auth-submit"); submit.disabled = true; submit.textContent = "Please wait…";
  try {
    const result = await api(state.mode === "login" ? "/api/auth/login" : "/api/auth/register", "POST", {
      email: $("#email").value.trim(), password: $("#password").value
    });
    setSignedIn(result.user);
    await loadWorkspace();
    switchView("overview");
    showNotice(state.mode === "register" ? "Account created. Email verification is not enabled in this preview." : "Welcome back. You're signed in.");
    $("#password").value = "";
  } catch (error) { showNotice(error.message, true); }
  finally { submit.disabled = false; submit.textContent = state.mode === "login" ? "Sign in" : "Create account"; }
});
$("#project-form").addEventListener("submit", async event => {
  event.preventDefault(); hideNotice();
  const button = $("#project-form button[type=submit]"); button.disabled = true;
  try {
    const result = await api("/api/projects", "POST", {
      name: $("#project-name").value.trim(), description: $("#project-description").value.trim()
    });
    state.projects.unshift(result.project);
    renderProjects();
    $("#project-dialog").close(); $("#project-form").reset();
    switchView("projects"); showNotice("Project created.");
  } catch (error) { showNotice(error.message, true); }
  finally { button.disabled = false; }
});
async function boot() {
  try {
    await refreshCsrf();
    try {
      const result = await request("/api/auth/me");
      setSignedIn(result.user);
      await loadWorkspace();
    } catch (error) {
      if (!["Authentication required", "Session expired"].includes(error.message)) throw error;
      setSignedIn(null);
    }
  } catch (error) {
    showNotice("NexCloud could not reach its API. Check the server and database configuration.", true);
  }
}
boot();