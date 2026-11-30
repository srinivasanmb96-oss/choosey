# choosey
A mobile-friendly men's fashion colour-matching website with:
- Welcome screen and guided flow
- Clothing photo upload
- Backend colour estimation using OpenCV (GrabCut + Lab k-means)
- User-selected skin-tone preference
- Manual colour correction and manual palette selection
- Shirt/pants matching suggestions for different occasions

## Project structure

```text
choseey-full-project/
├── index.html
├── styles.css
├── app.js
└── backend/
    ├── main.py
    └── requirements.txt
```

## Part A — Frontend on GitHub Pages

1. In your `choseey` GitHub repository, upload `index.html`, `styles.css`, and `app.js` to the repository root.
2. Commit the files to the `main` branch.
3. Keep GitHub Pages configured as `main` and `/(root)`.
4. The frontend will be available at `https://YOUR-GITHUB-USERNAME.github.io/choseey/`.

The frontend can show manual colour matching before the backend is connected.

## Part B — Backend (Python FastAPI)

GitHub Pages cannot run Python. Deploy the `backend` folder to a Python hosting provider that supports FastAPI.

Commands to run locally:

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload
```

API will run at `http://127.0.0.1:8000`. Test:
- `http://127.0.0.1:8000/health`
- `http://127.0.0.1:8000/docs`

When deploying, use the start command:

```bash
uvicorn main:app --host 0.0.0.0 --port $PORT
```

After deployment, copy the backend base URL and replace this line near the top of `app.js`:

```js
const API_BASE = "https://YOUR-BACKEND-URL";
```

Commit the updated `app.js` to GitHub Pages.

## Accuracy notes

Photo colour detection is inherently approximate. Lighting, shadows, camera processing, fabric sheen, prints and background can change the detected colour. The API tries GrabCut foreground segmentation and Lab-space clustering, but no generic method can guarantee perfect garment segmentation from every photo.

For better results:
- Photograph one garment at a time.
- Make the garment fill most of the frame.
- Use even daylight and a plain contrasting background.
- Avoid filters, flash, shadows and patterned backgrounds.
- Always let the user confirm/correct the detected shade manually.

The API reports a confidence label and warning rather than claiming certainty. The manual palette remains available at all times.

## Important production improvements

Before public launch:
- Restrict CORS in `backend/main.py` to your exact GitHub Pages origin.
- Add rate limiting and upload abuse protection.
- Add automated tests using a range of garment colours and backgrounds.
- Consider a dedicated garment segmentation model for stronger accuracy than GrabCut.
- Add privacy notice and delete uploaded images immediately after analysis (this implementation processes in memory and does not save uploads).