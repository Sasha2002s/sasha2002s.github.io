document.addEventListener("DOMContentLoaded", () => {
  const $ = selector => document.querySelector(selector);
  const all = selector => Array.from(document.querySelectorAll(selector));
  const tabs = all("[data-tab-target]");
  const panels = all(".tab-panel");
  const searchInput = $("#asset-search");
  const assetCards = all("[data-asset-card]");
  const resultCount = $("[data-result-count]");
  const emptyState = $("#asset-empty-state");
  const stage = $("#stage");
  const canvas = $("#viewport canvas");
  const expanded = $("#expanded");
  const lightbox = $("#lightbox");
  const gallery = all(".gallery a");
  const strip = $("#strip");
  const order = ["robot1", "backpack", "chest", "anvil", "tank1", "tank2", "tank3", "tank4"];
  const models = order.map(id => assetCards.find(card => card.dataset.assetCard === id));
  const number = n => String(n).padStart(2, "0");
  let current = 0, photo = 0, count = 0, viewer, request;

  function caption() {
    const card = models[current];
    const title = card.querySelector("h3").textContent;
    $("#model-title").textContent = title;
    $("#model-info").textContent = card.querySelector("p").textContent.trim();
    $("#poster").alt = card.querySelector("img").alt;
    canvas.setAttribute("aria-label", title + " · 3D");
    expanded.setAttribute("aria-label", title + " · 3D");
    $("#triangles").textContent = count.toLocaleString(document.documentElement.lang);
    Array.from(strip.children).forEach((thumb, i) => {
      thumb.title = models[i].querySelector("h3").textContent;
      thumb.setAttribute("aria-label", thumb.title);
      thumb.setAttribute("aria-pressed", String(current === i));
    });
    const files = Array.from(card.querySelectorAll(".asset-actions a"), (link, i) => {
      const file = link.cloneNode(false);
      file.append(link.querySelector("span").cloneNode(true));
      file.append(card.querySelectorAll(".asset-meta span")[i + 1].textContent);
      file.title = link.textContent.trim();
      return file;
    });
    $("#model-files").replaceChildren(...files);
    $("#see-scene").hidden = !/^(tank|robot)/.test(order[current]);
  }

  function state(value) {
    stage.dataset.state = value;
    $(".model-stats").hidden = value !== "ready";
    canvas.tabIndex = value === "ready" ? 0 : -1;
  }

  async function loadModel() {
    request?.abort();
    const job = new AbortController();
    request = job;
    const card = models[current];
    const url = card.querySelector('a[download$=".fbx"]').href;
    $("#poster").src = card.querySelector("img").src;
    $("#serial").textContent = number(current + 1) + " / " + number(models.length);
    caption();
    state("loading");
    viewer?.clear();
    const timeout = setTimeout(() => {
      if (request === job) {
        job.abort();
        state("error");
      }
    }, 30000);
    try {
      const { createStudio } = await import(new URL("studio.js", document.baseURI).href);
      if (job.signal.aborted) return;
      viewer ??= createStudio(canvas, active => {
        $('[data-action="spin"]').setAttribute("aria-pressed", String(active));
      }, () => state("error"));
      const response = await fetch(url, { signal: job.signal });
      if (!response.ok) throw new Error("FBX " + response.status);
      const bytes = await response.arrayBuffer();
      if (job.signal.aborted) return;
      count = viewer.show(bytes, order[current]);
      $("#triangles").textContent = count.toLocaleString(document.documentElement.lang);
      state("ready");
    } catch (error) {
      if (job.signal.aborted) return;
      console.warn("Model preview unavailable", error);
      state("error");
    } finally {
      clearTimeout(timeout);
    }
  }

  models.forEach((card, i) => {
    const thumb = document.createElement("button");
    thumb.type = "button";
    const image = new Image();
    image.src = card.querySelector("img").src;
    image.alt = "";
    thumb.append(image);
    thumb.addEventListener("click", () => {
      if (current === i) return;
      current = i;
      history.replaceState(null, "", "#model=" + order[i]);
      loadModel();
    });
    strip.append(thumb);
  });

  function cycle(step) {
    strip.children[(current + step + models.length) % models.length].click();
  }
  $('#stage [data-action="prev"]').onclick = () => cycle(-1);
  $('#stage [data-action="next"]').onclick = () => cycle(1);
  $("#retry").onclick = loadModel;
  all("[data-mode]").forEach(button => button.onclick = () => {
    all("[data-mode]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
    viewer?.shade(button.dataset.mode);
  });
  all(".tools button").forEach(button => button.onclick = () => viewer?.action(button.dataset.action));

  const expand = $('[data-action="expand"]');
  expand.onclick = () => {
    expanded.append(stage);
    expanded.showModal();
    canvas.focus({ preventScroll: true });
  };
  $('#stage [data-action="close"]').onclick = () => expanded.close();
  expanded.onclose = () => {
    $("#stage-home").append(stage);
    expand.focus({ preventScroll: true });
  };

  function showPhoto(index) {
    photo = (index + gallery.length) % gallery.length;
    const image = gallery[photo].querySelector("img");
    $("#large-render").src = image.src;
    $("#large-render").alt = image.alt;
    $("#frame").textContent = number(photo + 1) + " / " + number(gallery.length);
    if (!lightbox.open) lightbox.showModal();
  }
  gallery.forEach((link, index) => link.onclick = event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    showPhoto(index);
  });
  $("#see-scene").onclick = () => showPhoto(gallery.indexOf($("#scene-render")));
  $('#lightbox [data-action="prev"]').onclick = () => showPhoto(photo - 1);
  $('#lightbox [data-action="next"]').onclick = () => showPhoto(photo + 1);
  $('#lightbox [data-action="close"]').onclick = () => lightbox.close();
  lightbox.onclick = event => { if (event.target === lightbox) lightbox.close(); };
  lightbox.onkeydown = event => {
    if (event.key === "ArrowLeft") showPhoto(photo - 1);
    if (event.key === "ArrowRight") showPhoto(photo + 1);
  };
  let start;
  lightbox.ontouchstart = event => { start = event.touches.length === 1 ? event.touches[0] : null; };
  lightbox.ontouchend = event => {
    if (!start) return;
    const dx = event.changedTouches[0].clientX - start.clientX;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(event.changedTouches[0].clientY - start.clientY)) {
      showPhoto(photo + (dx > 0 ? -1 : 1));
    }
    start = null;
  };

  function filterAssets() {
    const query = (searchInput?.value || "").trim().toLocaleLowerCase();
    let visibleCount = 0;

    assetCards.forEach(card => {
      // Include translated visible copy as well as multilingual keywords in search matching.
      const searchableText = `${card.dataset.search || ""} ${card.textContent || ""}`.toLocaleLowerCase();
      const matches = searchableText.includes(query);
      card.hidden = !matches;
      if (matches) visibleCount += 1;
    });

    if (resultCount) resultCount.textContent = String(visibleCount);
    if (emptyState) emptyState.hidden = visibleCount !== 0;
  }

  searchInput?.addEventListener("input", filterAssets);


  function navigate(initial = false) {
    if (expanded.open) expanded.close();
    if (lightbox.open) lightbox.close();
    const hash = location.hash.slice(1);
    const id = ["assets", "photos"].includes(hash) ? hash : "studio";
    const selected = $("#" + id + "-tab");
    tabs.forEach(tab => {
      tab.setAttribute("aria-selected", String(tab === selected));
      tab.tabIndex = tab === selected ? 0 : -1;
    });
    panels.forEach(panel => { panel.hidden = panel.id !== selected.dataset.tabTarget; });
    if (id !== "photos") all("video").forEach(video => video.pause());
    if (id === "studio") {
      const index = order.indexOf(hash.replace(/^model=/, ""));
      current = index < 0 ? 0 : index;
      loadModel();
    } else {
      request?.abort();
      viewer?.clear();
    }
    if (!initial) {
      selected.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }

  tabs.forEach((tab, index) => {
    tab.onclick = () => {
      const id = tab.dataset.tabTarget.replace("-panel", "");
      if (tab.getAttribute("aria-selected") === "true") return;
      history.replaceState(null, "", id === "studio" ? "#model=" + order[current] : "#" + id);
      navigate();
    };
    tab.onkeydown = event => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      tabs[(index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length].click();
    };
  });

  new MutationObserver(() => {
    caption();
    filterAssets();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  window.addEventListener("hashchange", () => navigate());
  navigate(true);
  filterAssets();
});
