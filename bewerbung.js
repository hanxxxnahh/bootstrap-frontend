// ==========================================================
// Bewerbungsformular
// Die Regeln stehen im HTML (required, pattern, min, ...).
// JavaScript ergänzt nur Komfort und die Prüfung der Datei.
// ==========================================================
(function () {
  const form = document.getElementById("bewerbung");
  const success = document.getElementById("success");
  const fileInput = document.getElementById("lebenslauf");
  const fileError = document.getElementById("lebenslauf-error");
  const motivation = document.getElementById("motivation");
  const MAX_FILE = 5 * 1024 * 1024; // 5 MB

  // Eigene Darstellung statt der Browser-Sprechblasen.
  // Ohne JavaScript prüft der Browser weiterhin selbst.
  form.noValidate = true;

  // Geburtsdatum: mindestens 14 Jahre alt (ausgehend von heute)
  const limit = new Date();
  limit.setFullYear(limit.getFullYear() - 14);
  const pad = function (n) { return String(n).padStart(2, "0"); };
  document.getElementById("geburtsdatum").max =
    `${limit.getFullYear()}-${pad(limit.getMonth() + 1)}-${pad(limit.getDate())}`;

  // Leerzeichen am Anfang und Ende entfernen
  form.querySelectorAll('input[type="text"], input[type="tel"], input[type="url"]').forEach(function (input) {
    input.addEventListener("change", function () { input.value = input.value.trim(); });
  });

  // Datei: "accept" filtert nur den Auswahldialog, darum zusätzlich prüfen
  fileInput.addEventListener("change", function () {
    const file = fileInput.files[0];
    let message = "";
    if (file && !file.name.toLowerCase().endsWith(".pdf")) message = "Nur PDF-Dateien sind erlaubt.";
    else if (file && file.size > MAX_FILE) message = "Die Datei ist grösser als 5 MB.";
    fileInput.setCustomValidity(message);
    fileError.textContent = message || "Bitte lade deinen Lebenslauf als PDF hoch.";
    update();
  });
  ["dragenter", "dragover"].forEach(function (name) {
    fileInput.addEventListener(name, function () { fileInput.classList.add("dragging"); });
  });
  ["dragleave", "drop"].forEach(function (name) {
    fileInput.addEventListener(name, function () { fileInput.classList.remove("dragging"); });
  });

  // Fortschritt: Pflichtfelder zählen (Radio-Gruppen nur einmal)
  const requiredNames = Array.from(new Set(
    Array.from(form.querySelectorAll("[required]")).map(function (el) { return el.name; })
  ));

  function isDone(name) {
    const el = form.querySelector(`[name="${name}"]`);
    // minlength selbst mitprüfen, auch bei automatisch eingefügtem Text
    return el.validity.valid && (!el.minLength || el.minLength < 0 || el.value.length >= el.minLength);
  }

  function update() {
    const done = requiredNames.filter(isDone).length;
    const percent = Math.round((done / requiredNames.length) * 100);
    const bar = document.querySelector(".apply-aside .progress");
    bar.setAttribute("aria-valuenow", percent);
    bar.firstElementChild.style.width = `${percent}%`;
    document.getElementById("progress-text").textContent =
      `${done} von ${requiredNames.length} Pflichtfeldern ausgefüllt`;

    // Häkchen setzen, wenn ein ganzer Abschnitt stimmt
    document.querySelectorAll(".steps a").forEach(function (link) {
      const section = document.getElementById(link.dataset.section);
      const complete = Array.from(section.querySelectorAll("input, textarea"))
        .every(function (el) { return el.validity.valid && (!el.required || isDone(el.name)); });
      link.classList.toggle("done", complete);
      link.querySelector(".step-state").textContent = complete ? " (vollständig)" : "";
    });

    document.getElementById("motivation-count").textContent =
      `${motivation.value.length} / ${motivation.maxLength}`;
  }

  form.addEventListener("input", update);
  form.addEventListener("change", update);

  form.addEventListener("submit", function (event) {
    form.classList.add("was-validated"); // Bootstrap: alle Zustände anzeigen

    if (!form.checkValidity()) {
      event.preventDefault();
      const first = form.querySelector("input:invalid, textarea:invalid");
      first.focus({ preventScroll: true });
      first.closest(".col-12, [class*='col-']").scrollIntoView({ behavior: "smooth", block: "center" });
      document.getElementById("form-alert").textContent = "Bitte prüfe die markierten Felder.";
      return;
    }

    // Sobald im HTML ein action-Attribut steht, wird normal abgeschickt
    if (form.hasAttribute("action")) return;

    event.preventDefault();
    form.hidden = true;
    success.hidden = false;
    success.focus({ preventScroll: true });
    success.scrollIntoView({ block: "start" });
  });

  document.getElementById("back-btn").addEventListener("click", function () {
    success.hidden = true;
    form.hidden = false;
    form.querySelector('[type="submit"]').focus();
  });

  update();
})();
