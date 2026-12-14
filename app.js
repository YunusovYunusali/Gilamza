(() => {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const preview = $("#preview");
  const ctx = preview.getContext("2d", { willReadFrequently: true });
  const stage = $("#stage");
  const stageArea = $(".stage-area");
  const maskCanvas = document.createElement("canvas");
  const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });
  const supabaseConfig = window.GILAM_SUPABASE_CONFIG || {};
  const cloudConfigured = ["url", "anonKey"].every((key) => typeof supabaseConfig[key] === "string" && supabaseConfig[key].trim());
  const STORAGE = { rugs: "gilamkor.catalog.v1", rooms: "gilamkor.rooms.v1", active: "gilamkor.active-room.v1" };
  const maxPreview = { width: 1400, height: 1100 };
  const initialCorners = [[0.22, 0.57], [0.78, 0.57], [0.9, 0.94], [0.1, 0.94]];
  const oldDefaultCorners = [[0.22, 0.48], [0.78, 0.48], [0.91, 0.9], [0.09, 0.9]];
  const sampleFloorCorners = [[0.28, 0.68], [0.72, 0.68], [0.88, 0.95], [0.12, 0.95]];
  const patterns = [
    ["#852f28", "#dbad67", "#e7d2a7", "classic"],
    ["#c9b99d", "#554b3c", "#e7dece", "lines"],
    ["#772a28", "#d9a24c", "#f0d7a1", "medallion"],
    ["#476456", "#d1a069", "#eee1c8", "kilim"],
    ["#9a654c", "#e6cfaa", "#714139", "round"],
    ["#31544f", "#cc865d", "#e9dbc1", "diamond"]
  ];
  const seededRugs = [
    { id: "samarkand", name: "Samarqand", size: "200 × 300 sm", price: 2450000, style: "Klassik", shape: "rectangle", image: rugSvg(...patterns[0]) },
    { id: "zarafshon", name: "Zarafshon", size: "160 × 230 sm", price: 1890000, style: "Zamonaviy", shape: "rectangle", image: rugSvg(...patterns[1]) },
    { id: "bukhara", name: "Buxoro", size: "200 × 300 sm", price: 3120000, style: "Klassik", shape: "rectangle", image: rugSvg(...patterns[2]) },
    { id: "sahro", name: "Sahro kilim", size: "160 × 230 sm", price: 1650000, style: "Kilim", shape: "rectangle", image: rugSvg(...patterns[3]) },
    { id: "nafis", name: "Nafis oval", size: "160 × 230 sm", price: 2100000, style: "Klassik", shape: "oval", image: rugSvg(...patterns[4]) },
    { id: "atlas", name: "Atlas", size: "200 × 300 sm", price: 2780000, style: "Zamonaviy", shape: "rectangle", image: rugSvg(...patterns[5]) }
  ];
  let customRugs = cloudConfigured ? [] : readJson(STORAGE.rugs, []);
  let rooms = readJson(STORAGE.rooms, {});
  let cloudService = null;
  let cloudUser = null;
  let cloudError = "";
  let activeRoom = null;
  let rugList = [];
  let selectedRug = null;
  let rugLoadToken = 0;
  let rugImage = null;
  let rugPixels = null;
  let roomImage = null;
  let corners = initialCorners.map((point) => point.slice());
  let shape = "rectangle";
  let tool = "corners";
  let brushDown = false;
  let strokeStarted = false;
  let undoStack = [];
  let filter = "all";
  let compareValue = 50;
  let toastTimer = 0;
  let cropImage = null;
  let cropCorners = [[0.08, 0.08], [0.92, 0.08], [0.92, 0.92], [0.08, 0.92]];
  let cropCanvas = $("#cropCanvas");
  let cropCtx = cropCanvas.getContext("2d", { willReadFrequently: true });
  const cropStage = $("#cropStage");
  let heicDecoderPromise = null;

  function readJson(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch (error) {
      console.warn("Mahalliy saqlangan ma'lumotni o'qib bo'lmadi:", error);
      return fallback;
    }
  }
  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      console.error("Brauzer xotirasiga saqlash amalga oshmadi:", error);
      notify("Brauzer xotirasi to'ldi. Katta rasmni kichraytirib qayta urinib ko'ring.", true);
      return false;
    }
  }

  function svgData(svg) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  function rugSvg(primary, secondary, trim, pattern) {
    const artwork = {
      classic: `<path d="M75 40h250v220H75z" fill="none" stroke="${trim}" stroke-width="8"/><path d="M90 55h220v190H90z" fill="none" stroke="${secondary}" stroke-width="3"/><path d="M200 86 258 150 200 214 142 150z" fill="${secondary}" stroke="${trim}" stroke-width="5"/><circle cx="200" cy="150" r="30" fill="${primary}" stroke="${trim}" stroke-width="4"/>`,
      lines: `<path d="M80 55h240M80 82h240M80 109h240M80 191h240M80 218h240M80 245h240" stroke="${trim}" stroke-width="5"/><path d="m105 130 40-28 40 28-40 28zm110 0 40-28 40 28-40 28z" fill="${secondary}" stroke="${trim}" stroke-width="4"/>`,
      medallion: `<path d="M200 75 277 150 200 225 123 150z" fill="${secondary}" stroke="${trim}" stroke-width="7"/><path d="M200 102 249 150 200 198 151 150z" fill="${primary}" stroke="${trim}" stroke-width="5"/><circle cx="200" cy="150" r="19" fill="${trim}"/><path d="M88 60h224v180H88z" fill="none" stroke="${trim}" stroke-width="6"/>`,
      kilim: `<path d="m82 78 38-25 38 25-38 25zm80 0 38-25 38 25-38 25zm80 0 38-25 38 25-38 25zM82 220l38-25 38 25-38 25zm80 0 38-25 38 25-38 25zm80 0 38-25 38 25-38 25z" fill="${secondary}"/><path d="m100 150 100-50 100 50-100 50z" fill="none" stroke="${trim}" stroke-width="8"/>`,
      round: `<ellipse cx="200" cy="150" rx="112" ry="78" fill="none" stroke="${trim}" stroke-width="7"/><ellipse cx="200" cy="150" rx="82" ry="56" fill="none" stroke="${secondary}" stroke-width="7"/><ellipse cx="200" cy="150" rx="48" ry="32" fill="${secondary}" stroke="${trim}" stroke-width="5"/>`,
      diamond: `<path d="M90 65h220v170H90z" fill="none" stroke="${trim}" stroke-width="7"/><path d="m120 150 80-68 80 68-80 68z" fill="${secondary}" stroke="${trim}" stroke-width="6"/><path d="m158 150 42-35 42 35-42 35z" fill="${primary}" stroke="${trim}" stroke-width="4"/>`
    }[pattern];
    return svgData(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${primary}"/><stop offset="1" stop-color="${primary}" stop-opacity=".76"/></linearGradient><filter id="n"><feTurbulence baseFrequency=".7" numOctaves="2" seed="3" type="fractalNoise"/><feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 .11 0"/></filter></defs><rect x="10" y="10" width="380" height="280" rx="5" fill="url(#g)" stroke="${trim}" stroke-width="8"/><rect x="18" y="18" width="364" height="264" fill="none" stroke="${secondary}" stroke-width="3"/>${artwork}<rect x="12" y="12" width="376" height="276" filter="url(#n)" opacity=".34"/></svg>`);
  }

  function roomSvg(isSunny) {
    const wall = isSunny ? "#e9d8bd" : "#dfd6c9";
    const floor = isSunny ? "#bb9970" : "#a98563";
    const window = isSunny ? "#b9d1cf" : "#b8c5c1";
    return svgData(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800"><defs><linearGradient id="w" y2="1"><stop stop-color="${wall}"/><stop offset="1" stop-color="#d7c6ae"/></linearGradient><linearGradient id="f" y2="1"><stop stop-color="${floor}"/><stop offset="1" stop-color="#8f6e51"/></linearGradient><linearGradient id="sun" x2="1" y2="1"><stop stop-color="#fff5c9" stop-opacity=".55"/><stop offset="1" stop-color="#fff5c9" stop-opacity="0"/></linearGradient></defs><rect width="1200" height="520" fill="url(#w)"/><path d="M0 520 1200 520 1200 800 0 800z" fill="url(#f)"/><path d="m0 520 1200 0M150 800l245-280m230 280 90-280m245 280-45-280m-660 140h945m-1030 76h1080" stroke="#6c513d" stroke-opacity=".23" stroke-width="3"/><rect x="91" y="75" width="258" height="310" rx="4" fill="#f3eee4" stroke="#b09b7e" stroke-width="13"/><rect x="111" y="95" width="218" height="270" fill="${window}"/><path d="M220 95v270M111 230h218" stroke="#efe7d8" stroke-width="13"/><path d="M112 98 327 360H110z" fill="url(#sun)"/><path d="M0 70h57v390H0zm356 0h19v390h-19" fill="#eee7da"/><rect x="783" y="270" width="330" height="38" rx="15" fill="#61534b"/><rect x="808" y="282" width="280" height="145" rx="25" fill="#c6b7a3"/><rect x="783" y="410" width="330" height="112" rx="27" fill="#a89986"/><rect x="744" y="394" width="66" height="124" rx="25" fill="#b7a793"/><rect x="1088" y="394" width="66" height="124" rx="25" fill="#b7a793"/><path d="M824 513v71m252-71v71" stroke="#4d4137" stroke-width="15"/><rect x="938" y="200" width="91" height="96" rx="4" fill="#d6c8b3"/><rect x="948" y="210" width="71" height="76" fill="#8f7657"/><path d="M986 210v76m-38-38h71" stroke="#dfcfac" stroke-width="4"/><path d="M174 517 487 517 564 659 105 659z" fill="#5b4738" opacity=".35"/><path d="M183 492 473 492 544 634 119 634z" fill="#bd986a" stroke="#d7b688" stroke-width="8"/><path d="m224 513 202 0 43 98-308 0z" fill="none" stroke="#806044" stroke-width="5"/><path d="M0 690h1200" stroke="#654c38" stroke-width="5" opacity=".3"/><rect x="587" y="280" width="170" height="185" fill="#5a4330" opacity=".14"/></svg>`);
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Rasmni ochib bo'lmadi."));
      if (/^https?:\/\//i.test(src)) image.crossOrigin = "anonymous";
      image.src = src;
    });
  }

  function notify(message, error) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.classList.toggle("error", Boolean(error));
    toast.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("visible"), 3200);
  }

  function updateCloudUi() {
    const access = $(".cloud-access");
    const button = $("#cloudAccountButton");
    $("#adminSettingsButton").hidden = !cloudUser || cloudUser.role !== "admin";
    access.classList.toggle("cloud-on", Boolean(cloudConfigured && cloudUser));
    access.classList.toggle("cloud-error", Boolean(cloudError));
    if (!cloudConfigured) {
      $("#cloudStatusText").textContent = "Mahalliy demo — katalog shu qurilmada";
      $("#storageNote").textContent = "Demo katalogi faqat ushbu qurilmada saqlanadi";
      button.textContent = "Bulut sozlanmagan";
      button.disabled = true;
      $("#cloudDot").style.background = "#b0a99a";
    } else if (cloudError) {
      $("#cloudStatusText").textContent = cloudError;
      $("#storageNote").textContent = "Supabase ulanishini tekshiring";
      button.textContent = cloudService ? (cloudUser ? "Chiqish" : "Qayta kirish") : "Ulanmadi";
      button.disabled = !cloudService;
      $("#cloudDot").style.background = "#bd583e";
    } else if (!cloudService) {
      $("#cloudStatusText").textContent = "Do'kon katalogiga ulanmoqda...";
      $("#storageNote").textContent = "Supabase bilan ulanish kutilmoqda";
      button.textContent = "Ulanmoqda";
      button.disabled = true;
      $("#cloudDot").style.background = "#b0a99a";
    } else if (!cloudUser) {
      $("#cloudStatusText").textContent = "Do'kon katalogi uchun hisob kerak";
      $("#storageNote").textContent = "Kirishdan so'ng do'koningiz katalogi ochiladi";
      button.textContent = "Kirish";
      button.disabled = false;
      $("#cloudDot").style.background = "#bd8b3e";
    } else {
      $("#cloudStatusText").textContent = `Ulandi: ${cloudUser.email}`;
      $("#storageNote").textContent = "Gilamlar do'koningiz sotuvchilariga ko'rinadi";
      button.textContent = "Chiqish";
      button.disabled = false;
      $("#cloudDot").style.background = "#687151";
    }
    $("#cloudPrivacyNote").textContent = cloudConfigured
      ? "Gilam rasmlari va ma'lumotlari do'kon katalogingizga saqlanadi."
      : "Rasmlar tashqi serverga yuborilmaydi — shu brauzerda saqlanadi.";
  }

  window.gilamApp = {
    onCloudReady(service) {
      cloudService = service;
      cloudError = "";
      updateCloudUi();
    },
    onCloudUnavailable() {
      updateCloudUi();
    },
    onCloudState(state) {
      const nextUser = state.user || null;
      if (!nextUser || !cloudUser || cloudUser.uid !== nextUser.uid) {
        customRugs = [];
        selectedRug = null;
      }
      cloudUser = nextUser;
      cloudError = state.error || "";
      updateCloudUi();
      setRugs();
      if (cloudError) notify(cloudError, true);
    },
    onCloudCatalog(items) {
      customRugs = items;
      setRugs();
    },
    onCloudError(message) {
      cloudError = message;
      updateCloudUi();
      notify(message, true);
    }
  };
  updateCloudUi();

  function persistRoom() {
    if (!activeRoom) return;
    const saved = rooms[activeRoom.id] || { name: activeRoom.name, image: activeRoom.src };
    saved.name = activeRoom.name;
    saved.image = activeRoom.src;
    saved.mask = maskCanvas.width ? maskCanvas.toDataURL("image/png") : "";
    saved.corners = corners.map((point) => point.slice());
    rooms[activeRoom.id] = saved;
    saveJson(STORAGE.rooms, rooms);
    try { localStorage.setItem(STORAGE.active, activeRoom.id); } catch (error) {
      console.warn("Joriy xona tanlovini saqlab bo'lmadi:", error);
    }
  }

  function renderSavedRooms() {
    const select = $("#savedRooms");
    const current = activeRoom ? activeRoom.id : "";
    select.replaceChildren(new Option("Saqlangan xona...", ""));
    Object.keys(rooms).filter((id) => id.startsWith("room-")).forEach((id) => {
      const option = new Option(rooms[id].name || "Mening xonam", id);
      select.append(option);
    });
    select.value = current.startsWith("room-") ? current : "";
  }

  function setRugs() {
    rugList = (cloudConfigured ? [] : seededRugs).concat(customRugs);
    if (!selectedRug || !rugList.some((rug) => rug.id === selectedRug.id)) selectedRug = rugList[0];
    if (selectedRug) shape = selectedRug.shape;
    syncShapeButtons();
    renderCatalog();
    loadSelectedRug();
  }

  function renderCatalog() {
    const query = $("#searchInput").value.trim().toLocaleLowerCase("uz");
    const visible = rugList.filter((rug) => {
      const matchesQuery = `${rug.name} ${rug.size} ${rug.style}`.toLocaleLowerCase("uz").includes(query);
      const matchesFilter = filter === "all" || (filter === "Oval" ? rug.shape !== "rectangle" : rug.style === filter);
      return matchesQuery && matchesFilter;
    });
    $("#rugCount").textContent = String(rugList.length);
    $("#rugGrid").replaceChildren();
    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "empty-catalog";
      empty.textContent = cloudConfigured && !cloudUser
        ? "Do'kon katalogini ko'rish uchun hisobga kiring."
        : "Mos gilam topilmadi.";
      $("#rugGrid").append(empty);
      return;
    }
    visible.forEach((rug) => {
      const card = document.createElement("article");
      card.className = `rug-card${selectedRug && selectedRug.id === rug.id ? " selected" : ""}`;
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");
      card.setAttribute("aria-label", `${rug.name}, ${rug.size}, ${formatPrice(rug.price)} so'm`);
      const art = document.createElement("div");
      art.className = "rug-art";
      art.style.backgroundImage = `url("${rug.image}")`;
      if (rug.shape === "circle") art.style.borderRadius = "50%";
      else if (rug.shape === "oval") art.style.borderRadius = "50% / 38%";
      if (selectedRug && selectedRug.id === rug.id) {
        const check = document.createElement("span");
        check.className = "rug-selected";
        check.textContent = "✓";
        art.append(check);
      }
      const info = document.createElement("div");
      info.className = "rug-info";
      const name = document.createElement("strong");
      name.textContent = rug.name;
      const size = document.createElement("span");
      size.textContent = rug.size;
      const price = document.createElement("b");
      price.append(document.createTextNode(formatPrice(rug.price) + " "));
      const currency = document.createElement("small");
      currency.textContent = "so'm";
      price.append(currency);
      info.append(name, size, price);
      card.append(art, info);
      const select = () => {
        selectedRug = rug;
        shape = rug.shape;
        syncShapeButtons();
        renderCatalog();
        loadSelectedRug();
      };
      card.addEventListener("click", select);
      card.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(); }
      });
      $("#rugGrid").append(card);
    });
  }

  function formatPrice(value) {
    return Number(value || 0).toLocaleString("uz-UZ").replace(/\u00a0/g, " ");
  }

  async function loadSelectedRug() {
    if (!selectedRug) return;
    const loadingToken = ++rugLoadToken;
    const requestedRug = selectedRug;
    try {
      const image = await loadImage(requestedRug.image);
      if (loadingToken !== rugLoadToken) return;
      const source = document.createElement("canvas");
      source.width = image.naturalWidth;
      source.height = image.naturalHeight;
      source.getContext("2d", { willReadFrequently: true }).drawImage(image, 0, 0);
      const pixels = source.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, source.width, source.height);
      if (loadingToken !== rugLoadToken) return;
      rugImage = image;
      rugPixels = pixels;
      requestRender();
    } catch (error) {
      console.error(error);
      notify("Gilam rasmini yuklab bo'lmadi.", true);
    }
  }

  function requestRender() {
    if (!roomImage || !preview.width || !rugPixels) return;
    renderScene(preview, maskCanvas, true);
  }

  function pointsFor(width, height) {
    return corners.map(([x, y]) => [x * width, y * height]);
  }

  function solveHomography(from, to) {
    const matrix = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = from[i];
      const [u, v] = to[i];
      matrix.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
      matrix.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    }
    for (let column = 0; column < 8; column++) {
      let pivot = column;
      for (let row = column + 1; row < 8; row++) {
        if (Math.abs(matrix[row][column]) > Math.abs(matrix[pivot][column])) pivot = row;
      }
      if (Math.abs(matrix[pivot][column]) < 1e-10) return null;
      [matrix[column], matrix[pivot]] = [matrix[pivot], matrix[column]];
      const divisor = matrix[column][column];
      for (let j = column; j < 9; j++) matrix[column][j] /= divisor;
      for (let row = 0; row < 8; row++) {
        if (row === column) continue;
        const factor = matrix[row][column];
        for (let j = column; j < 9; j++) matrix[row][j] -= factor * matrix[column][j];
      }
    }
    return matrix.map((row) => row[8]).concat(1);
  }

  function inverseMapping(points) {
    return solveHomography(points, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }

  function paintRug(targetCanvas, maskSource, showCompare) {
    const width = targetCanvas.width;
    const height = targetCanvas.height;
    if (!width || !height || !rugPixels) return;
    const imageData = new ImageData(width, height);
    const mask = document.createElement("canvas");
    mask.width = width;
    mask.height = height;
    const maskContext = mask.getContext("2d", { willReadFrequently: true });
    if (maskSource.width && maskSource.height) maskContext.drawImage(maskSource, 0, 0, width, height);
    const maskPixels = maskContext.getImageData(0, 0, width, height).data;
    const destination = imageData.data;
    const source = rugPixels.data;
    const rugWidth = rugPixels.width;
    const rugHeight = rugPixels.height;
    const points = pointsFor(width, height);
    const inverse = inverseMapping(points);
    if (!inverse) return;
    const xMin = Math.max(0, Math.floor(Math.min(...points.map((point) => point[0]))));
    const xMax = Math.min(width - 1, Math.ceil(Math.max(...points.map((point) => point[0]))));
    const yMin = Math.max(0, Math.floor(Math.min(...points.map((point) => point[1]))));
    const yMax = Math.min(height - 1, Math.ceil(Math.max(...points.map((point) => point[1]))));
    const brightness = Number($("#brightness").value) / 100;
    const contrast = Number($("#contrast").value) / 100;
    const opacity = Number($("#opacity").value) / 100;
    const compareX = Math.round(width * compareValue / 100);
    for (let y = yMin; y <= yMax; y++) {
      for (let x = xMin; x <= xMax; x++) {
        if (showCompare && $("#compareToggle").getAttribute("aria-pressed") === "true" && x < compareX) continue;
        const denominator = inverse[6] * x + inverse[7] * y + 1;
        if (Math.abs(denominator) < 1e-8) continue;
        const u = (inverse[0] * x + inverse[1] * y + inverse[2]) / denominator;
        const v = (inverse[3] * x + inverse[4] * y + inverse[5]) / denominator;
        if (u < 0 || u > 1 || v < 0 || v > 1) continue;
        const dx = u - .5;
        const dy = v - .5;
        if (shape === "oval" && (dx * dx / .25 + dy * dy / .2) > 1) continue;
        if (shape === "circle" && (dx * dx + dy * dy) > .25) continue;
        const sx = Math.min(rugWidth - 1, Math.floor(u * rugWidth));
        const sy = Math.min(rugHeight - 1, Math.floor(v * rugHeight));
        const sourceIndex = (sy * rugWidth + sx) * 4;
        const destinationIndex = (y * width + x) * 4;
        const maskAlpha = maskPixels[destinationIndex + 3] / 255;
        const alpha = source[sourceIndex + 3] / 255 * opacity * (1 - maskAlpha);
        if (alpha <= 0.004) continue;
        destination[destinationIndex] = adjustColor(source[sourceIndex], brightness, contrast);
        destination[destinationIndex + 1] = adjustColor(source[sourceIndex + 1], brightness, contrast);
        destination[destinationIndex + 2] = adjustColor(source[sourceIndex + 2], brightness, contrast);
        destination[destinationIndex + 3] = Math.round(alpha * 255);
      }
    }
    const overlay = document.createElement("canvas");
    overlay.width = width;
    overlay.height = height;
    overlay.getContext("2d").putImageData(imageData, 0, 0);
    targetCanvas.getContext("2d").drawImage(overlay, 0, 0);
  }

  function adjustColor(value, brightness, contrast) {
    return Math.max(0, Math.min(255, ((value - 128) * contrast + 128) * brightness));
  }

  function renderScene(targetCanvas, sourceMask, showCompare) {
    const target = targetCanvas.getContext("2d");
    target.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
    target.drawImage(roomImage, 0, 0, targetCanvas.width, targetCanvas.height);
    const overlay = document.createElement("canvas");
    overlay.width = targetCanvas.width;
    overlay.height = targetCanvas.height;
    paintRug(overlay, sourceMask, showCompare);
    const shadowValue = Number($("#shadow").value) / 100;
    if (shadowValue > 0) {
      const shadow = document.createElement("canvas");
      shadow.width = targetCanvas.width;
      shadow.height = targetCanvas.height;
      const shadowContext = shadow.getContext("2d");
      shadowContext.filter = `blur(${Math.max(2, targetCanvas.width / 280)}px)`;
      shadowContext.drawImage(sourceMask, 0, 0, shadow.width, shadow.height);
      shadowContext.filter = "none";
      shadowContext.globalCompositeOperation = "destination-out";
      shadowContext.drawImage(sourceMask, 0, 0, shadow.width, shadow.height);
      shadowContext.globalCompositeOperation = "source-in";
      shadowContext.fillStyle = "#342a20";
      shadowContext.fillRect(0, 0, shadow.width, shadow.height);
      target.save();
      if (showCompare && $("#compareToggle").getAttribute("aria-pressed") === "true") {
        target.beginPath();
        target.rect(Math.round(targetCanvas.width * compareValue / 100), 0, targetCanvas.width, targetCanvas.height);
        target.clip();
      }
      target.globalAlpha = shadowValue * .46;
      target.drawImage(shadow, 0, 0);
      target.restore();
      const rugShadow = document.createElement("canvas");
      rugShadow.width = targetCanvas.width;
      rugShadow.height = targetCanvas.height;
      const rugShadowContext = rugShadow.getContext("2d");
      rugShadowContext.drawImage(overlay, 0, 0);
      rugShadowContext.globalCompositeOperation = "source-in";
      rugShadowContext.fillStyle = "#342a20";
      rugShadowContext.fillRect(0, 0, rugShadow.width, rugShadow.height);
      target.save();
      if (showCompare && $("#compareToggle").getAttribute("aria-pressed") === "true") {
        target.beginPath();
        target.rect(Math.round(targetCanvas.width * compareValue / 100), 0, targetCanvas.width, targetCanvas.height);
        target.clip();
      }
      target.globalAlpha = shadowValue * .38;
      target.filter = `blur(${Math.max(1, targetCanvas.width / 700)}px)`;
      target.drawImage(rugShadow, 0, Math.max(1, targetCanvas.height / 500));
      target.restore();
    }
    target.drawImage(overlay, 0, 0);
    if (targetCanvas === preview && tool !== "corners" && sourceMask.width) {
      const maskPreview = document.createElement("canvas");
      maskPreview.width = targetCanvas.width;
      maskPreview.height = targetCanvas.height;
      const maskPreviewContext = maskPreview.getContext("2d");
      maskPreviewContext.drawImage(sourceMask, 0, 0, maskPreview.width, maskPreview.height);
      maskPreviewContext.globalCompositeOperation = "source-in";
      maskPreviewContext.fillStyle = "#21a994";
      maskPreviewContext.fillRect(0, 0, maskPreview.width, maskPreview.height);
      target.save();
      if (showCompare && $("#compareToggle").getAttribute("aria-pressed") === "true") {
        target.beginPath();
        target.rect(Math.round(targetCanvas.width * compareValue / 100), 0, targetCanvas.width, targetCanvas.height);
        target.clip();
      }
      target.globalAlpha = .35;
      target.drawImage(maskPreview, 0, 0);
      target.restore();
    }
  }

  function updateCorners() {
    const layer = $("#cornerLayer");
    layer.replaceChildren();
    corners.forEach(([x, y], index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "corner";
      button.textContent = String(index + 1);
      button.setAttribute("aria-label", `${index + 1}-burchakni siljitish`);
      button.style.left = `${x * 100}%`;
      button.style.top = `${y * 100}%`;
      button.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();
        button.setPointerCapture(event.pointerId);
        const move = (moveEvent) => {
          const rect = stage.getBoundingClientRect();
          corners[index] = [
            clamp((moveEvent.clientX - rect.left) / rect.width, 0, 1),
            clamp((moveEvent.clientY - rect.top) / rect.height, 0, 1)
          ];
          button.style.left = `${corners[index][0] * 100}%`;
          button.style.top = `${corners[index][1] * 100}%`;
          $("#rugOutline").setAttribute("points", corners.map((point) => `${point[0] * 1000},${point[1] * 1000}`).join(" "));
          requestRender();
        };
        const done = () => {
          button.removeEventListener("pointermove", move);
          button.removeEventListener("pointerup", done);
          button.removeEventListener("pointercancel", done);
          persistRoom();
        };
        button.addEventListener("pointermove", move);
        button.addEventListener("pointerup", done);
        button.addEventListener("pointercancel", done);
      });
      layer.append(button);
    });
    $("#rugOutline").setAttribute("points", corners.map((point) => `${point[0] * 1000},${point[1] * 1000}`).join(" "));
  }

  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

  function defaultCorners(room) {
    return room && (room.id === "sample-living" || room.id === "sample-sunny")
      ? sampleFloorCorners.map((point) => point.slice())
      : initialCorners.map((point) => point.slice());
  }

  function isOldDefaultCorners(points) {
    return Array.isArray(points) && points.length === 4 && points.every((point, index) =>
      Array.isArray(point) && Math.abs(point[0] - oldDefaultCorners[index][0]) < .001 &&
      Math.abs(point[1] - oldDefaultCorners[index][1]) < .001);
  }

  function hasMaskPaint() {
    if (!maskCanvas.width) return false;
    const alpha = maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height).data;
    for (let i = 3; i < alpha.length; i += 4) {
      if (alpha[i] > 0) return true;
    }
    return false;
  }

  function seedSampleFurnitureMask() {
    const scaleX = maskCanvas.width / 1200;
    const scaleY = maskCanvas.height / 800;
    maskCtx.save();
    maskCtx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    maskCtx.fillStyle = "#fff";
    maskCtx.beginPath();
    maskCtx.moveTo(183, 492);
    maskCtx.lineTo(473, 492);
    maskCtx.lineTo(544, 634);
    maskCtx.lineTo(119, 634);
    maskCtx.closePath();
    maskCtx.fill();
    maskCtx.fillRect(816, 505, 31, 83);
    maskCtx.fillRect(1060, 505, 31, 83);
    maskCtx.restore();
  }

  function sizeStage() {
    if (!roomImage) return;
    const bounds = stageArea.getBoundingClientRect();
    const ratio = preview.width / preview.height;
    const width = Math.max(1, Math.min(bounds.width - 28, (bounds.height - 28) * ratio));
    const height = width / ratio;
    stage.style.width = `${width}px`;
    stage.style.height = `${height}px`;
  }

  async function setRoom(room, image) {
    activeRoom = room;
    roomImage = image;
    undoStack = [];
    $("#undoButton").disabled = true;
    const scale = Math.min(1, maxPreview.width / image.naturalWidth, maxPreview.height / image.naturalHeight);
    preview.width = Math.max(1, Math.round(image.naturalWidth * scale));
    preview.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const record = rooms[room.id];
    const isSample = room.id === "sample-living" || room.id === "sample-sunny";
    const storedCorners = record && Array.isArray(record.corners) && record.corners.length === 4 ? record.corners : null;
    corners = storedCorners && !(isSample && isOldDefaultCorners(storedCorners))
      ? storedCorners.map((point) => point.slice()) : defaultCorners(room);
    maskCanvas.width = preview.width;
    maskCanvas.height = preview.height;
    maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
    if (record && record.mask) {
      try {
        const savedMask = await loadImage(record.mask);
        maskCtx.drawImage(savedMask, 0, 0, maskCanvas.width, maskCanvas.height);
      } catch (error) {
        console.warn("Xona maskasini tiklab bo'lmadi:", error);
        notify("Saqlangan mebel maskasini tiklab bo'lmadi.", true);
      }
    }
    if (isSample && (!record || record.demoMaskSchema !== 1)) {
      if (!hasMaskPaint()) seedSampleFurnitureMask();
      const demoRecord = rooms[room.id] || { name: room.name, image: room.src };
      demoRecord.demoMaskSchema = 1;
      rooms[room.id] = demoRecord;
    }
    $("#roomName").textContent = room.name;
    $("#emptyState").hidden = true;
    $("#stage").hidden = false;
    updateCorners();
    requestAnimationFrame(() => { sizeStage(); requestRender(); });
    persistRoom();
    renderSavedRooms();
  }

  function saveMaskSnapshot() {
    if (undoStack.length >= 8) undoStack.shift();
    undoStack.push(maskCanvas.toDataURL("image/png"));
    $("#undoButton").disabled = false;
  }

  function restoreMaskSnapshot() {
    if (!undoStack.length) return;
    const src = undoStack.pop();
    loadImage(src).then((image) => {
      maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
      maskCtx.drawImage(image, 0, 0, maskCanvas.width, maskCanvas.height);
      $("#undoButton").disabled = undoStack.length === 0;
      requestRender();
      persistRoom();
    }).catch((error) => {
      console.error(error);
      notify("Orqaga qaytarib bo'lmadi.", true);
    });
  }

  function brushCoordinates(event) {
    const rect = preview.getBoundingClientRect();
    return [(event.clientX - rect.left) * preview.width / rect.width, (event.clientY - rect.top) * preview.height / rect.height];
  }

  function paintMask(event) {
    const [x, y] = brushCoordinates(event);
    const radius = Number($("#brushSize").value) * preview.width / Math.max(1, stage.clientWidth) / 2;
    const softness = Number($("#brushFeather").value) / 100;
    const gradient = maskCtx.createRadialGradient(x, y, radius * (1 - softness), x, y, Math.max(radius, 1));
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    maskCtx.save();
    maskCtx.globalCompositeOperation = tool === "erase" ? "source-over" : "destination-out";
    maskCtx.fillStyle = gradient;
    maskCtx.beginPath();
    maskCtx.arc(x, y, radius, 0, Math.PI * 2);
    maskCtx.fill();
    maskCtx.restore();
    requestRender();
  }

  function moveBrushCursor(event) {
    if (tool === "corners") return;
    const rect = preview.getBoundingClientRect();
    const size = Number($("#brushSize").value);
    const cursor = $("#brushCursor");
    cursor.hidden = false;
    cursor.style.left = `${event.clientX - rect.left}px`;
    cursor.style.top = `${event.clientY - rect.top}px`;
    cursor.style.width = `${size}px`;
    cursor.style.height = `${size}px`;
  }

  function setTool(name) {
    tool = name;
    document.querySelectorAll(".tool").forEach((button) => button.classList.toggle("active", button.dataset.tool === name));
    stage.classList.toggle("brush-mode", name !== "corners");
    $("#cornerLayer").style.display = name === "corners" && $("#compareToggle").getAttribute("aria-pressed") !== "true" ? "" : "none";
    if (name === "corners") $("#brushCursor").hidden = true;
    $(".feather-control").style.display = name === "corners" ? "none" : "flex";
    $("#editorHint").textContent = name === "corners"
      ? "Orqa nuqtalar — devor/pol tutashuvi; old nuqtalar — kamera tomoni"
      : "Mebel ustini bo'yang — rangli maska barcha gilamlarga qo'llanadi";
    requestRender();
  }

  function syncShapeButtons() {
    document.querySelectorAll(".shape-option").forEach((button) => button.classList.toggle("active", button.dataset.shape === shape));
  }

  function dataUrlFromFile(file, maxWidth, maxHeight, quality) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Faylni o'qib bo'lmadi."));
      reader.onload = async () => {
        try {
          const image = await loadImage(reader.result);
          const scale = Math.min(1, maxWidth / image.naturalWidth, maxHeight / image.naturalHeight);
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
          canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve({ image, data: canvas.toDataURL("image/jpeg", quality) });
        } catch (error) { reject(error); }
      };
      reader.readAsDataURL(file);
    });
  }

  function loadHeicDecoder() {
    if (typeof window.heic2any === "function") return Promise.resolve(window.heic2any);
    if (!heicDecoderPromise) {
      heicDecoderPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js";
        script.onload = () => {
          if (typeof window.heic2any !== "function") {
            heicDecoderPromise = null;
            reject(new Error("HEIC konvertori ishga tushmadi."));
            return;
          }
          resolve(window.heic2any);
        };
        script.onerror = () => {
          heicDecoderPromise = null;
          reject(new Error("HEIC rasmini ochish uchun internet kerak. Yoki JPG formatini tanlang."));
        };
        document.head.append(script);
      });
    }
    return heicDecoderPromise;
  }

  async function normalizeImageFile(file) {
    const isHeic = /\.(heic|heif)$/i.test(file.name) || /^image\/hei[cf]/i.test(file.type);
    if (isHeic) {
      const convert = await loadHeicDecoder();
      let converted;
      try {
        converted = await convert({ blob: file, toType: "image/jpeg", quality: .9 });
      } catch (error) {
        console.error("HEIC rasmini JPEG'ga aylantirib bo'lmadi:", error);
        throw new Error("iPhone rasmi o'qilmadi. Boshqa suratni tanlang yoki JPG formatida yuboring.");
      }
      const jpeg = Array.isArray(converted) ? converted[0] : converted;
      if (!(jpeg instanceof Blob)) throw new Error("HEIC konvertori JPEG rasm qaytarmadi.");
      const name = file.name.replace(/\.(heic|heif)$/i, "") || "iphone-rasmi";
      return new File([jpeg], `${name}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
    }

    if (!file) return;
    const typeByExtension = {
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      webp: "image/webp"
    };
    const extension = file.name.split(".").pop().toLowerCase();
    const inferredType = typeByExtension[extension];
    const supportedTypes = ["image/jpeg", "image/png", "image/webp"];
    const fileType = supportedTypes.includes(file.type)
      ? file.type
      : (!file.type || file.type === "application/octet-stream" ? inferredType : "");
    if (!fileType) {
      throw new Error("JPG, PNG, WebP yoki iPhone HEIC/HEIF rasmini tanlang.");
    }
    return file.type === fileType ? file : new File([file], file.name, { type: fileType, lastModified: file.lastModified });
  }

  async function readImageFile(file, callback) {
    if (!file) return;
    try {
      await callback(await normalizeImageFile(file));
    } catch (error) {
      console.error("Rasm faylini tayyorlab bo'lmadi:", error);
      notify(error.message || "Rasmni ochib bo'lmadi.", true);
    }
  }

  function chooseRoomImageSource() {
    $("#sourceChooser").hidden = false;
  }

  function closeRoomImageSource() {
    $("#sourceChooser").hidden = true;
  }

  function handleRoomFileChange(event) {
    const file = event.target.files[0];
    event.target.value = "";
    readImageFile(file, uploadRoom);
  }

  function openCropModal() {
    $("#rugModal").hidden = false;
    $("#newRugName").focus();
    drawCrop();
  }

  function closeCropModal() {
    $("#rugModal").hidden = true;
    cropImage = null;
  }

  function drawCrop() {
    const rect = cropStage.getBoundingClientRect();
    if (!cropImage || !rect.width || !rect.height) {
      cropCanvas.width = Math.max(1, Math.round(rect.width || 480));
      cropCanvas.height = Math.max(1, Math.round(rect.height || 240));
      cropCanvas.style.width = `${cropCanvas.width}px`;
      cropCanvas.style.height = `${cropCanvas.height}px`;
      $("#cropPoints").style.width = `${cropCanvas.width}px`;
      $("#cropPoints").style.height = `${cropCanvas.height}px`;
      cropCtx.fillStyle = "#f0eee9";
      cropCtx.fillRect(0, 0, cropCanvas.width, cropCanvas.height);
      cropCtx.fillStyle = "#938d81";
      cropCtx.font = "13px sans-serif";
      cropCtx.textAlign = "center";
      cropCtx.fillText("Gilam rasmini tanlang", cropCanvas.width / 2, cropCanvas.height / 2);
      $("#cropPoints").replaceChildren();
      return;
    }
    const scale = Math.min(rect.width / cropImage.naturalWidth, rect.height / cropImage.naturalHeight);
    cropCanvas.width = Math.max(1, Math.round(cropImage.naturalWidth * scale));
    cropCanvas.height = Math.max(1, Math.round(cropImage.naturalHeight * scale));
    cropCanvas.style.width = `${cropCanvas.width}px`;
    cropCanvas.style.height = `${cropCanvas.height}px`;
    $("#cropPoints").style.width = `${cropCanvas.width}px`;
    $("#cropPoints").style.height = `${cropCanvas.height}px`;
    cropCtx.drawImage(cropImage, 0, 0, cropCanvas.width, cropCanvas.height);
    const pointsLayer = $("#cropPoints");
    pointsLayer.replaceChildren();
    cropCorners.forEach(([x, y], index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "crop-point";
      button.textContent = String(index + 1);
      button.style.left = `${x * 100}%`;
      button.style.top = `${y * 100}%`;
      button.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();
        button.setPointerCapture(event.pointerId);
        const move = (moveEvent) => {
          const stageRect = $("#cropPoints").getBoundingClientRect();
          cropCorners[index] = [
            clamp((moveEvent.clientX - stageRect.left) / stageRect.width, 0, 1),
            clamp((moveEvent.clientY - stageRect.top) / stageRect.height, 0, 1)
          ];
          button.style.left = `${cropCorners[index][0] * 100}%`;
          button.style.top = `${cropCorners[index][1] * 100}%`;
        };
        const stop = () => {
          button.removeEventListener("pointermove", move);
          button.removeEventListener("pointerup", stop);
          button.removeEventListener("pointercancel", stop);
        };
        button.addEventListener("pointermove", move);
        button.addEventListener("pointerup", stop);
        button.addEventListener("pointercancel", stop);
      });
      pointsLayer.append(button);
    });
  }

  function rectifyCrop() {
    if (!cropImage) return null;
    const scaleX = cropImage.naturalWidth / cropCanvas.width;
    const scaleY = cropImage.naturalHeight / cropCanvas.height;
    const sourcePoints = cropCorners.map(([x, y]) => [x * cropCanvas.width * scaleX, y * cropCanvas.height * scaleY]);
    const avgWidth = (distance(sourcePoints[0], sourcePoints[1]) + distance(sourcePoints[3], sourcePoints[2])) / 2;
    const avgHeight = (distance(sourcePoints[0], sourcePoints[3]) + distance(sourcePoints[1], sourcePoints[2])) / 2;
    const ratio = avgWidth / Math.max(1, avgHeight);
    const outWidth = Math.max(64, Math.min(1200, Math.round(900 * Math.sqrt(ratio))));
    const outHeight = Math.max(64, Math.min(1200, Math.round(900 / Math.sqrt(ratio))));
    const sourceCanvas = document.createElement("canvas");
    sourceCanvas.width = cropImage.naturalWidth;
    sourceCanvas.height = cropImage.naturalHeight;
    const sourceContext = sourceCanvas.getContext("2d", { willReadFrequently: true });
    sourceContext.drawImage(cropImage, 0, 0);
    const sourceData = sourceContext.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height);
    const inverse = solveHomography([[0, 0], [outWidth, 0], [outWidth, outHeight], [0, outHeight]], sourcePoints);
    if (!inverse) throw new Error("Gilam burchaklarini aniqlab bo'lmadi. Nuqtalarni qayta belgilang.");
    const result = new ImageData(outWidth, outHeight);
    const dest = result.data;
    for (let y = 0; y < outHeight; y++) {
      for (let x = 0; x < outWidth; x++) {
        const denominator = inverse[6] * x + inverse[7] * y + 1;
        const u = (inverse[0] * x + inverse[1] * y + inverse[2]) / denominator;
        const v = (inverse[3] * x + inverse[4] * y + inverse[5]) / denominator;
        if (u < 0 || u >= sourceCanvas.width || v < 0 || v >= sourceCanvas.height) continue;
        const sx = Math.floor(u);
        const sy = Math.floor(v);
        const si = (sy * sourceCanvas.width + sx) * 4;
        const di = (y * outWidth + x) * 4;
        dest[di] = sourceData.data[si];
        dest[di + 1] = sourceData.data[si + 1];
        dest[di + 2] = sourceData.data[si + 2];
        dest[di + 3] = sourceData.data[si + 3];
      }
    }
    const output = document.createElement("canvas");
    output.width = outWidth;
    output.height = outHeight;
    output.getContext("2d").putImageData(result, 0, 0);
    return output.toDataURL("image/jpeg", .88);
  }

  function distance(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

  async function saveNewRug() {
    const name = $("#newRugName").value.trim();
    const size = $("#newRugSize").value.trim();
    const price = Number($("#newRugPrice").value);
    if (!name || !size || !Number.isFinite(price) || price < 0) {
      notify("Gilam nomi, o'lchami va to'g'ri narxni kiriting.", true);
      return;
    }
    if (cloudConfigured && (!cloudService || !cloudUser)) {
      if (cloudService) window.location.assign("login.html");
      else notify("Supabase ulanishi tayyor bo'lishini kuting.", true);
      return;
    }
    try {
      const image = rectifyCrop();
      if (!image) {
        notify("Katalogga qo'shish uchun gilam rasmini tanlang.", true);
        return;
      }
      const details = {
        name, size, price,
        style: $("#newRugStyle").value,
        shape: $("#newRugShape").value
      };
      if (cloudConfigured) {
        const submit = $("#saveRugButton");
        submit.disabled = true;
        try {
          const uploaded = await cloudService.uploadImage(image, name);
          const rug = await cloudService.saveRug({ ...details, image: uploaded.url }, uploaded.path);
          customRugs = customRugs.filter((item) => item.id !== rug.id).concat(rug);
          selectedRug = rug;
          setRugs();
          closeCropModal();
          $("#newRugName").value = "";
          $("#newRugSize").value = "";
          $("#newRugPrice").value = "";
          notify("Gilam do'kon katalogiga saqlandi.");
        } finally {
          submit.disabled = false;
        }
        return;
      }
      const rug = { id: `custom-${Date.now()}`, ...details, image };
      const previous = customRugs;
      customRugs = customRugs.concat(rug);
      if (!saveJson(STORAGE.rugs, customRugs)) {
        customRugs = previous;
        return;
      }
      selectedRug = rug;
      setRugs();
      closeCropModal();
      $("#newRugName").value = "";
      $("#newRugSize").value = "";
      $("#newRugPrice").value = "";
      notify("Gilam katalogga saqlandi.");
    } catch (error) {
      console.error(error);
      notify(error.message || "Gilamni saqlab bo'lmadi.", true);
    }
  }

  async function exportImage() {
    if (!roomImage || !selectedRug) {
      notify("Avval xona rasmi va gilamni tanlang.", true);
      return;
    }
    const scale = Math.min(1, 2400 / roomImage.naturalWidth, 2400 / roomImage.naturalHeight, Math.sqrt(4000000 / (roomImage.naturalWidth * roomImage.naturalHeight)));
    const output = document.createElement("canvas");
    output.width = Math.max(1, Math.round(roomImage.naturalWidth * scale));
    output.height = Math.max(1, Math.round(roomImage.naturalHeight * scale));
    try {
      renderScene(output, maskCanvas, false);
      if ($("#includeInfo").checked) {
        const margin = Math.round(output.width * .025);
        const boxHeight = Math.max(60, Math.round(output.height * .1));
        const fontSize = Math.max(18, Math.round(output.width * .022));
        const info = `${selectedRug.name}  ·  ${selectedRug.size}  ·  ${formatPrice(selectedRug.price)} so'm`;
        const context = output.getContext("2d");
        context.fillStyle = "#292b26";
        context.font = `600 ${fontSize}px "DM Sans", sans-serif`;
        context.fillStyle = "#fffdf2e8";
        context.fillRect(margin, output.height - boxHeight - margin, Math.min(output.width - margin * 2, context.measureText(info).width + margin * 2), boxHeight);
        context.fillStyle = "#292b26";
        context.textBaseline = "middle";
        context.fillText(info, margin * 1.5, output.height - boxHeight / 2 - margin, output.width - margin * 3);
      }
      const format = $("#exportFormat").value;
      const mime = format === "jpg" ? "image/jpeg" : "image/png";
      const link = document.createElement("a");
      link.download = `gilamkor-${selectedRug.name.toLocaleLowerCase("uz").replace(/[^a-z0-9]+/g, "-")}.${format}`;
      link.href = output.toDataURL(mime, .94);
      link.click();
      notify(`${format.toUpperCase()} rasm tayyor va qurilmaga yuklandi.`);
    } catch (error) {
      console.error(error);
      notify("Rasmni tayyorlab bo'lmadi. Xona rasmini kichraytirib qayta urinib ko'ring.", true);
    }
  }

  async function selectRoomPreset(key) {
    persistRoom();
    const sunny = key === "sunny";
    const src = roomSvg(sunny);
    const image = await loadImage(src);
    const room = { id: `sample-${key}`, name: sunny ? "Yorug' xona" : "Yashash xonasi", src };
    await setRoom(room, image);
  }

  async function uploadRoom(file) {
    try {
      persistRoom();
      const result = await dataUrlFromFile(file, 1600, 1300, .84);
      const id = `room-${Date.now()}`;
      const room = { id, name: file.name.replace(/\.[^.]+$/, "") || "Mening xonam", src: result.data };
      rooms[id] = { name: room.name, image: room.src };
      await setRoom(room, result.image);
      notify("Xona rasmi ochildi. Mebel maskasi ushbu xonaga saqlanadi.");
    } catch (error) {
      console.error(error);
      const message = error.message === "Rasmni ochib bo'lmadi."
        ? "Tanlangan rasm ochilmadi. JPG, PNG yoki WebP formatida qayta saqlang."
        : error.message || "Xona rasmini ochib bo'lmadi.";
      notify(message, true);
    }
  }

  function toggleCompare() {
    const button = $("#compareToggle");
    const enabled = button.getAttribute("aria-pressed") !== "true";
    button.setAttribute("aria-pressed", String(enabled));
    $("#compareControls").hidden = !enabled;
    $("#compareLine").classList.toggle("visible", enabled);
    $("#perspectiveOverlay").style.display = enabled ? "none" : "";
    $("#cornerLayer").style.display = enabled || tool !== "corners" ? "none" : "";
    updateComparePosition();
    requestRender();
  }

  function updateComparePosition() {
    compareValue = Number($("#compareRange").value);
    $("#compareLine").style.left = `${compareValue}%`;
    requestRender();
  }

  $("#cloudAccountButton").addEventListener("click", async () => {
    if (!cloudService) {
      notify(cloudConfigured ? "Supabase ulanishi tayyor emas." : "Avval supabase-config.js faylida loyiha URL'i va publishable key'ni kiriting.", true);
      return;
    }
    if (!cloudUser) {
      window.location.assign("login.html");
      return;
    }
    try {
      await cloudService.signOut();
    } catch (error) {
      console.error("Supabase hisobidan chiqib bo'lmadi:", error);
      notify("Hisobdan chiqib bo'lmadi.", true);
    }
  });

  $("#uploadRoomButton").addEventListener("click", chooseRoomImageSource);
  $("#emptyUpload").addEventListener("click", chooseRoomImageSource);
  $("#chooseGallery").addEventListener("click", () => {
    closeRoomImageSource();
    $("#roomFile").click();
  });
  $("#chooseCamera").addEventListener("click", () => {
    closeRoomImageSource();
    $("#cameraFile").click();
  });
  $("#closeSourceChooser").addEventListener("click", closeRoomImageSource);
  $("#sourceChooser").addEventListener("click", (event) => {
    if (event.target === $("#sourceChooser")) closeRoomImageSource();
  });
  $("#roomFile").addEventListener("change", handleRoomFileChange);
  $("#cameraFile").addEventListener("change", handleRoomFileChange);
  document.querySelectorAll(".room-presets button").forEach((button) => button.addEventListener("click", () => {
    selectRoomPreset(button.dataset.room).catch((error) => { console.error(error); notify(error.message, true); });
  }));
  $("#savedRooms").addEventListener("change", async (event) => {
    const room = rooms[event.target.value];
    if (!room || !room.image) return;
    try {
      const image = await loadImage(room.image);
      await setRoom({ id: event.target.value, name: room.name || "Mening xonam", src: room.image }, image);
    } catch (error) {
      console.error(error);
      notify("Saqlangan xona rasmini ochib bo'lmadi.", true);
    }
  });
  document.querySelectorAll(".tool").forEach((button) => button.addEventListener("click", () => setTool(button.dataset.tool)));
  document.querySelectorAll(".shape-option").forEach((button) => button.addEventListener("click", () => {
    shape = button.dataset.shape;
    syncShapeButtons();
    requestRender();
  }));
  ["brightness", "contrast", "opacity", "shadow"].forEach((id) => {
    $(`#${id}`).addEventListener("input", (event) => {
      event.target.nextElementSibling.textContent = `${event.target.value}%`;
      requestRender();
    });
  });
  $("#brushSize").addEventListener("input", (event) => { $("#brushSizeValue").value = event.target.value; });
  $("#searchInput").addEventListener("input", renderCatalog);
  $("#filters").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-filter]");
    if (!button) return;
    filter = button.dataset.filter;
    $("#filters").querySelectorAll("button").forEach((item) => item.classList.toggle("selected", item === button));
    renderCatalog();
  });
  $("#compareToggle").addEventListener("click", toggleCompare);
  $("#compareRange").addEventListener("input", updateComparePosition);
  $("#undoButton").addEventListener("click", restoreMaskSnapshot);
  $("#clearMaskButton").addEventListener("click", () => {
    if (!maskCanvas.width) return;
    saveMaskSnapshot();
    maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
    requestRender();
    persistRoom();
  });
  preview.addEventListener("pointerdown", (event) => {
    if (tool === "corners" || !roomImage) return;
    event.preventDefault();
    preview.setPointerCapture(event.pointerId);
    brushDown = true;
    if (!strokeStarted) { saveMaskSnapshot(); strokeStarted = true; }
    paintMask(event);
  });
  preview.addEventListener("pointermove", (event) => {
    moveBrushCursor(event);
    if (brushDown) paintMask(event);
  });
  preview.addEventListener("pointerleave", () => { $("#brushCursor").hidden = true; });
  const endStroke = () => {
    if (!brushDown) return;
    brushDown = false;
    strokeStarted = false;
    $("#undoButton").disabled = undoStack.length === 0;
    persistRoom();
  };
  preview.addEventListener("pointerup", endStroke);
  preview.addEventListener("pointercancel", endStroke);
  $("#addRugButton").addEventListener("click", openCropModal);
  $("#addRugWide").addEventListener("click", openCropModal);
  $("#closeModal").addEventListener("click", closeCropModal);
  $("#cancelModal").addEventListener("click", closeCropModal);
  $("#rugModal").addEventListener("click", (event) => { if (event.target === $("#rugModal")) closeCropModal(); });
  $("#cropUpload").addEventListener("click", () => $("#rugFile").click());
  $("#rugFile").addEventListener("change", async (event) => {
    const file = event.target.files[0];
    readImageFile(file, async (imageFile) => {
      try {
        const result = await dataUrlFromFile(imageFile, 1600, 1300, .9);
        cropImage = result.image;
        cropCorners = [[.08, .08], [.92, .08], [.92, .92], [.08, .92]];
        $("#cropHelp").textContent = "Gilam chetlariga tortib 4 nuqtani moslang. Burchaklardan tashqaridagi pol avtomatik kesiladi.";
        drawCrop();
      } catch (error) { console.error(error); notify(error.message, true); }
    });
    event.target.value = "";
  });
  $("#saveRugButton").addEventListener("click", saveNewRug);
  $("#downloadButton").addEventListener("click", exportImage);
  $("#resetRoom").addEventListener("click", () => {
    corners = defaultCorners(activeRoom);
    undoStack = [];
    maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
    $("#undoButton").disabled = true;
    $("#brightness").value = "100";
    $("#contrast").value = "100";
    $("#opacity").value = "94";
    $("#shadow").value = "20";
    document.querySelectorAll(".slider-control output").forEach((output, index) => {
      output.textContent = `${["100", "100", "94", "20"][index]}%`;
    });
    updateCorners();
    requestRender();
    persistRoom();
    notify("Xona tahriri qayta tiklandi.");
  });
  $("#exportFormat").addEventListener("change", (event) => {
    $("#downloadButton").setAttribute("aria-label", `${event.target.value.toUpperCase()} formatida yuklab olish`);
  });
  $("#includeInfo").addEventListener("change", (event) => {
    event.target.setAttribute("aria-checked", String(event.target.checked));
  });
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      restoreMaskSnapshot();
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      $("#searchInput").focus();
    }
    if (event.key === "Escape" && !$("#rugModal").hidden) closeCropModal();
    if (event.key === "Escape" && !$("#sourceChooser").hidden) closeRoomImageSource();
  });
  window.addEventListener("resize", () => {
    sizeStage();
    if (!$("#rugModal").hidden) drawCrop();
  });
  if ("ResizeObserver" in window) {
    new ResizeObserver(sizeStage).observe(stageArea);
  }

  (async () => {
    setRugs();
    let active = null;
    try { active = localStorage.getItem(STORAGE.active); } catch (error) { console.warn("Joriy xona tanlovini o'qib bo'lmadi:", error); }
    const savedRoom = active && rooms[active];
    if (savedRoom && savedRoom.image) {
      const savedImage = await loadImage(savedRoom.image);
      await setRoom({ id: active, name: savedRoom.name || "Mening xonam", src: savedRoom.image }, savedImage);
    } else {
      const source = roomSvg(false);
      const firstRoom = await loadImage(source);
      await setRoom({ id: "sample-living", name: "Yashash xonasi", src: source }, firstRoom);
    }
    $("#undoButton").disabled = true;
    setTool("corners");
  })().catch((error) => {
    console.error(error);
    $("#emptyState").hidden = false;
    notify("Ilovani boshlashda xatolik yuz berdi.", true);
  });
})();
