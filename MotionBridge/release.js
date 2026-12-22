// Keep the verified version in the HTML for offline visitors and API rate limits.
(async () => {
  const badge = document.querySelector(".release-version");
  if (!badge) return;
  try {
    const response = await fetch("https://api.github.com/repos/Sasha2002s/MotionBridge-Release/releases/latest", {
      credentials: "omit", referrerPolicy: "no-referrer"
    });
    if (!response.ok) return;
    const { tag_name: tag } = await response.json();
    if (typeof tag === "string" && /^v?\d+(?:\.\d+){1,3}$/i.test(tag)) {
      badge.textContent = "v" + tag.replace(/^v/i, "");
    }
  } catch {
    // The static version remains available.
  }
})();
