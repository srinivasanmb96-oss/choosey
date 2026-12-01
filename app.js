
/* CHOSEEY — Shirts + T-Shirts + AI Preview */

function initChoosey() {
"use strict";

const API = "https://choosey-end.onrender.com";

const palette = [
 {name:"Black",hex:"#17191F"},
 {name:"White",hex:"#F1F0E9"},
 {name:"Navy",hex:"#243B64"},
 {name:"Sky Blue",hex:"#75C9E8"},
 {name:"Olive",hex:"#687343"},
 {name:"Beige",hex:"#D6BD91"},
 {name:"Grey",hex:"#858B98"},
 {name:"Maroon",hex:"#80364B"},
 {name:"Brown",hex:"#80563E"},
 {name:"Pink",hex:"#E9A9B9"},
 {name:"Lavender",hex:"#A99BD5"},
 {name:"Green",hex:"#285B48"},
 {name:"Red",hex:"#C9444C"},
 {name:"Cream",hex:"#EEE0BD"}
];

const pairs = {
 Black:["White","Beige","Grey"],
 White:["Navy","Black","Olive"],
 Navy:["White","Beige","Grey"],
 "Sky Blue":["White","Navy","Grey"],
 Olive:["White","Black","Beige"],
 Beige:["Navy","White","Brown"],
 Grey:["Black","White","Navy"],
 Maroon:["Black","Cream","Grey"],
 Brown:["Cream","Beige","White"],
 Pink:["White","Grey","Navy"],
 Lavender:["White","Grey","Black"],
 Green:["Beige","Cream","Black"],
 Red:["Black","White","Navy"],
 Cream:["Brown","Olive","Navy"]
};

const $ = id => document.getElementById(id);

const state = {
 photo:null, photoUrl:null, detected:null,
 selected:palette[2], selectedPant:palette[5],
 skin:"Light", mode:"shirt"
};

const color = name =>
 palette.find(p=>p.name===name) || palette[5];

function status(msg,type="") {
 const el=$("detectStatus");
 if(el){
  el.textContent=msg;
  el.className="status "+type;
  el.classList.remove("hidden");
 }
}

function screen(id) {
 ["welcome","studio","results"].forEach(x=>
  $(x)?.classList.toggle("hidden",x!==id)
 );
 window.scrollTo({top:0,behavior:"smooth"});
}

// NAVIGATION

$("startBtn")?.addEventListener("click",()=>screen("studio"));
$("editBtn")?.addEventListener("click",()=>screen("studio"));

// PHOTO UPLOAD

$("dressPhoto")?.addEventListener("change",e=>{
 const file=e.target.files[0];
 if(!file)return;

 if(!file.type.startsWith("image/") || file.size>8*1024*1024){
  status("Choose an image under 8 MB.","error");
  e.target.value="";
  return;
 }

 state.photo=file;
 state.detected=null;

 if(state.photoUrl)URL.revokeObjectURL(state.photoUrl);
 state.photoUrl=URL.createObjectURL(file);

 $("photoPreview").src=state.photoUrl;
 $("fileName").textContent=file.name;
 $("previewWrap")?.classList.remove("hidden");
 $("detectedCard")?.classList.add("hidden");
 $("detectBtn").disabled=false;

 status("Photo uploaded successfully.");
});

// REMOVE PHOTO

$("removePhoto")?.addEventListener("click",()=>{
 state.photo=null;
 state.detected=null;

 if(state.photoUrl)URL.revokeObjectURL(state.photoUrl);
 state.photoUrl=null;

 $("dressPhoto").value="";
 $("previewWrap")?.classList.add("hidden");
 $("detectedCard")?.classList.add("hidden");
 $("detectBtn").disabled=true;

 status("Photo removed.");
});

// COLOUR DETECTION

$("detectBtn")?.addEventListener("click",async()=>{
 if(!state.photo)return status("Upload a photo first.","error");

 const btn=$("detectBtn");
 btn.disabled=true;
 btn.textContent="Analysing...";

 try{
  const form=new FormData();
  form.append("file",state.photo);

  const res=await fetch(`${API}/api/analyze`,{
   method:"POST",body:form
  });

  const data=await res.json();
  if(!res.ok)throw Error(data.detail||"Detection failed");

  if(!/^#[0-9a-f]{6}$/i.test(data.hex||""))
   throw Error("Invalid colour response");

  state.detected=data;

  $("detectedSwatch").style.background=data.hex;
  $("detectedName").textContent=data.color_name||"Detected colour";
  $("detectedHex").textContent=data.hex.toUpperCase();
  $("confidenceText").textContent=data.confidence_label||"Estimated colour";

  $("detectedCard")?.classList.remove("hidden");

  state.selected=palette.find(p=>p.name===data.nearest_palette_name)
   ||nearest(data.hex);

  renderPalette();
  status(data.warning||"Colour detected.");

 }catch(e){
  status(e.message+" Choose a colour manually.","error");
 }finally{
  btn.disabled=false;
  btn.textContent="Detect clothing colour ✦";
 }
});

function nearest(hex){
 const rgb=hex.match(/[0-9a-f]{2}/gi).map(x=>parseInt(x,16));
 return palette.reduce((best,p)=>{
  const c=p.hex.match(/[0-9a-f]{2}/gi).map(x=>parseInt(x,16));
  const d=rgb.reduce((s,v,i)=>s+(v-c[i])**2,0);
  return d<best.d?{p,d}:best;
 },{p:palette[0],d:Infinity}).p;
}

// CLOTHING SELECTION

document.querySelectorAll(".choice-tab").forEach(btn=>{
 btn.addEventListener("click",()=>{
  document.querySelectorAll(".choice-tab").forEach(b=>b.classList.remove("active"));
  btn.classList.add("active");
  state.mode=btn.dataset.mode;
  $("manualLabel").textContent=
   state.mode==="pants"?"Choose pant colour":
   state.mode==="both"?"Choose topwear and pant colours":
   `Choose ${state.mode==="tshirt"?"T-shirt":"shirt"} colour`;
  renderPalette();
 });
});

// COLOUR PALETTE

function renderPalette(){
 const el=$("colourPalette");
 if(!el)return;
 el.innerHTML="";

 function grid(which){
  const current=which==="pants"?state.selectedPant:state.selected;
  const wrap=document.createElement("div");
  wrap.className="colour-palette";

  palette.forEach(c=>{
   const b=document.createElement("button");
   b.type="button";
   b.className="colour-chip"+(current.name===c.name?" selected":"");
   b.style.background=c.hex;
   b.title=c.name;

   b.onclick=()=>{
    if(which==="pants")state.selectedPant=c;
    else{
     state.selected=c;
     state.detected=null;
     $("detectedCard")?.classList.add("hidden");
    }
    renderPalette();
   };
   wrap.appendChild(b);
  });
  return wrap;
 }

 if(state.mode==="both"){
  el.append("Topwear colour");
  el.appendChild(grid("top"));
  el.append("Pant colour");
  el.appendChild(grid("pants"));
 }else{
  el.appendChild(grid(state.mode==="pants"?"pants":"top"));
 }

 if($("selectedColourName"))
  $("selectedColourName").textContent=
   state.selected.name+" / "+state.selectedPant.name;

 if($("selectedDot"))
  $("selectedDot").style.background=state.selected.hex;
}

renderPalette();

$("clearDetected")?.addEventListener("click",()=>{
 state.detected=null;
 $("detectedCard")?.classList.add("hidden");
 status("Manual colour selection active.");
});

// SKIN TONE

document.querySelectorAll(".skin-option").forEach(btn=>{
 btn.onclick=()=>{
  document.querySelectorAll(".skin-option").forEach(b=>b.classList.remove("selected"));
  btn.classList.add("selected");
  state.skin=btn.dataset.skin;
 };
});

// OUTFIT COLOURS

function recommendations(base){
 return (pairs[base.name]||pairs.Navy).slice(0,3).map(color);
}

function currentOutfit(){
 let top=state.selected;
 let pants=state.selectedPant;

 if(state.mode==="pants"){
  pants=state.selected;
  top=recommendations(state.selected)[0];
 }else if(state.mode!=="both"){
  pants=recommendations(state.selected)[0];
 }

 return {
  top, pants,
  topType:state.mode==="tshirt"?"T-Shirt":"Shirt"
 };
}

// RECOMMENDATIONS

$("recommendBtn")?.addEventListener("click",()=>{
 try{
  const base=state.selected;
  const options=[];

  if(state.mode==="both"){
   options.push({
    top:base,pants:state.selectedPant,
    topType:"Shirt"
   });
  }else if(state.mode==="pants"){
   recommendations(base).forEach(top=>
    options.push({top,pants:base,topType:"Shirt"})
   );
  }else{
   recommendations(base).forEach(pants=>
    options.push({top:base,pants,topType:state.mode==="tshirt"?"T-Shirt":"Shirt"})
   );
  }

  $("resultSummary").textContent=
   `Recommendations for ${state.skin} skin tone and ${$("occasion")?.value||"Casual"} occasion.`;

  $("resultsGrid").innerHTML=options.map((o,i)=>`
   <div class="result-card">
    <h3>Option ${i+1}</h3>
    <p>${o.topType}: ${o.top.name}</p>
    <p>Pants: ${o.pants.name}</p>
    <p>Colour combination for your outfit.</p>
    <div class="option-ai-preview">
     <div class="ai-image-container">
      <img class="option-ai-image hidden" alt="AI outfit">
      <div class="option-ai-placeholder">✨ AI preview will appear here</div>
     </div>
     <button class="btn btn-secondary option-generate-btn">
      Generate AI Preview ✦
     </button>
     <div class="option-ai-status"></div>
    </div>
   </div>
  `).join("");

  document.querySelectorAll(".result-card").forEach((card,i)=>{
   card.querySelector(".option-generate-btn").onclick=()=>
    generateImage(options[i],card);
  });

  screen("results");
 }catch(e){
  status(e.message,"error");
 }
});

// AI IMAGE GENERATION

async function generateImage(outfit,card,mode="outfit"){
 const button=card.querySelector("button");
 const image=card.querySelector("img");
 const placeholder=card.querySelector(".option-ai-placeholder");
 const message=card.querySelector(".option-ai-status");

 button.disabled=true;
 button.textContent="Generating...";
 message.textContent="Creating AI preview...";

 try{
  const res=await fetch(`${API}/api/generate-image`,{
   method:"POST",
   headers:{"Content-Type":"application/json"},
   body:JSON.stringify({
    shirt_color:outfit.top.name,
    pant_color:outfit.pants.name,
    topwear_type:outfit.topType,
    occasion:$("occasion")?.value||"Casual",
    style:$("style")?.value||"classic",
    mode
   })
  });

  const data=await res.json();
  if(!res.ok)throw Error(data.detail||"Image generation failed");

  const src=data.image_data_url||data.image_url||data.image;
  if(!src)throw Error("No image returned");

  image.onload=()=>{
   image.classList.remove("hidden");
   placeholder?.classList.add("hidden");
   message.textContent="AI preview ready!";
  };
  image.onerror=()=>message.textContent="Image display failed.";
  image.src=src;

  button.textContent="Regenerate Preview ✨";

 }catch(e){
  message.textContent=e.message;
  button.textContent="Try Again ✨";
 }finally{
  button.disabled=false;
 }
}

// MAIN AI PREVIEWS

$("generateModelBtn")?.addEventListener("click",()=>{
 const outfit=currentOutfit();
 generateImage(outfit,{
  querySelector:s=>({
   "button":$("generateModelBtn"),
   "img":$("aiModelImage"),
   ".option-ai-placeholder":$("aiModelPlaceholder"),
   ".option-ai-status":$("aiModelStatus")
  }[s])
 },"model");
});

$("generateOutfitBtn")?.addEventListener("click",()=>{
 const outfit=currentOutfit();
 generateImage(outfit,{
  querySelector:s=>({
   "button":$("generateOutfitBtn"),
   "img":$("aiOutfitImage"),
   ".option-ai-placeholder":$("aiOutfitPlaceholder"),
   ".option-ai-status":$("aiOutfitStatus")
  }[s])
 },"outfit");
});

// RESET

$("startOverBtn")?.addEventListener("click",()=>{
 state.photo=null;
 state.detected=null;
 state.selected=palette[2];
 state.selectedPant=palette[5];

 if(state.photoUrl)URL.revokeObjectURL(state.photoUrl);
 state.photoUrl=null;

 $("dressPhoto").value="";
 $("previewWrap")?.classList.add("hidden");
 $("detectedCard")?.classList.add("hidden");
 $("detectBtn").disabled=true;

 ["aiModelImage","aiOutfitImage"].forEach(id=>{
  $(id).src="";
  $(id).classList.add("hidden");
 });
 ["aiModelPlaceholder","aiOutfitPlaceholder"].forEach(id=>
  $(id)?.classList.remove("hidden")
 );

 renderPalette();
 screen("studio");
});

// SERVICE WORKER

if("serviceWorker" in navigator){
 window.addEventListener("load",()=>{
  navigator.serviceWorker.register("./service-worker.js")
   .catch(console.error);
 });
}

console.log("CHOSEEY ready!");
}

if(document.readyState==="loading")
 document.addEventListener("DOMContentLoaded",initChoosey);
else initChoosey();
