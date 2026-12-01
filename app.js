
/* ==========================================
   CHOSEEY — COMPLETE FRONTEND APP
   Photo Detection + Colour Matching
   AI Model Preview + AI Outfit Preview
   ========================================== */

// Never put your API key in this file.

function initChoosey() {
"use strict";

const API_BASE = "https://choosey-end.onrender.com";

const palette = [
  {name:"Black",hex:"#17191F"},
  {name:"White",hex:"#F1F0E9"},
  {name:"Navy",hex:"#243B64"},
  {name:"Sky blue",hex:"#75C9E8"},
  {name:"Olive",hex:"#687343"},
  {name:"Beige",hex:"#D6BD91"},
  {name:"Grey",hex:"#858B98"},
  {name:"Maroon",hex:"#80364B"},
  {name:"Brown",hex:"#80563E"},
  {name:"Pastel pink",hex:"#E9A9B9"},
  {name:"Lavender",hex:"#A99BD5"},
  {name:"Forest green",hex:"#285B48"},
  {name:"Red",hex:"#C9444C"},
  {name:"Cream",hex:"#EEE0BD"},
  {name:"Teal",hex:"#268B89"}
];

const pairings = {
  Black:["White","Beige","Grey","Olive"],
  White:["Navy","Black","Olive","Sky blue"],
  Navy:["White","Beige","Grey","Olive"],
  "Sky blue":["White","Navy","Beige","Grey"],
  Olive:["White","Black","Beige","Brown"],
  Beige:["Navy","White","Brown","Olive"],
  Grey:["Black","White","Navy","Maroon"],
  Maroon:["Black","Beige","Cream","Grey"],
  Brown:["Cream","Beige","Olive","White"],
  "Pastel pink":["White","Grey","Navy","Black"],
  Lavender:["White","Grey","Navy","Black"],
  "Forest green":["Beige","Cream","Black","Brown"],
  Red:["Black","White","Navy","Grey"],
  Cream:["Brown","Olive","Navy","Maroon"],
  Teal:["White","Beige","Navy","Grey"]
};

const skinHints = {
  Light:["Navy","Forest green","Maroon","Teal","Olive"],
  Medium:["Navy","White","Forest green","Maroon","Sky blue"],
  Dusky:["Cream","White","Sky blue","Olive","Teal"],
  Deep:["White","Cream","Sky blue","Pastel pink","Yellow"]
};

const state = {
  photo:null,
  photoUrl:null,
  detected:null,
  selected:palette[2],
  selectedPant:palette[5],
  skin:"Light",
  mode:"shirt"
};

const $ = id => document.getElementById(id);

function setStatus(message,type="") {
  const el=$("detectStatus");
  if(!el)return;
  el.textContent=message;
  el.className="status"+(type?" "+type:"");
  el.classList.remove("hidden");
}

function showScreen(id) {
  ["welcome","studio","results"].forEach(x=>{
    $(x)?.classList.toggle("hidden",x!==id);
  });
  window.scrollTo({top:0,behavior:"smooth"});
}

// NAVIGATION

$("startBtn")?.addEventListener("click",()=>showScreen("studio"));
$("editBtn")?.addEventListener("click",()=>showScreen("studio"));

// RESET

$("startOverBtn")?.addEventListener("click",()=>{
  state.photo=null;
  state.detected=null;
  state.selected=palette[2];
  state.selectedPant=palette[5];

  if(state.photoUrl)URL.revokeObjectURL(state.photoUrl);
  state.photoUrl=null;

  if($("dressPhoto"))$("dressPhoto").value="";
  $("previewWrap")?.classList.add("hidden");
  $("detectedCard")?.classList.add("hidden");

  if($("detectBtn"))$("detectBtn").disabled=true;

  ["aiModelImage","aiOutfitImage"].forEach(id=>{
    if($(id)){
      $(id).src="";
      $(id).classList.add("hidden");
    }
  });

  ["aiModelPlaceholder","aiOutfitPlaceholder"].forEach(id=>{
    $(id)?.classList.remove("hidden");
  });

  ["aiModelStatus","aiOutfitStatus"].forEach(id=>{
    if($(id))$(id).textContent="";
  });

  renderPalette();
  showScreen("studio");
});

// PHOTO UPLOAD

$("dressPhoto")?.addEventListener("change",e=>{
  const file=e.target.files?.[0];
  if(!file)return;

  if(!file.type.startsWith("image/")){
    setStatus("Please choose an image file.","error");
    e.target.value="";
    return;
  }

  if(file.size>8*1024*1024){
    setStatus("Photo must be under 8 MB.","error");
    e.target.value="";
    return;
  }

  state.photo=file;
  state.detected=null;

  if(state.photoUrl)URL.revokeObjectURL(state.photoUrl);
  state.photoUrl=URL.createObjectURL(file);

  if($("photoPreview"))$("photoPreview").src=state.photoUrl;
  if($("fileName"))$("fileName").textContent=file.name;

  $("previewWrap")?.classList.remove("hidden");
  $("detectedCard")?.classList.add("hidden");

  if($("detectBtn"))$("detectBtn").disabled=false;

  setStatus("Photo ready. Tap Detect clothing colour.");
});

// REMOVE PHOTO

$("removePhoto")?.addEventListener("click",()=>{
  state.photo=null;
  state.detected=null;

  if(state.photoUrl)URL.revokeObjectURL(state.photoUrl);
  state.photoUrl=null;

  if($("dressPhoto"))$("dressPhoto").value="";
  $("previewWrap")?.classList.add("hidden");
  $("detectedCard")?.classList.add("hidden");

  if($("detectBtn"))$("detectBtn").disabled=true;

  setStatus("Photo removed.");
});

// CLOTHING COLOUR DETECTION

$("detectBtn")?.addEventListener("click",async()=>{
  if(!state.photo){
    setStatus("Upload a photo first.","error");
    return;
  }

  const button=$("detectBtn");
  button.disabled=true;
  button.textContent="Analysing photo...";

  try{
    const form=new FormData();
    form.append("file",state.photo);

    const response=await fetch(`${API_BASE}/api/analyze`,{
      method:"POST",
      body:form
    });

    const data=await response.json();

    if(!response.ok){
      throw new Error(data.detail||data.error||"Analysis failed.");
    }

    if(!data.hex||!/^#[0-9a-f]{6}$/i.test(data.hex)){
      throw new Error("Invalid colour returned by server.");
    }

    state.detected=data;

    if($("detectedSwatch"))$("detectedSwatch").style.background=data.hex;
    if($("detectedName"))$("detectedName").textContent=data.color_name||"Detected colour";
    if($("detectedHex"))$("detectedHex").textContent=data.hex.toUpperCase();

    if($("confidenceText")){
      $("confidenceText").textContent=
        data.confidence_label==="high"?"Clear estimate":
        data.confidence_label==="medium"?"Moderate estimate":
        "Low confidence — confirm manually";
    }

    $("detectedCard")?.classList.remove("hidden");

    const match=palette.find(p=>p.name===data.nearest_palette_name)||nearestPalette(data.hex);

    if(match){
      state.selected=match;
      renderPalette();
    }

    setStatus(data.warning||"Colour estimate ready.");

  }catch(error){
    console.error("Detection error:",error);
    setStatus(error.message+" You can still choose manually.","error");
  }finally{
    button.disabled=false;
    button.textContent="Detect clothing colour ✦";
  }
});

// NEAREST PALETTE COLOUR

function nearestPalette(hex){
  if(!hex||!/^#[0-9a-f]{6}$/i.test(hex))return null;

  const rgb=hex.match(/[0-9a-f]{2}/gi).map(x=>parseInt(x,16));
  let best=null;
  let dist=Infinity;

  palette.forEach(p=>{
    const c=p.hex.match(/[0-9a-f]{2}/gi).map(x=>parseInt(x,16));
    const d=rgb.reduce((s,v,i)=>s+(v-c[i])**2,0);

    if(d<dist){
      dist=d;
      best=p;
    }
  });

  return best;
}

// COLOUR PALETTE

function renderPalette(){
  const el=$("colourPalette");
  if(!el)return;

  el.innerHTML="";

  const addGrid=(target,which)=>{
    palette.forEach(c=>{
      const current=which==="pant"?state.selectedPant:state.selected;
      const b=document.createElement("button");

      b.type="button";
      b.className="colour-chip"+(current.name===c.name?" selected":"");
      b.style.background=c.hex;
      b.title=c.name;
      b.setAttribute("aria-label",c.name);

      b.addEventListener("click",()=>{
        if(which==="pant"){
          state.selectedPant=c;
        }else{
          state.selected=c;
          state.detected=null;
          $("detectedCard")?.classList.add("hidden");
        }
        renderPalette();
      });

      target.appendChild(b);
    });
  };

  if(state.mode==="both"){
    const shirtWrap=document.createElement("div");
    const pantWrap=document.createElement("div");

    shirtWrap.innerHTML='<div class="manual-label">Choose shirt colour</div>';
    pantWrap.innerHTML='<div class="manual-label" style="margin-top:13px">Choose pant colour</div>';

    const shirtGrid=document.createElement("div");
    const pantGrid=document.createElement("div");

    shirtGrid.className="colour-palette";
    pantGrid.className="colour-palette";

    shirtWrap.appendChild(shirtGrid);
    pantWrap.appendChild(pantGrid);
    el.append(shirtWrap,pantWrap);

    addGrid(shirtGrid,"shirt");
    addGrid(pantGrid,"pant");

    if($("selectedColourName")){
      $("selectedColourName").textContent=
        state.selected.name+" shirt · "+state.selectedPant.name+" pants";
    }
  }else{
    addGrid(el,"shirt");
    if($("selectedColourName")){
      $("selectedColourName").textContent=state.selected.name;
    }
  }

  if($("selectedDot"))$("selectedDot").style.background=state.selected.hex;
}

renderPalette();

// SKIN TONE

document.querySelectorAll(".skin-option").forEach(b=>{
  b.addEventListener("click",()=>{
    document.querySelectorAll(".skin-option").forEach(x=>x.classList.remove("selected"));
    b.classList.add("selected");
    state.skin=b.dataset.skin;
  });
});

// SHIRT / PANTS / BOTH TABS

document.querySelectorAll(".choice-tab").forEach(b=>{
  b.addEventListener("click",()=>{
    document.querySelectorAll(".choice-tab").forEach(x=>x.classList.remove("active"));
    b.classList.add("active");

    state.mode=b.dataset.mode;

    if($("manualLabel")){
      $("manualLabel").textContent=
        state.mode==="shirt"?"Or select your shirt colour manually":
        state.mode==="pants"?"Or select your pant colour manually":
        "Choose shirt and pant colours below";
    }

    renderPalette();
  });
});

// CLEAR DETECTED COLOUR

$("clearDetected")?.addEventListener("click",()=>{
  state.detected=null;
  $("detectedCard")?.classList.add("hidden");
  setStatus("Manual colour selection is active.");
});

// COLOUR HELPER

function color(name){
  return palette.find(p=>p.name===name)||{name,hex:"#D6BD91"};
}

// OUTFIT RECOMMENDATIONS

function getOutfitOptions(base,skin,style){
  const pairs=pairings[base.name]||pairings.Navy;
  const preferred=skinHints[skin]||[];

  let options=pairs.slice(0,3);

  if(style==="minimal"){
    options=[pairs.includes("Black")?"Black":"Navy","Grey","Beige"];
  }

  if(style==="bold"){
    options=[preferred[0]||pairs[0],pairs[2],pairs[3]];
  }

  if(skin==="Dusky"||skin==="Deep"){
    options=options.map((n,i)=>i===0?(preferred[0]||n):n);
  }

  return [...new Set(options)].slice(0,3);
}

// CURRENT OUTFIT

function getCurrentOutfit(){
  let shirt=state.selected;
  let pants=state.selectedPant;

  if(state.mode==="pants"){
    pants=state.selected;
    shirt=color(getOutfitOptions(state.selected,state.skin,$("style")?.value)[0]);
  }

  if(state.mode==="shirt"){
    shirt=state.selected;
    pants=color(getOutfitOptions(state.selected,state.skin,$("style")?.value)[0]);
  }

  return {shirt,pants};
}

// RECOMMENDATION BUTTON

$("recommendBtn")?.addEventListener("click",()=>{
  try{
    const occasion=$("occasion")?.value||"Casual";
    const style=$("style")?.value||"classic";
    const base=state.selected;
    let outfits=[];

    if(state.mode==="shirt"){
      getOutfitOptions(base,state.skin,style).forEach((pant,i)=>{
        outfits.push({
          shirt:base,
          pants:color(pant),
          reason:`A ${pant.toLowerCase()} pant gives your ${base.name.toLowerCase()} shirt a balanced combination.`
        });
      });
    }else if(state.mode==="pants"){
      getOutfitOptions(base,state.skin,style).forEach(shirt=>{
        outfits.push({
          shirt:color(shirt),
          pants:base,
          reason:`A ${shirt.toLowerCase()} shirt works well with ${base.name.toLowerCase()} pants.`
        });
      });
    }else{
      const chosenPant=state.selectedPant;

      outfits.push({
        shirt:base,
        pants:chosenPant,
        reason:"Your selected shirt and pant combination."
      });

      getOutfitOptions(base,state.skin,style)
        .filter(n=>n!==chosenPant.name)
        .slice(0,2)
        .forEach(pant=>{
          outfits.push({
            shirt:base,
            pants:color(pant),
            reason:`Try ${pant.toLowerCase()} pants for another colour combination.`
          });
        });
    }

    if(!$("resultsGrid"))throw new Error("Results area missing in HTML.");

    if($("resultSummary")){
      $("resultSummary").textContent=
        `Based on your selected colours, ${state.skin.toLowerCase()} skin-tone preference and ${occasion.toLowerCase()}.`;
    }

    $("resultsGrid").innerHTML=outfits.map((outfit,index)=>`
      <div class="result-card">
        <div class="result-card-header"><h3>Option ${index+1}</h3></div>
        <div class="outfit-colors">
          <div class="outfit-color">
            <span class="color-swatch" style="background:${outfit.shirt.hex}"></span>
            <span>Shirt: ${outfit.shirt.name}</span>
          </div>
          <div class="outfit-color">
            <span class="color-swatch" style="background:${outfit.pants.hex}"></span>
            <span>Pants: ${outfit.pants.name}</span>
          </div>
        </div>
        <p class="outfit-reason">${outfit.reason}</p>
        <div class="option-ai-preview">
          <div class="ai-image-container">
            <img class="option-ai-image hidden" alt="AI outfit preview">
            <div class="option-ai-placeholder">
              <span>✨</span>Your AI outfit preview will appear here.
            </div>
          </div>
          <button class="btn btn-secondary option-generate-btn" type="button">
            Generate AI Preview ✦
          </button>
          <div class="option-ai-status"></div>
        </div>
      </div>
    `).join("");

    document.querySelectorAll(".result-card").forEach((card,index)=>{
      card.querySelector(".option-generate-btn")
        ?.addEventListener("click",()=>generateOptionPreview(outfits[index],card));
    });

    showScreen("results");

  }catch(error){
    console.error("Recommendation error:",error);
    setStatus(error.message,"error");
  }
});

// INDEPENDENT RECOMMENDATION AI PREVIEW

async function generateOptionPreview(outfit,card){
  await generateImage({
    mode:"outfit",
    outfit,
    button:card.querySelector(".option-generate-btn"),
    image:card.querySelector(".option-ai-image"),
    placeholder:card.querySelector(".option-ai-placeholder"),
    status:card.querySelector(".option-ai-status")
  });
}

// SHARED IMAGE GENERATION FUNCTION

async function generateImage(config){
  const {mode,outfit,button,image,placeholder,status}=config;

  if(!button||!image||!status||button.disabled)return;

  button.disabled=true;
  button.textContent="Generating...";
  status.textContent="Creating your AI preview. Please wait.";

  try{
    const response=await fetch(`${API_BASE}/api/generate-image`,{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({
        shirt_color:outfit.shirt.name,
        pant_color:outfit.pants.name,
        occasion:$("occasion")?.value||"Casual",
        style:$("style")?.value||"classic",
        mode:mode
      })
    });

    const data=await response.json();

    if(!response.ok){
      throw new Error(data.detail||data.error||"AI image generation failed.");
    }

    const imageUrl=data.image_data_url||data.image_url||data.image;

    if(!imageUrl){
      throw new Error("The AI server returned no image.");
    }

    // Wait until the browser confirms the image loads.
    image.onload=()=>{
      image.classList.remove("hidden");
      placeholder?.classList.add("hidden");
      status.textContent="Your AI preview is ready!";
    };

    image.onerror=()=>{
      image.classList.add("hidden");
      status.textContent="Could not display the generated image.";
    };

    image.src=imageUrl;

    button.textContent=mode==="model"
      ?"Regenerate AI Model ✨"
      :"Regenerate Preview ✨";

  }catch(error){
    console.error("CHOSEEY AI error:",error);
    status.textContent=error.message||"AI generation failed.";
    button.textContent="Try Again ✨";

  }finally{
    button.disabled=false;
  }
}

// MAIN AI MODEL PREVIEW

$("generateModelBtn")?.addEventListener("click",()=>{
  generateImage({
    mode:"model",
    outfit:getCurrentOutfit(),
    button:$("generateModelBtn"),
    image:$("aiModelImage"),
    placeholder:$("aiModelPlaceholder"),
    status:$("aiModelStatus")
  });
});

// MAIN AI OUTFIT PREVIEW

$("generateOutfitBtn")?.addEventListener("click",()=>{
  generateImage({
    mode:"outfit",
    outfit:getCurrentOutfit(),
    button:$("generateOutfitBtn"),
    image:$("aiOutfitImage"),
    placeholder:$("aiOutfitPlaceholder"),
    status:$("aiOutfitStatus")
  });
});

// SERVICE WORKER

if("serviceWorker" in navigator){
  window.addEventListener("load",()=>{
    navigator.serviceWorker.register("./service-worker.js")
      .then(()=>console.log("CHOSEEY app ready!"))
      .catch(error=>console.error("Service worker error:",error));
  });
}

console.log("CHOSEEY initialized successfully.");

} // END INIT CHOOSEY

// SAFE INITIALIZATION

if(document.readyState==="loading"){
  document.addEventListener("DOMContentLoaded",initChoosey);
}else{
  initChoosey();
}
