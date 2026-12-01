import io
import logging
import os
from typing import Literal

import cv2
import numpy as np
from PIL import Image, UnidentifiedImageError
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from openai import OpenAI
from pydantic import BaseModel, Field

# ------------------------------------------------------------
# Choseey Colour + AI Fashion API
# ------------------------------------------------------------

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("choseey")

app = FastAPI(title="choseey Colour + AI Fashion API", version="2.1.0")

# For production, replace "*" with your exact GitHub Pages website origin.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

PALETTE = [
    ("Black", "#17191F"),
    ("White", "#F1F0E9"),
    ("Navy", "#243B64"),
    ("Sky blue", "#75C9E8"),
    ("Olive", "#687343"),
    ("Beige", "#D6BD91"),
    ("Grey", "#858B98"),
    ("Maroon", "#80364B"),
    ("Brown", "#80563E"),
    ("Pastel pink", "#E9A9B9"),
    ("Lavender", "#A99BD5"),
    ("Forest green", "#285B48"),
    ("Red", "#C9444C"),
    ("Cream", "#EEE0BD"),
    ("Teal", "#268B89"),
]


def hex_rgb(value: str) -> np.ndarray:
    value = value.lstrip("#")
    return np.array(
        [int(value[i:i + 2], 16) for i in (0, 2, 4)],
        dtype=np.float32,
    )


def nearest_palette(rgb: np.ndarray):
    distances = [
        (float(np.sum((rgb - hex_rgb(hex_value)) ** 2)), name, hex_value)
        for name, hex_value in PALETTE
    ]
    distances.sort(key=lambda item: item[0])
    return distances[0][1], distances[0][2], distances[0][0]


def extract_clothing_pixels(image_bgr: np.ndarray):
    """Try GrabCut; use a central crop if automatic separation is uncertain."""
    height, width = image_bgr.shape[:2]

    scale = min(1.0, 700 / max(height, width))
    if scale < 1:
        image_bgr = cv2.resize(
            image_bgr,
            (max(1, int(width * scale)), max(1, int(height * scale))),
            interpolation=cv2.INTER_AREA,
        )

    height, width = image_bgr.shape[:2]
    margin_x = max(2, int(width * 0.07))
    margin_y = max(2, int(height * 0.07))
    rect = (
        margin_x,
        margin_y,
        max(1, width - 2 * margin_x),
        max(1, height - 2 * margin_y),
    )

    mask = np.zeros((height, width), np.uint8)
    background_model = np.zeros((1, 65), np.float64)
    foreground_model = np.zeros((1, 65), np.float64)

    try:
        cv2.grabCut(
            image_bgr,
            mask,
            rect,
            background_model,
            foreground_model,
            4,
            cv2.GC_INIT_WITH_RECT,
        )
        foreground = np.where(
            (mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD),
            255,
            0,
        ).astype(np.uint8)

        foreground_ratio = float(np.count_nonzero(foreground)) / foreground.size
        if 0.12 <= foreground_ratio <= 0.92:
            return image_bgr[foreground > 0], "foreground segmentation"
    except cv2.error:
        logger.warning("GrabCut segmentation failed; using central crop.")

    y1, y2 = int(height * 0.15), int(height * 0.85)
    x1, x2 = int(width * 0.15), int(width * 0.85)
    crop = image_bgr[y1:y2, x1:x2]
    return crop.reshape(-1, 3), "central crop fallback"


def dominant_color(pixels: np.ndarray):
    if pixels is None or len(pixels) == 0:
        raise ValueError("No usable clothing pixels found.")

    sample = pixels.astype(np.uint8)
    if len(sample) > 12000:
        indices = np.linspace(0, len(sample) - 1, 12000).astype(int)
        sample = sample[indices]

    lab = cv2.cvtColor(
        sample.reshape(-1, 1, 3),
        cv2.COLOR_BGR2LAB,
    ).reshape(-1, 3).astype(np.float32)

    cluster_count = 3 if len(lab) >= 100 else 1
    criteria = (
        cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER,
        35,
        0.5,
    )

    _, labels, centers = cv2.kmeans(
        lab,
        cluster_count,
        None,
        criteria,
        3,
        cv2.KMEANS_PP_CENTERS,
    )

    counts = np.bincount(labels.flatten(), minlength=cluster_count)
    dominant_index = int(np.argmax(counts))
    dominant_share = float(counts[dominant_index]) / float(len(labels))

    dominant_lab = centers[dominant_index].astype(np.uint8).reshape(1, 1, 3)
    dominant_bgr = cv2.cvtColor(dominant_lab, cv2.COLOR_LAB2BGR)[0, 0]
    rgb = dominant_bgr[::-1].astype(int)

    return rgb, dominant_share


class OutfitRequest(BaseModel):
    shirt_color: str = Field(min_length=1, max_length=40)
    pant_color: str = Field(min_length=1, max_length=40)
    occasion: str = Field(default="Casual", max_length=60)
    style: str = Field(default="Balanced", max_length=40)
    mode: Literal["model", "outfit"] = "model"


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
            "e-commerce fashion photography composition. No text, logos, "
            "watermarks, collage, extra people, or distracting props."
        )

    return (
        "Create a premium photorealistic men's outfit product flat-lay image. "
        f"Show one {shirt} men's shirt neatly arranged beside one pair of "
        f"{pants} men's trousers, with simple neutral shoes and minimal "
        f"accessories. The style is {style}, suitable for {occasion}. "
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
    return {
        "status": "healthy",
        "ai_enabled": bool(os.getenv("OPENAI_API_KEY")),
    }


@app.post("/api/analyze")
async def analyze(file: UploadFile = File(...)):
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(
            status_code=400,
            detail="Please upload a JPG, PNG or WEBP image.",
        )

    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="The uploaded file is empty.")

    if len(raw) > 8 * 1024 * 1024:
        raise HTTPException(
            status_code=413,
            detail="Image is larger than 8 MB. Please choose a smaller photo.",
        )

    try:
        with Image.open(io.BytesIO(raw)) as uploaded_image:
            pil_image = uploaded_image.convert("RGB")

        if pil_image.width < 80 or pil_image.height < 80:
            raise HTTPException(
                status_code=400,
                detail="Please upload an image at least 80 x 80 pixels.",
            )

        image_bgr = cv2.cvtColor(
            np.array(pil_image),
            cv2.COLOR_RGB2BGR,
        )

    except UnidentifiedImageError:
        raise HTTPException(
            status_code=400,
            detail="The uploaded file could not be read as an image.",
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Image file could not be opened.")
        raise HTTPException(
            status_code=400,
            detail="Could not read this image. Please try another photo.",
        ) from exc

    try:
        pixels, method = extract_clothing_pixels(image_bgr)
        rgb, dominant_share = dominant_color(pixels)
    except Exception as exc:
        logger.exception("Clothing colour analysis failed.")
        raise HTTPException(
            status_code=422,
            detail=(
                "We couldn't estimate a main colour. Try a close-up photo "
                "with one garment and a plain background."
            ),
        ) from exc

    hex_value = "#{:02X}{:02X}{:02X}".format(*rgb.tolist())
    name, palette_hex, distance = nearest_palette(rgb.astype(np.float32))

    normalized_distance = min(1.0, distance / (3 * (255 ** 2)))
    score = 0.65 * dominant_share + 0.35 * (1.0 - normalized_distance)
    confidence = (
        "high" if score >= 0.72
        else "medium" if score >= 0.48
        else "low"
    )

    warning = (
        "Please confirm the detected shade. Photo lighting and background "
        "can affect the estimate."
    )
    if method == "central crop fallback":
        warning = (
            "Garment separation was uncertain, so the central photo area "
            "was sampled. Crop tightly around the clothing and try again."
        )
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
            detail=(
                "AI image generation is not configured. Add OPENAI_API_KEY "
                "to your Render environment variables."
            ),
        )

    # This default is a currently documented GPT Image model.
    # You can override it in Render with OPENAI_IMAGE_MODEL.
    image_model = os.getenv("OPENAI_IMAGE_MODEL", "gpt-image-2.5-flare")

    try:
        client = OpenAI(
            api_key=api_key,
            timeout=180.0,
            max_retries=1,
        )

        result = client.images.generate(
            model=image_model,
            prompt=make_prompt(request),
            size="1024x1536" if request.mode == "model" else "1024x1024",
            n=1,
            output_format="png",
        )

        if not result.data or not result.data[0].b64_json:
            raise RuntimeError("The image API returned no image data.")

        image_b64 = result.data[0].b64_json

        return {
            "image_data_url": "data:image/png;base64," + image_b64,
            "mode": request.mode,
            "shirt_color": request.shirt_color,
            "pant_color": request.pant_color,
        }

    except Exception as exc:
        # The detailed cause goes to Render Logs, not to the public browser.
        logger.exception("OpenAI image generation failed.")
        raise HTTPException(
            status_code=502,
            detail=(
                "AI image generation failed. Check the Render logs, API key, "
                "API account billing, and access to the configured image model."
            ),
        ) from exc