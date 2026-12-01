
import io
import logging
import os
import base64
import json
import urllib.request
import urllib.error
from typing import Literal

import cv2
import numpy as np
from PIL import Image, UnidentifiedImageError
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("choseey")

app = FastAPI(
    title="choseey Colour + AI Fashion API",
    version="5.0.0"
)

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


def hex_rgb(value):
    value = value.lstrip("#")
    return np.array(
        [int(value[i:i + 2], 16) for i in (0, 2, 4)],
        dtype=np.float32
    )


def nearest_palette(rgb):
    distances = [
        (float(np.sum((rgb - hex_rgb(h)) ** 2)), n, h)
        for n, h in PALETTE
    ]
    distances.sort(key=lambda x: x[0])
    return distances[0][1], distances[0][2], distances[0][0]


def extract_clothing_pixels(image_bgr):
    height, width = image_bgr.shape[:2]

    scale = min(1.0, 700 / max(height, width))

    if scale < 1:
        image_bgr = cv2.resize(
            image_bgr,
            (
                max(1, int(width * scale)),
                max(1, int(height * scale))
            ),
            interpolation=cv2.INTER_AREA
        )

    height, width = image_bgr.shape[:2]

    margin_x = max(2, int(width * 0.07))
    margin_y = max(2, int(height * 0.07))

    rect = (
        margin_x,
        margin_y,
        max(1, width - 2 * margin_x),
        max(1, height - 2 * margin_y)
    )

    mask = np.zeros((height, width), np.uint8)
    bg = np.zeros((1, 65), np.float64)
    fg = np.zeros((1, 65), np.float64)

    try:
        cv2.grabCut(
            image_bgr,
            mask,
            rect,
            bg,
            fg,
            4,
            cv2.GC_INIT_WITH_RECT
        )

        foreground = np.where(
            (mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD),
            255,
            0
        ).astype(np.uint8)

        ratio = (
            float(np.count_nonzero(foreground))
            / foreground.size
        )

        if 0.12 <= ratio <= 0.92:
            return (
                image_bgr[foreground > 0],
                "foreground segmentation"
            )

    except cv2.error:
        logger.warning("GrabCut failed; using central crop.")

    y1, y2 = int(height * 0.15), int(height * 0.85)
    x1, x2 = int(width * 0.15), int(width * 0.85)

    crop = image_bgr[y1:y2, x1:x2]

    return crop.reshape(-1, 3), "central crop fallback"


def dominant_color(pixels):
    if pixels is None or len(pixels) == 0:
        raise ValueError("No usable pixels.")

    sample = pixels.astype(np.uint8)

    if len(sample) > 12000:
        indices = np.linspace(
            0,
            len(sample) - 1,
            12000
        ).astype(int)

        sample = sample[indices]

    lab = cv2.cvtColor(
        sample.reshape(-1, 1, 3),
        cv2.COLOR_BGR2LAB
    ).reshape(-1, 3).astype(np.float32)

    cluster_count = 3 if len(lab) >= 100 else 1

    criteria = (
        cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER,
        35,
        0.5
    )

    _, labels, centers = cv2.kmeans(
        lab,
        cluster_count,
        None,
        criteria,
        3,
        cv2.KMEANS_PP_CENTERS
    )

    counts = np.bincount(
        labels.flatten(),
        minlength=cluster_count
    )

    dominant_index = int(np.argmax(counts))

    share = (
        float(counts[dominant_index])
        / float(len(labels))
    )

    dominant_lab = centers[dominant_index].astype(
        np.uint8
    ).reshape(1, 1, 3)

    dominant_bgr = cv2.cvtColor(
        dominant_lab,
        cv2.COLOR_LAB2BGR
    )[0, 0]

    rgb = dominant_bgr[::-1].astype(int)

    return rgb, share


class OutfitRequest(BaseModel):
    shirt_color: str = Field(min_length=1, max_length=40)
    pant_color: str = Field(min_length=1, max_length=40)

    topwear_type: Literal[
        "Shirt",
        "T-Shirt",
        "Polo T-Shirt",
        "Oversized T-Shirt"
    ] = "Shirt"

    occasion: str = Field(default="Casual", max_length=60)
    style: str = Field(default="Balanced", max_length=40)

    mode: Literal["model", "outfit"] = "model"


def make_prompt(data):
    shirt = data.shirt_color.strip()
    pants = data.pant_color.strip()
    occasion = data.occasion.strip()
    style = data.style.strip()
    topwear = data.topwear_type

    if data.mode == "model":
        return (
            "Create a polished, photorealistic men's fashion "
            "catalogue image. Show one adult male fashion model, "
            "full body, standing naturally, wearing a "
            f"{shirt} coloured men's {topwear} "
            f"and {pants} coloured trousers. "
            f"The styling is {style} and suitable for {occasion}. "
            "Make both garment colours clearly visible and accurate. "
            "Use an elegant studio background, soft lighting, "
            "realistic fabric texture and natural body proportions. "
            "No text, logos, watermark, collage or extra people."
        )

    return (
        "Create a premium photorealistic men's fashion flat-lay. "
        f"Show one {shirt} coloured men's {topwear} "
        f"beside one pair of {pants} coloured men's trousers, "
        "with simple neutral shoes and minimal accessories. "
        f"The style is {style}, suitable for {occasion}. "
        "Keep the colours accurate and distinct. "
        "Use a clean, warm neutral studio surface, soft lighting "
        "and realistic fabric texture. "
        "No person, text, logos, watermark or collage."
    )


def ai_is_enabled():
    return bool(
        os.getenv("CLOUDFLARE_API_TOKEN")
        and os.getenv("CLOUDFLARE_ACCOUNT_ID")
    )


@app.get("/")
def root():
    return {
        "service": "choseey Colour + AI Fashion API",
        "status": "ok",
        "docs": "/docs",
        "ai_enabled": ai_is_enabled()
    }


@app.get("/health")
def health():
    return {
        "status": "healthy",
        "ai_enabled": ai_is_enabled()
    }


@app.post("/api/analyze")
async def analyze(file: UploadFile = File(...)):

    if (
        not file.content_type
        or not file.content_type.startswith("image/")
    ):
        raise HTTPException(
            status_code=400,
            detail="Please upload a JPG, PNG or WEBP image."
        )

    raw = await file.read()

    if not raw:
        raise HTTPException(
            status_code=400,
            detail="The uploaded file is empty."
        )

    if len(raw) > 8 * 1024 * 1024:
        raise HTTPException(
            status_code=413,
            detail="Image is larger than 8 MB."
        )

    try:
        with Image.open(io.BytesIO(raw)) as uploaded:
            pil_image = uploaded.convert("RGB")

        if pil_image.width < 80 or pil_image.height < 80:
            raise HTTPException(
                status_code=400,
                detail="Image must be at least 80 x 80 pixels."
            )

        image_bgr = cv2.cvtColor(
            np.array(pil_image),
            cv2.COLOR_RGB2BGR
        )

    except UnidentifiedImageError:
        raise HTTPException(
            status_code=400,
            detail="The uploaded image could not be read."
        )

    except HTTPException:
        raise

    except Exception as exc:
        logger.exception("Image opening failed.")

        raise HTTPException(
            status_code=400,
            detail="Could not read this image."
        ) from exc

    try:
        pixels, method = extract_clothing_pixels(image_bgr)
        rgb, share = dominant_color(pixels)

    except Exception as exc:
        logger.exception("Colour analysis failed.")

        raise HTTPException(
            status_code=422,
            detail=(
                "Could not estimate colour. "
                "Try a clearer photo."
            )
        ) from exc

    hex_value = "#{:02X}{:02X}{:02X}".format(
        *rgb.tolist()
    )

    name, palette_hex, distance = nearest_palette(
        rgb.astype(np.float32)
    )

    normalized_distance = min(
        1.0,
        distance / (3 * 255**2)
    )

    score = (
        0.65 * share
        + 0.35 * (1.0 - normalized_distance)
    )

    confidence = (
        "high" if score >= 0.72
        else "medium" if score >= 0.48
        else "low"
    )

    warning = (
        "Please confirm the detected shade. "
        "Photo lighting can affect the estimate."
    )

    if method == "central crop fallback":
        warning = (
            "Garment separation was uncertain. "
            "Crop tightly around clothing and try again."
        )

        confidence = "low"

    return {
        "hex": hex_value,
        "color_name": name,
        "nearest_palette_name": name,
        "nearest_palette_hex": palette_hex,
        "confidence_label": confidence,
        "dominant_region_share": round(share, 3),
        "method": method,
        "warning": warning
    }


@app.post("/api/generate-image")
async def generate_image(request: OutfitRequest):

    account_id = os.getenv("CLOUDFLARE_ACCOUNT_ID")
    api_token = os.getenv("CLOUDFLARE_API_TOKEN")

    if not account_id or not api_token:
        raise HTTPException(
            status_code=503,
            detail=(
                "Cloudflare Account ID or API Token is missing."
            )
        )

    image_model = os.getenv(
        "CLOUDFLARE_IMAGE_MODEL",
        "@cf/black-forest-labs/flux-1-schnell"
    )

    url = (
        "https://api.cloudflare.com/client/v4/accounts/"
        f"{account_id}/ai/run/{image_model}"
    )

    payload = {
        "prompt": make_prompt(request),
        "steps": 4
    }

    headers = {
        "Authorization": f"Bearer {api_token}",
        "Content-Type": "application/json"
    }

    try:
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers=headers,
            method="POST"
        )

        with urllib.request.urlopen(
            req,
            timeout=180
        ) as response:

            response_bytes = response.read()
            content_type = response.headers.get(
                "Content-Type",
                ""
            )

        if "application/json" in content_type:
            result = json.loads(
                response_bytes.decode("utf-8")
            )

            if result.get("success") is False:
                raise RuntimeError(
                    str(
                        result.get(
                            "errors",
                            "Cloudflare API error"
                        )
                    )
                )

            image_data = result.get(
                "result", {}
            ).get("image")

            if not image_data:
                raise RuntimeError(
                    "Cloudflare returned no image data."
                )

            if isinstance(image_data, str):
                image_b64 = image_data
            else:
                image_b64 = base64.b64encode(
                    image_data
                ).decode("utf-8")

        else:
            image_b64 = base64.b64encode(
                response_bytes
            ).decode("utf-8")

        return {
            "image_data_url": (
                "data:image/png;base64," + image_b64
            ),
            "mode": request.mode,
            "shirt_color": request.shirt_color,
            "pant_color": request.pant_color,
            "topwear_type": request.topwear_type
        }

    except urllib.error.HTTPError as exc:
        error_body = exc.read().decode(
            "utf-8",
            errors="replace"
        )

        logger.error(
            "Cloudflare HTTP error %s: %s",
            exc.code,
            error_body
        )

        raise HTTPException(
            status_code=502,
            detail=(
                "Cloudflare rejected the request. "
                "Check API token permissions, account ID "
                "and AI quota."
            )
        ) from exc

    except Exception as exc:
        logger.exception(
            "Cloudflare image generation failed."
        )

        raise HTTPException(
            status_code=502,
            detail=(
                "Cloudflare image generation failed. "
                "Check your Render logs and Cloudflare quota."
            )
        ) from exc
