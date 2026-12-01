// CHOSEEY — main frontend script with independent AI previews
// Never put your OpenAI API key in this file.

const API_BASE = "https://choosey-end.onrender.com";

const palette = [
  { name: "Black", hex: "#17191F" },
  { name: "White", hex: "#F1F0E9" },
  { name: "Navy", hex: "#243B64" },
  { name: "Sky blue", hex: "#75C9E8" },
  { name: "Olive", hex: "#687343" },
  { name: "Beige", hex: "#D6BD91" },
  { name: "Grey", hex: "#858B98" },
  { name: "Maroon", hex: "#80364B" },
  { name: "Brown", hex: "#80563E" },
  { name: "Pastel pink", hex: "#E9A9B9" },
  { name: "Lavender", hex: "#A99BD5" },
  { name: "Forest green", hex: "#285B48" },
  { name: "Red", hex: "#C9444C" },
  { name: "Cream", hex: "#EEE0BD" },
  { name: "Teal", hex: "#268B89" }
];

const pairings = {
  "Black": ["White", "Beige", "Grey", "Olive"],
  "White": ["Navy", "Black", "Olive", "Sky blue"],
  "Navy": ["White", "Beige", "Grey", "Olive"],
  "Sky blue": ["White", "Navy", "Beige", "Grey"],
  "Olive": ["White", "Black", "Beige", "Brown"],
  "Beige": ["Navy", "White", "Brown", "Olive"],
  "Grey": ["Black", "White", "Navy", "Maroon"],
  "Maroon": ["Black", "Beige", "Cream", "Grey"],
  "Brown": ["Cream", "Beige", "Olive", "White"],
  "Pastel pink": ["White", "Grey", "Navy", "Black"],
  "Lavender": ["White", "Grey", "Navy", "Black"],
  "Forest green": ["Beige", "Cream", "Black", "Brown"],
  "Red": ["Black", "White", "Navy", "Grey"],
  "Cream": ["Brown", "Olive", "Navy", "Maroon"],
  "Teal": ["White", "Beige", "Navy", "Grey"]
};

const skinHints = {
  Light: ["Navy", "Forest green", "Maroon", "Teal", "Olive"],
  Medium: ["Navy", "White", "Forest green", "Maroon", "Sky blue"],
  Dusky: ["Cream", "White", "Sky blue", "Olive", "Teal"],
  Deep: ["White", "Cream", "Sky blue", "Pastel pink", "Yellow"]
};

const state = {
  photo: null,
  photoUrl: null,
  detected: null,
  selected: palette[2],
  selectedPant: palette[5],
  skin: "Light",
  mode: "shirt"
};

const $ = id => document.getElementById(id);


// ------------------------------------
// SCREEN NAVIGATION
// ------------------------------------

function showScreen(id) {
  ["welcome", "studio", "results"].forEach(x => {
    $(x)?.classList.toggle("hidden", x !== id);
  });

  window.scrollTo({ top: 0, behavior: "smooth" });
}

$("startBtn").addEventListener("click", () => showScreen("studio"));
$("editBtn").addEventListener("click", () => showScreen("studio"));


// ------------------------------------
// RESET
// ------------------------------------

$("startOverBtn").addEventListener("click", () => {
  state.photo = null;
  state.photoUrl = null;
  state.detected = null;
  state.selected = palette[2];
  state.selectedPant = palette[5];

  $("dressPhoto").value = "";
  $("previewWrap").classList.add("hidden");
  $("detectedCard").classList.add("hidden");
  $("detectBtn").disabled = true;

  $("aiModelImage").src = "";
  $("aiOutfitImage").src = "";

  $("aiModelImage").classList.add("hidden");
  $("aiOutfitImage").classList.add("hidden");

  $("aiModelPlaceholder").classList.remove("hidden");
  $("aiOutfitPlaceholder").classList.remove("hidden");

  $("aiModelStatus").textContent = "";
  $("aiOutfitStatus").textContent = "";

  renderPalette();
  showScreen("studio");
});


// ------------------------------------
// PHOTO UPLOAD
// ------------------------------------

$("dressPhoto").addEventListener("change", e => {
  const file = e.target.files?.[0];

  if (!file) return;

  if (!file.type.startsWith("image/")) {
    setStatus("Please choose an image file.", "error");
    return;
  }

  if (file.size > 8 * 1024 * 1024) {
    setStatus("This photo is over 8 MB. Choose a smaller image.", "error");
    e.target.value = "";
    return;
  }

  state.photo = file;
  state.detected = null;

  if (state.photoUrl) {
    URL.revokeObjectURL(state.photoUrl);
  }

  state.photoUrl = URL.createObjectURL(file);

  $("photoPreview").src = state.photoUrl;
  $("fileName").textContent = file.name;

  $("previewWrap").classList.remove("hidden");
  $("detectBtn").disabled = false;

  $("detectedCard").classList.add("hidden");

  setStatus("Photo ready. Tap Detect clothing colour.");
});


// ------------------------------------
// REMOVE PHOTO
// ------------------------------------

$("removePhoto").addEventListener("click", () => {
  state.photo = null;
  state.detected = null;

  if (state.photoUrl) {
    URL.revokeObjectURL(state.photoUrl);
    state.photoUrl = null;
  }

  $("dressPhoto").value = "";
  $("previewWrap").classList.add("hidden");
  $("detectBtn").disabled = true;
  $("detectedCard").classList.add("hidden");

  setStatus("Photo removed.");
});


// ------------------------------------
// DETECT CLOTHING COLOUR
// ------------------------------------

$("detectBtn").addEventListener("click", async () => {
  if (!state.photo) return;

  $("detectBtn").disabled = true;
  $("detectBtn").textContent = "Analysing photo…";

  setStatus("Analysing the clothing area. This may take a few seconds.");

  try {
    const form = new FormData();
    form.append("file", state.photo);

    const response = await fetch(`${API_BASE}/api/analyze`, {
      method: "POST",
      body: form
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.detail || data.error || "Could not analyse this photo."
      );
    }

    state.detected = data;

    $("detectedSwatch").style.background = data.hex;
    $("detectedName").textContent = data.color_name;
    $("detectedHex").textContent = data.hex.toUpperCase();

    $("confidenceText").textContent =
      data.confidence_label === "high"
        ? "Clear estimate"
        : data.confidence_label === "medium"
          ? "Moderate estimate"
          : "Low confidence — please confirm manually";

    $("detectedCard").classList.remove("hidden");

    const match =
      palette.find(p => p.name === data.nearest_palette_name) ||
      nearestPalette(data.hex);

    if (match) {
      state.selected = match;
      renderPalette();
    }

    setStatus(
      data.warning ||
      "Colour estimate ready. Compare it with your garment."
    );

  } catch (err) {
    setStatus(
      err.message + " You can still choose manually.",
      "error"
    );

  } finally {
    $("detectBtn").disabled = false;
    $("detectBtn").textContent = "Detect clothing colour ✦";
  }
});


// ------------------------------------
// STATUS MESSAGE
// ------------------------------------

function setStatus(message, type = "") {
  const el = $("detectStatus");

  el.textContent = message;
  el.className = "status" + (type ? " " + type : "");
  el.classList.remove("hidden");
}


// ------------------------------------
// FIND NEAREST PALETTE COLOUR
// ------------------------------------

function nearestPalette(hex) {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) {
    return null;
  }

  const rgb = hex.match(/[0-9a-f]{2}/gi).map(x => parseInt(x, 16));

  let best = null;
  let dist = Infinity;

  palette.forEach(p => {
    const c = p.hex.match(/[0-9a-f]{2}/gi).map(x => parseInt(x, 16));

    const d = rgb.reduce(
      (s, v, i) => s + (v - c[i]) ** 2,
      0
    );

    if (d < dist) {
      dist = d;
      best = p;
    }
  });

  return best;
}


// ------------------------------------
// RENDER COLOUR PALETTE
// ------------------------------------

function renderPalette() {
  const el = $("colourPalette");

  el.innerHTML = "";

  const addGrid = (target, which) => {
    palette.forEach(c => {
      const current =
        which === "pant"
          ? state.selectedPant
          : state.selected;

      const b = document.createElement("button");

      b.className =
        "colour-chip" +
        (current.name === c.name ? " selected" : "");

      b.style.background = c.hex;
      b.title = c.name;
      b.setAttribute("aria-label", c.name);

      b.addEventListener("click", () => {
        if (which === "pant") {
          state.selectedPant = c;
        } else {
          state.selected = c;
          state.detected = null;
          $("detectedCard").classList.add("hidden");
        }

        renderPalette();
      });

      target.appendChild(b);
    });
  };

  if (state.mode === "both") {
    const shirtWrap = document.createElement("div");
    const pantWrap = document.createElement("div");

    shirtWrap.innerHTML =
      '<div class="manual-label">Choose shirt colour</div>';

    pantWrap.innerHTML =
      '<div class="manual-label" style="margin-top:13px">Choose pant colour</div>';

    const shirtGrid = document.createElement("div");
    const pantGrid = document.createElement("div");

    shirtGrid.className = "colour-palette";
    pantGrid.className = "colour-palette";

    shirtWrap.appendChild(shirtGrid);
    pantWrap.appendChild(pantGrid);

    el.append(shirtWrap, pantWrap);

    addGrid(shirtGrid, "shirt");
    addGrid(pantGrid, "pant");

    $("selectedColourName").textContent =
      state.selected.name +
      " shirt · " +
      state.selectedPant.name +
      " pants";

  } else {
    addGrid(el, "shirt");

    $("selectedColourName").textContent =
      state.selected.name;
  }

  $("selectedDot").style.background = state.selected.hex;
}

renderPalette();


// ------------------------------------
// SKIN TONE SELECTION
// ------------------------------------

document.querySelectorAll(".skin-option").forEach(b => {
  b.addEventListener("click", () => {
    document.querySelectorAll(".skin-option").forEach(x => {
      x.classList.remove("selected");
    });

    b.classList.add("selected");
    state.skin = b.dataset.skin;
  });
});


// ------------------------------------
// SHIRT / PANTS / BOTH TABS
// ------------------------------------

document.querySelectorAll(".choice-tab").forEach(b => {
  b.addEventListener("click", () => {
    document.querySelectorAll(".choice-tab").forEach(x => {
      x.classList.remove("active");
    });

    b.classList.add("active");
    state.mode = b.dataset.mode;

    $("manualLabel").textContent =
      state.mode === "shirt"
        ? "Or select your shirt colour manually"
        : state.mode === "pants"
          ? "Or select your pant colour manually"
          : "Choose shirt and pant colours below";

    renderPalette();
  });
});


// ------------------------------------
// CLEAR DETECTED COLOUR
// ------------------------------------

$("clearDetected").addEventListener("click", () => {
  state.detected = null;

  $("detectedCard").classList.add("hidden");

  setStatus("Manual colour selection is active.");
});


// ------------------------------------
// COLOUR HELPER
// ------------------------------------

function color(name) {
  return (
    palette.find(p => p.name === name) ||
    { name, hex: "#D6BD91" }
  );
}


// ------------------------------------
// OUTFIT COLOUR PAIRINGS
// ------------------------------------

function getOutfitOptions(base, skin, style) {
  const pairs = pairings[base.name] || pairings.Navy;

  let options = [pairs[0], pairs[1], pairs[2]];

  const preferred = skinHints[skin] || [];

  if (style === "minimal") {
    options = [
      pairs.includes("Black") ? "Black" : "Navy",
      "Grey",
      "Beige"
    ];
  }

  if (style === "bold") {
    options = [
      preferred[0] || pairs[0],
      pairs[2],
      pairs[3]
    ];
  }

  if (skin === "Dusky" || skin === "Deep") {
    options = options.map((n, i) =>
      i === 0 ? (preferred[0] || n) : n
    );
  }

  return [...new Set(options)].slice(0, 3);
}


// ------------------------------------
// GET CURRENT OUTFIT
// ------------------------------------

function getCurrentOutfit() {
  let shirt = state.selected;
  let pants = state.selectedPant;

  if (state.mode === "pants") {
    pants = state.selected;

    shirt = color(
      getOutfitOptions(
        state.selected,
        state.skin,
        $("style").value
      )[0]
    );
  }

  if (state.mode === "shirt") {
    shirt = state.selected;

    pants = color(
      getOutfitOptions(
        state.selected,
        state.skin,
        $("style").value
      )[0]
    );
  }

  return { shirt, pants };
}


// ------------------------------------
// GENERATE THREE OUTFIT RECOMMENDATIONS
// ------------------------------------

$("recommendBtn").addEventListener("click", () => {
  const occasion = $("occasion").value;
  const style = $("style").value;
  const base = state.selected;

  let outfits = [];

  // SHIRT MODE
  if (state.mode === "shirt") {
    getOutfitOptions(base, state.skin, style).forEach((pant, i) => {
      outfits.push({
        title: [
          "Easy everyday match",
          "Smart contrast",
          "A little more colour"
        ][i],

        desc:
          "Keep your selected shirt and pair it with this pant shade.",

        shirt: base,
        pants: color(pant),

        reason:
          `A ${pant.toLowerCase()} pant gives your ` +
          `${base.name.toLowerCase()} shirt a balanced combination.`
      });
    });
  }

  // PANTS MODE
  else if (state.mode === "pants") {
    getOutfitOptions(base, state.skin, style).forEach((shirt, i) => {
      outfits.push({
        title: [
          "Clean and classic",
          "Fresh contrast",
          "Standout pairing"
        ][i],

        desc:
          "Keep your selected pants and pair them with this shirt shade.",

        shirt: color(shirt),
        pants: base,

        reason:
          `A ${shirt.toLowerCase()} shirt works well with ` +
          `${base.name.toLowerCase()} pants.`
      });
    });
  }

  // BOTH MODE
  else {
    const chosenPant = state.selectedPant;

    outfits.push({
      title: "Your selected combination",
      desc: "Your chosen shirt and pant colours.",
      shirt: base,
      pants: chosenPant,

      reason:
        `Your ${base.name.toLowerCase()} shirt and ` +
        `${chosenPant.name.toLowerCase()} pants are your selected combination.`
    });

    getOutfitOptions(base, state.skin, style)
      .filter(n => n !== chosenPant.name)
      .slice(0, 2)
      .forEach((pant, i) => {
        outfits.push({
          title: [
            "Alternative match",
            "Another colour idea"
          ][i],

          desc:
            "Keep your shirt and try this alternative pant shade.",

          shirt: base,
          pants: color(pant),

          reason:
            `Try ${pant.toLowerCase()} pants for a different colour balance.`
        });
      });
  }

  // RESULT SUMMARY
  $("resultSummary").textContent =
    `Based on your selected colours, ` +
    `${state.skin.toLowerCase()} skin-tone preference and ` +
    `${occasion.toLowerCase()}.`;


  // CREATE RESULT CARDS
  $("resultsGrid").innerHTML = outfits.map((outfit, index) => `
    <div class="result-card">

      <div class="result-card-header">
        <h3>Option ${index + 1}</h3>
      </div>

      <div class="outfit-colors">

        <div class="outfit-color">
          <span
            class="color-swatch"
            style="background:${outfit.shirt.hex}"
          ></span>

          <span>
            Shirt: ${outfit.shirt.name}
          </span>
        </div>

        <div class="outfit-color">
          <span
            class="color-swatch"
            style="background:${outfit.pants.hex}"
          ></span>

          <span>
            Pants: ${outfit.pants.name}
          </span>
        </div>

      </div>

      <p class="outfit-reason">
        ${outfit.reason}
      </p>

      <div class="option-ai-preview">

        <div class="ai-image-container">

          <img
            class="option-ai-image hidden"
            alt="AI preview of ${outfit.shirt.name} shirt and ${outfit.pants.name} pants"
          >

          <div class="option-ai-placeholder">
            <span>✨</span>
            Your AI outfit preview will appear here.
          </div>

        </div>

        <button
          class="btn btn-secondary option-generate-btn"
          type="button"
        >
          Generate AI Preview ✦
        </button>

        <div class="option-ai-status"></div>

      </div>

    </div>
  `).join("");


  // EACH CARD GETS ITS OWN GENERATE BUTTON
  document.querySelectorAll(".result-card").forEach((card, index) => {
    const button = card.querySelector(".option-generate-btn");

    button.addEventListener("click", () => {
      generateOptionPreview(outfits[index], card);
    });
  });

  showScreen("results");
});


// ------------------------------------
// GENERATE INDEPENDENT AI IMAGE
// FOR EACH RECOMMENDATION CARD
// ------------------------------------

async function generateOptionPreview(outfit, card) {
  const button = card.querySelector(".option-generate-btn");
  const image = card.querySelector(".option-ai-image");
  const placeholder = card.querySelector(".option-ai-placeholder");
  const status = card.querySelector(".option-ai-status");

  // Prevent duplicate clicks while generating
  if (button.disabled) return;

  button.disabled = true;
  button.textContent = "Generating...";

  status.textContent =
    "Creating your outfit preview. Please wait.";

  try {
    const response = await fetch(`${API_BASE}/api/generate-image`, {
      method: "POST",

      headers: {
        "Content-Type": "application/json"
      },

      body: JSON.stringify({
        // IMPORTANT: Send colour names, not JavaScript objects.
        shirt_color: outfit.shirt.name,
        pant_color: outfit.pants.name,

        occasion: $("occasion").value,
        style: $("style").value,

        mode: "outfit"
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.detail ||
        data.error ||
        "Image generation failed."
      );
    }

    const imageUrl =
      data.image_data_url ||
      data.image_url ||
      data.image;

    if (!imageUrl) {
      throw new Error(
        "The server did not return an image."
      );
    }

    // Update only this recommendation card.
    image.src = imageUrl;

    image.classList.remove("hidden");
    placeholder.classList.add("hidden");

    status.textContent =
      "Your AI outfit preview is ready!";

    button.textContent =
      "Regenerate Preview ✦";

  } catch (error) {
    console.error("AI preview error:", error);

    status.textContent =
      error.message ||
      "Could not generate the preview. Please try again.";

    button.textContent =
      "Try Again ✦";

  } finally {
    button.disabled = false;
  }
}


// ------------------------------------
// SERVICE WORKER
// ------------------------------------

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js")
      .then(() => console.log("Choseey app ready!"))
      .catch(error =>
        console.error("Service worker error:", error)
      );
  });
}