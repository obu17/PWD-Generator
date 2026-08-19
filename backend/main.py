from pathlib import Path
from uuid import uuid4
import json
import os
import shutil

from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from google import genai


# =========================================================
# CONFIGURATION
# =========================================================

BASE_DIR = Path(__file__).resolve().parent
UPLOAD_DIR = BASE_DIR / "uploads"

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

load_dotenv(BASE_DIR / ".env")

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")

if not GEMINI_API_KEY:
    raise RuntimeError(
        "GEMINI_API_KEY was not found. "
        "Make sure your backend .env file contains GEMINI_API_KEY."
    )

gemini_client = genai.Client(api_key=GEMINI_API_KEY)

ALLOWED_TYPES = {
    "image/jpeg",
    "image/png",
    "image/webp",
}

MAX_IMAGES = 7


# =========================================================
# FASTAPI APPLICATION
# =========================================================

app = FastAPI(
    title="Product PDF Generator API",
    version="0.3.0",
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =========================================================
# HELPER FUNCTIONS
# =========================================================

def get_job_directory(job_id: str) -> Path:
    """
    Return the directory belonging to one upload job.
    """
    return UPLOAD_DIR / job_id


def get_image_files(job_directory: Path) -> list[Path]:
    """
    Return supported image files from a job directory.
    """
    return sorted(
        [
            file
            for file in job_directory.iterdir()
            if file.is_file()
            and file.suffix.lower()
            in {".jpg", ".jpeg", ".png", ".webp"}
        ],
        key=lambda file: file.name,
    )


# =========================================================
# BASIC ENDPOINTS
# =========================================================

@app.get("/")
def root():
    return {
        "status": "ok",
        "message": "Product PDF Generator API is running",
    }


@app.get("/health")
def health():
    return {
        "status": "healthy",
        "gemini_configured": bool(GEMINI_API_KEY),
    }


# =========================================================
# UPLOAD IMAGES
# =========================================================

@app.post("/api/upload")
async def upload_images(files: list[UploadFile] = File(...)):

    # -----------------------------------------------------
    # Validate image count
    # -----------------------------------------------------

    if len(files) != MAX_IMAGES:
        raise HTTPException(
            status_code=400,
            detail=f"Exactly {MAX_IMAGES} images are required.",
        )

    # -----------------------------------------------------
    # Create a unique job ID
    # -----------------------------------------------------

    job_id = uuid4().hex

    job_directory = get_job_directory(job_id)

    job_directory.mkdir(
        parents=True,
        exist_ok=False,
    )

    uploaded_files = []

    try:

        # -------------------------------------------------
        # Save each image
        # -------------------------------------------------

        for file in files:

            if file.content_type not in ALLOWED_TYPES:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Unsupported file type for "
                        f"'{file.filename}'. "
                        "Use JPG, PNG, or WEBP."
                    ),
                )

            extension = Path(
                file.filename or ""
            ).suffix.lower()

            if extension not in {
                ".jpg",
                ".jpeg",
                ".png",
                ".webp",
            }:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Invalid file extension for "
                        f"'{file.filename}'."
                    ),
                )

            stored_filename = (
                f"{uuid4().hex}{extension}"
            )

            destination = (
                job_directory / stored_filename
            )

            contents = await file.read()

            destination.write_bytes(contents)

            uploaded_files.append(
                {
                    "original_name": file.filename,
                    "stored_name": stored_filename,
                    "content_type": file.content_type,
                    "size_bytes": len(contents),
                }
            )

        # -------------------------------------------------
        # Return the job ID
        # -------------------------------------------------

        return {
            "status": "success",
            "message": "7 images uploaded successfully.",
            "job_id": job_id,
            "files": uploaded_files,
        }

    except Exception:
        # If something fails during upload, remove the
        # incomplete job so we don't leave broken data.
        if job_directory.exists():
            shutil.rmtree(job_directory)

        raise


# =========================================================
# GEMINI IMAGE CLASSIFICATION
# =========================================================

@app.post("/api/classify/{job_id}")
async def classify_images(job_id: str):

    job_directory = get_job_directory(job_id)

    # -----------------------------------------------------
    # Check that the job exists
    # -----------------------------------------------------

    if not job_directory.exists():
        raise HTTPException(
            status_code=404,
            detail="Upload job not found.",
        )

    # -----------------------------------------------------
    # Get images belonging ONLY to this job
    # -----------------------------------------------------

    image_files = get_image_files(job_directory)

    if len(image_files) != MAX_IMAGES:
        raise HTTPException(
            status_code=400,
            detail=(
                f"This job must contain exactly "
                f"{MAX_IMAGES} images, but found "
                f"{len(image_files)}."
            ),
        )

    # -----------------------------------------------------
    # Gemini instruction
    # -----------------------------------------------------

    prompt = """
You are analyzing seven images from a jewelry product
documentation workflow.

The seven images should belong to these categories:

1. PRODUCT

A rendered product image or product view showing the
actual jewelry design.

2. REFERENCE

A colored CAD/design/reference image showing the intended
jewelry design.

3. INFORMATION

A screenshot, table, report, or technical image containing
useful product information.

Information may include:

- Gold weights
- Gemstone counts
- Gemstone shapes
- Gemstone sizes
- Gemstone weights
- Dimensions
- Measurements
- Technical specifications
- Other readable product information

Normally there should be:

- exactly 4 PRODUCT images
- exactly 1 REFERENCE image
- exactly 2 INFORMATION images

Analyze every supplied image carefully.

For every image:

- determine its category
- provide a confidence score between 0 and 1
- briefly explain the classification
- transcribe useful visible text
- identify useful product information
- do not invent information
- if something cannot be read clearly, say so

Return ONLY valid JSON.

Use exactly this structure:

{
  "images": [
    {
      "image_number": 1,
      "category": "PRODUCT",
      "confidence": 0.95,
      "reason": "Brief explanation",
      "visible_text": [],
      "useful_information": []
    }
  ],
  "summary": {
    "product_images": [],
    "reference_image": null,
    "information_images": []
  }
}
"""

    parts = [prompt]

    # -----------------------------------------------------
    # Upload the job's seven images to Gemini
    # -----------------------------------------------------

    try:

        for image_path in image_files:

            uploaded_file = gemini_client.files.upload(
                file=str(image_path)
            )

            parts.append(uploaded_file)

        # -------------------------------------------------
        # Ask Gemini to analyze the images
        # -------------------------------------------------

        response = gemini_client.models.generate_content(
            model="gemini-2.5-flash",
            contents=parts,
        )

        response_text = response.text.strip()

        # -------------------------------------------------
        # Remove markdown fences if Gemini adds them
        # -------------------------------------------------

        if response_text.startswith("```"):

            lines = response_text.splitlines()

            if lines and lines[0].startswith("```"):
                lines = lines[1:]

            if lines and lines[-1].strip() == "```":
                lines = lines[:-1]

            response_text = "\n".join(lines).strip()

        # -------------------------------------------------
        # Parse JSON
        # -------------------------------------------------

        result = json.loads(response_text)

        return {
            "status": "success",
            "job_id": job_id,
            "classification": result,
        }

    except json.JSONDecodeError as error:

        raise HTTPException(
            status_code=500,
            detail=(
                "Gemini returned a response that was not "
                f"valid JSON: {error}"
            ),
        )

    except Exception as error:

        raise HTTPException(
            status_code=500,
            detail=(
                "Gemini classification failed: "
                f"{error}"
            ),
        )