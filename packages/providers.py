"""Server-side image service adapters. One configured provider per request."""
from contextvars import ContextVar
import base64
import os
import re

import httpx
import openai
from PIL import Image

from .images import bounds, decode


on_dispatch = ContextVar("on_dispatch", default=None)
MODELS = {"openai": "gpt-image-2.5-flare", "gemini": "gemini-nano-banana-3"}


def image_provider():
    name = os.getenv("OMS_IMAGE_PROVIDER", "openai").strip().lower()
    variable = {"openai": "OPENAI_API_KEY", "gemini": "GEMINI_API_KEY"}.get(name)
    return name, os.getenv(variable, "").strip() if variable else ""


ASPECTS = {"1536x1024": "3:2", "1024x1536": "2:3", "1024x1024": "1:1"}


def gemini_edit(key, reference, mime, instructions, size, background="transparent"):
    payload = {
        "model": MODELS["gemini"],
        "input": [
            {"type": "image", "mime_type": mime, "data": base64.b64encode(reference).decode("ascii")},
            {"type": "text", "text": instructions},
        ],
        "response_format": {
            "type": "image", "background": background, "mime_type": "image/png",
            "aspect_ratio": ASPECTS[size],
        },
    }
    try:
        response = httpx.post(
            "https://generativelanguage.googleapis.com/v1beta/interactions",
            headers={"x-goog-api-key": key, "Api-Revision": "2026-05-20"},
            json=payload, timeout=300, follow_redirects=False,
        )
        response.raise_for_status()
        data = next(part["data"] for step in response.json()["steps"]
                    if step["type"] == "model_output" for part in step["content"]
                    if part["type"] == "image")
        png = base64.b64decode(data, validate=True)
        image = decode(png)
        if background == "transparent":
            bounds(image)
        return png
    except httpx.HTTPStatusError as exc:
        raise ValueError(f"Gemini HTTP {exc.response.status_code}: Image request rejected.") from None
    except httpx.TimeoutException:
        raise ValueError("Gemini timed out. Check usage before retrying.") from None
    except httpx.HTTPError:
        raise ValueError("Unable to connect to Gemini.") from None
    except (AttributeError, KeyError, StopIteration, TypeError, ValueError, OSError, Image.DecompressionBombError):
        kind = "transparent PNG" if background == "transparent" else "PNG"
        raise ValueError(f"Gemini did not return a valid {kind}.") from None


def edit(reference, instructions, size, background="transparent"):
    """One confirmed image request. Square sheets serve tilesets; opaque suits top-down tiles."""
    if size not in ASPECTS or background not in ("transparent", "opaque"):
        raise ValueError("Unsupported image layout")
    name, key = image_provider()
    if not key:
        raise ValueError("Check OMS_IMAGE_PROVIDER and the selected API key in .env, then restart.")
    mime = "image/png" if reference.startswith(b"\x89PNG") else "image/jpeg"
    if mime == "image/jpeg" and not reference.startswith(b"\xff\xd8"):
        raise ValueError("Expected a PNG or JPEG reference")
    record = on_dispatch.get()
    if record:
        record(name, MODELS[name])
    return ADAPTERS[name](key, reference, mime, instructions, size, background)


def openai_edit(key, reference, mime, instructions, size, background):
    try:
        with openai.OpenAI(api_key=key, base_url="https://api.openai.com/v1",
                           max_retries=0, timeout=300) as client:
            response = client.images.edit(
                image=("reference.png" if mime == "image/png" else "reference.jpg", reference, mime),
                model=MODELS["openai"], prompt=instructions, background=background,
                quality="low", output_format="png", size=size)
        return base64.b64decode(response.data[0].b64_json, validate=True)
    except openai.APIStatusError as exc:
        status = exc.status_code
        error = exc.body if isinstance(exc.body, dict) else {}
        code = error.get("code")
        # Provider responses may contain private input. Only show known diagnostics.
        reason = {
            "credit_balance_exhausted": "No API credits left. Check API billing.",
            "insufficient_quota": "API quota exhausted. Check project limits and billing.",
            "billing_hard_limit_reached": "API spending limit reached. Check billing limits.",
            "model_not_found": "Image model unavailable to this project.",
        }.get(code if isinstance(code, str) else None) or {
            400: "Image request rejected. Check image format and model settings.",
            401: "API key rejected. Check the key and restart Studio.",
            403: "Access denied. Check project permissions and model access.",
            429: "API request limited. Check rate limits and quota.",
        }.get(status, "Image provider request failed.")
        if status == 400:
            param = error.get("param")
            hints = [v for v in (code,param) if isinstance(v,str)
                     and re.fullmatch(r"[a-z_][a-z_0-9.]{0,60}",v)]
            if hints:
                reason += " (" + ", ".join(hints) + ")"
            message = str(error.get("message","")).lower()
            if "does not exist" in message and param == "model":
                reason = "Image model unavailable to this project."
            if "verif" in message and "organization" in message:
                reason = "Check organization verification for this model."
        raise ValueError(f"OpenAI HTTP {status}: {reason}") from None
    except openai.APITimeoutError:
        raise ValueError("OpenAI timed out. Check usage before retrying.") from None
    except openai.APIConnectionError:
        raise ValueError("Unable to connect to OpenAI. Check your connection.") from None
    except (openai.OpenAIError, AttributeError, KeyError, IndexError, TypeError, ValueError):
        raise ValueError("No usable image returned. Check usage before retrying.") from None


ADAPTERS = {"gemini": gemini_edit, "openai": openai_edit}
