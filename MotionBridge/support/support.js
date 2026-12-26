const field = id => document.getElementById(id);
const canvas = document.querySelector("canvas");
const custom = field("custom");
const feedback = field("feedback");
const saveQr = field("save-qr");
let amountForCopy = "";

function updateTransfer() {
  const selected = document.querySelector('input[name="amount"]:checked').value;
  const isCustom = selected === "custom";
  field("custom-row").hidden = !isCustom;
  const raw = isCustom ? custom.value.trim() : selected;
  // Validate decimal digits before formatting so scientific notation and rounded fractions never enter the QR.
  const parts = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(raw);
  const decimal = parts && Number(parts[1]) + "." + (parts[2] || "").padEnd(2, "0");
  const valid = Boolean(decimal && decimal !== "0.00");
  custom.setAttribute("aria-invalid", String(!valid));
  field("invalid").hidden = valid;
  field("copy-amount").disabled = !valid;
  canvas.hidden = saveQr.hidden = !valid;
  feedback.textContent = "";
  field("amount").textContent = valid
    ? new Intl.NumberFormat(document.documentElement.lang, {style: "currency", currency: "EUR"}).format(Number(decimal))
    : "—";
  amountForCopy = valid ? new Intl.NumberFormat(document.documentElement.lang, {
    useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2
  }).format(Number(decimal)) : "";
  if (!valid) return;

  // EPC v2 leaves BIC, purpose and structured reference empty. The final field is free-text remittance.
  const payload = ["BCD", "002", "1", "SCT", "", field("name").textContent, field("iban").textContent,
    "EUR" + decimal, "", "", field("reference").textContent].join("\n");
  const code = qrcode(0, "M");
  code.addData(payload, "Byte");
  code.make();
  const count = code.getModuleCount();
  const scale = 8;
  canvas.width = canvas.height = (count + 8) * scale;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "black";
  for (let y = 0; y < count; y++) {
    for (let x = 0; x < count; x++) {
      if (code.isDark(y, x)) ctx.fillRect((4 + x) * scale, (4 + y) * scale, scale, scale);
    }
  }
}

document.querySelector("fieldset").addEventListener("change", updateTransfer);
custom.addEventListener("input", updateTransfer);
new MutationObserver(updateTransfer).observe(document.documentElement, {attributes: true, attributeFilter: ["lang"]});
for (const button of document.querySelectorAll("[data-copy]")) {
  button.hidden = false;
  button.addEventListener("click", async () => {
    let key = "copied";
    try {
      await navigator.clipboard.writeText(button.dataset.copy === "amount" ? amountForCopy : field(button.dataset.copy).textContent);
    } catch {
      key = "copyFailed";
    }
    const fallback = key === "copied" ? "Copied" : "Select the value and copy it manually.";
    feedback.textContent = window.i18next?.t("motionbridgeSupport." + key, {defaultValue: fallback}) || fallback;
  });
}
saveQr.addEventListener("click", () => canvas.toBlob(async blob => {
  const file = new File([blob], "MotionBridge-GiroCode.png", {type: "image/png"});
  // The share sheet can save to Photos or open the code in a banking app. Computers download the file.
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({files: [file]})) {
    try {
      await navigator.share({files: [file]});
      return;
    } catch (error) {
      if (error.name === "AbortError") return;
    }
  }
  const download = document.createElement("a");
  download.href = URL.createObjectURL(blob);
  download.download = file.name;
  download.click();
  setTimeout(() => URL.revokeObjectURL(download.href), 10000);
}, "image/png"));
updateTransfer();
