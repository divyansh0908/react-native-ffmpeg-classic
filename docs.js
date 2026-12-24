const $ = (s) => document.querySelector(s);
const all = (s) => [...document.querySelectorAll(s)];
function theme(dark) {
  document.documentElement.classList.toggle("dark", dark);
  $("#theme").textContent = dark ? "☀" : "☾";
}
theme(localStorage.getItem("forge-theme") === "dark");
$("#theme").onclick = () => {
  theme(!document.documentElement.classList.contains("dark"));
  localStorage.setItem("forge-theme", document.documentElement.className);
};
$("#menu").onclick = () => {
  $("#menu").setAttribute("aria-expanded", $("nav").classList.toggle("open"));
};
const dialog = $("dialog"),
  field = $("dialog input");
function results() {
  const query = field.value.toLowerCase().trim();
  const list = $("dialog section");
  list.replaceChildren();
  for (const [key, title, group, content] of docsIndex) {
    const chunks = content.split(/^## /m);
    let match = (title + " " + group).toLowerCase().includes(query)
      ? 0
      : chunks.findIndex((c) => c.toLowerCase().includes(query));
    if (match < 0) continue;
    const section = match ? chunks[match].split("\n")[0] : "";
    const link = document.createElement("a");
    link.href =
      key +
      ".html" +
      (section
        ? "#" +
          section
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/-$/, "")
        : "");
    link.textContent = title + (section ? " · " + section : "");
    const label = document.createElement("small");
    label.textContent = group;
    link.append(label);
    list.append(link);
  }
  if (!list.children.length)
    list.textContent = "No matching pages. Try “trim” or “plugin”.";
}
$("#search").onclick = () => {
  field.value = "";
  results();
  dialog.showModal();
  field.focus();
};
$("#close").onclick = () => dialog.close();
field.oninput = results;
field.onkeydown = (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    dialog.close();
    return;
  }
  if (e.key === "Enter") $("section a")?.click();
  if (e.key === "ArrowDown") {
    e.preventDefault();
    $("section a")?.focus();
  }
};
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    $("#search").click();
  }
  if (e.key === "Escape" && $("nav.open")) $("#menu").click();
});
for (const button of all(".copy"))
  button.onclick = async () => {
    const code = button.closest(".sample").querySelector("code");
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.textContent = "Copied!";
    } catch {
      window.getSelection().selectAllChildren(code);
      button.textContent = "Selected";
    }
    setTimeout(() => (button.textContent = "Copy"), 1800);
  };
function highlight() {
  const heads = all("h2");
  const current =
    heads.filter((h) => h.getBoundingClientRect().top < 130).pop() || heads[0];
  for (const a of all(".toc a"))
    a.classList.toggle("current", a.hash === "#" + current.id);
}
highlight();
window.addEventListener("scroll", highlight, { passive: true });
if ($("#editor")) {
  const start = $("#start"),
    end = $("#end");
  const numbers = all("#editor + .sample .s4");
  function update(event) {
    if (+start.value >= +end.value) {
      if (event.target === start) start.value = +end.value - 100;
      else end.value = +start.value + 100;
    }
    const a = +start.value,
      b = +end.value;
    const format = (ms) => (ms / 1000).toFixed(1) + "s";
    $(".selection").style.inset =
      "0 " + (100 - b / 100) + "% 0 " + a / 100 + "%";
    $(".times strong").textContent = format(b - a) + " selected";
    all("output").forEach((el, i) => (el.value = format(i ? b : a)));
    numbers.forEach((el, i) => (el.textContent = i ? b : a));
  }
  start.oninput = end.oninput = update;
  update();
}
