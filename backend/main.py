import base64
import io
import os

import cv2
import numpy as np
from PIL import Image, UnidentifiedImageError
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from openai import OpenAI

app = FastAPI(title="choseey Colour + AI Fashion API", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # For production, replace with your exact website origin.
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

PALETTE = [
    ("Black", "#17191F"), ("White", "#F1F0E9"), ("Navy", "#243B64"),
    ("Sky blue", "#75C9E8"), ("Olive", "#687343"), ("Beige", "#D6BD91"),
    ("Grey", "#858B98"), ("Maroon", "#80364B"), ("Brown", "#80563E"),
    ("Pastel pink", "#E9A9B9"), ("Lavender", "#A99BD5"),
    ("Forest green", "#285B48"), ("Red", "#C9444C"), ("Cream", "#EEE0BD"),
    ("Teal", "#268B89"),
]

def hex_rgb(value: str):
    value = value.lstrip("#")
    return np.array([int(value[i:i+2], 16) for i in (0, 2, 4)], dtype=np.float32)

def nearest_palette(rgb):
    distances = [(float(np.sum((rgb - hex_rgb(h)) ** 2)), name, h) for name, h in PALETTE]
    distances.sort(key=lambda x: x[0])
    return distances[0][1], distances[0][2], distances[0][0]

def extract_clothing_pixels(image_bgr: np.ndarray):
    h, w = image_bgr.shape[:2]
    scale = min(1.0, 700 / max(h, w))
    if scale < 1:
        image_bgr = cv2.resize(
            image_bgr, (int(w * scale), int(h * scale)),
            interpolation=cv2.INTER_AREA
        )
    h, w = image_bgr.shape[:2]
    margin_x, margin_y = max(2, int(w * 0.07)), max(2, int(h * 0.07))
    rect = (margin_x, margin_y, max(1, w - 2 * margin_x), max(1, h - 2 * margin_y))
    mask = np.zeros((h, w), np.uint8)
    bgd = np.zeros((1, 65), np.float64)
    fgd = np.zeros((1, 65), np.float64)
    try:
        cv2.grabCut(image_bgr, mask, rect, bgd, fgd, 4, cv2.GC_INIT_WITH_RECT)
        foreground = np.where(
            (mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0
        ).astype(np.uint8)
        ratio = float(np.count_nonzero(foreground)) / foreground.size
        if 0.12 <= ratio <= 0.92:
            return image_bgr[foreground > 0], "foreground segmentation"
    except cv2.error:
        pass
    y1, y2 = int(h * 0.15), int(h * 0.85)
    x1, x2 = int(w * 0.15), int(w * 0.85)
    return image_bgr[y1:y2, x1:x2].reshape(-1, 3), "central crop fallback"

def dominant_color(pixels: np.ndarray):
    if len(pixels) == 0:
        raise ValueError("No usable clothing pixels found.")
    sample = pixels.astype(np.uint8)
    if len(sample) > 12000:
        idx = np.linspace(0, len(sample) - 1, 12000).astype(int)
        sample = sample[idx]
    lab = cv2.cvtColor(
        sample.reshape(-1, 1, 3), cv2.COLOR_BGR2LAB
    ).reshape(-1, 3).astype(np.float32)
    k = 3 if len(lab) >= 100 else 1
    criteria = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 35, 0.5)
    _, labels, centers = cv2.kmeans(
        lab, k, None, criteria, 3, cv2.KMEANS_PP_CENTERS
    )
    counts = np.bincount(labels.flatten(), minlength=k)
    dominant_idx = int(np.argmax(counts))
    proportion = float(counts[dominant_idx]) / float(len(labels))
    dominant_lab = centers[dominant_idx].astype(np.uint8).reshape(1, 1, 3)
    dominant_bgr = cv2.cvtColor(dominant_lab, cv2.COLOR_LAB2BGR)[0, 0]
    return dominant_bgr[::-1].astype(int), proportion

class OutfitRequest(BaseModel):
    shirt_color: str = Field(min_length=1, max_length=40)
    pant_color: str = Field(min_length=1, max_length=40)
    occasion: str = Field(default="Casual", max_length=60)
    style: str = Field(default="Balanced", max_length=40)
    mode: str = Field(default="model", pattern="^(model|outfit)$")

def make_prompt(data: OutfitRequest) -> str:
    shirt = data.shirt_color.strip()
    pants = data.pant_color.strip()
    occasion = data.occasion.strip()
    style = data.style.strip()

    if data.mode == "model":
        return (
            "Create a polished, photorealistic men's fashion catalogue image. "
            "Show one adult male fashion model, full body, standing naturally, "
            f"wearing a {shirt} shirt and {pants} trousers. "
            f"The styling is {style} and suitable for {occasion}. "
            "Make the shirt and trousers clearly visible and accurately coloured. "
            "Use a simple elegant studio background, soft even lighting, "
            "realistic fabric texture, tasteful everyday styling, and a clean "
            "e-commerce fashion photography composition. No text, logos, watermark, "
            "collage, extra people, or distracting props."
        )
    return (
        "Create a premium photorealistic men's outfit product flat-lay image. "
        f"Show one {shirt} men's shirt neatly arranged beside one pair of "
        f"{pants} men's trousers, with a simple matching pair of neutral shoes "
        f"and minimal accessories. The style is {style}, suitable for {occasion}. "
        "Keep the two garment colours accurate and visually distinct. "
        "Use a clean warm neutral studio surface, soft natural lighting, "
        "realistic fabric texture, and a tasteful fashion-store catalogue look. "
        "No person, text, logos, watermark, collage, or extra garments."
    )

@app.get("/")
def root():
    return {
        "service": "choseey colour + AI fashion API",
        "status": "ok",
        "docs": "/docs",
        "ai_enabled": bool(os.getenv("OPENAI_API_KEY")),
    }

@app.get("/health")
def health():
    return {"status": "healthy", "ai_enabled": bool(os.getenv("OPENAI_API_KEY"))}

@app.post("/api/analyze")
async def analyze(file: UploadFile = File(...)):
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Please upload a JPG, PNG or WEBP image.")
    raw = await file.read()
    if len(raw) > 8 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Image is larger than 8 MB.")
    try:
        pil = Image.open(io.BytesIO(raw)).convert("RGB")
        if pil.width < 80 or pil.height < 80:
            raise HTTPException(status_code=400, detail="Please upload an image at least 80 × 80 pixels.")
        bgr = cv2.cvtColor(np.array(pil), cv2.COLOR_RGB2BGR)
    except UnidentifiedImageError:
        raise HTTPException(status_code=400, detail="The uploaded file could not be read as an image.")
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=400, detail="Could not read this image. Try another photo.")

    try:
        pixels, method = extract_clothing_pixels(bgr)
        rgb, dominant_share = dominant_color(pixels)
    except Exception:
        raise HTTPException(
            status_code=422,
            detail="We couldn't estimate a main colour. Try a close-up photo with one garment."
        )

    hex_value = "#{:02X}{:02X}{:02X}".format(*rgb.tolist())
    name, palette_hex, distance = nearest_palette(rgb.astype(np.float32))
    normalized_distance = min(1.0, distance / (3 * (255 ** 2)))
    score = 0.65 * dominant_share + 0.35 * (1.0 - normalized_distance)
    confidence = "high" if score >= 0.72 else "medium" if score >= 0.48 else "low"
    warning = "Please confirm the detected shade. Photo lighting can affect the estimate."
    if method == "central crop fallback":
        warning = "Garment separation was uncertain; a close crop may improve the estimate."
        confidence = "low"
    return {
        "hex": hex_value,
        "color_name": name,
        "nearest_palette_name": name,
        "nearest_palette_hex": palette_hex,
        "confidence_label": confidence,
        "dominant_region_share": round(dominant_share, 3),
        "method": method,
        "warning": warning,
    }

@app.post("/api/generate-image")
async def generate_image(request: OutfitRequest):
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="AI image generation is not configured. Add OPENAI_API_KEY to your backend environment variables."
        )

    try:
        client = OpenAI(api_key=api_key)
        result = client.images.generate(
            model=os.getenv("OPENAI_IMAGE_MODEL", "gpt-image-2.6-flare"),
            prompt=make_prompt(request),
            size="1024x1536" if request.mode == "model" else "1024x1024",
            n=1,
            output_format="png",
        )
        image_b64 = result.data[0].b64_json
        if not image_b64:
            raise RuntimeError("The image service returned no image data.")
        return {
            "image_data_url": "data:image/png;base64," + image_b64,
            "mode": request.mode,
            "shirt_color": request.shirt_color,
            "pant_color": request.pant_color,
        }
    except HTTPException:
        raise
    except Exception as exc:
        # Avoid returning secret values or internal request details to the browser.
        raise HTTPException(
            status_code=502,
            detail="AI image generation failed. Check your API account, model access, and backend logs."
        ) from exc
