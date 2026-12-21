#!/usr/bin/env python3
"""
Sync photos from Google Photos to a local directory using the Google Photos Picker API.

Compatible with Google's post-March 31, 2025 Photos API changes (which removed
photoslibrary.readonly and photoslibrary.sharing scopes).

Prerequisites:
    pip install google-auth-oauthlib requests

Setup:
    1. In Google Cloud Console, enable the "Google Photos Picker API".
    2. Create an OAuth 2.0 Client ID (Desktop app) and download credentials.json
       into this scripts/ directory (never commit credentials.json or token.json).
    3. Run: python3 scripts/sync_google_photos_picker.py
"""

import argparse
import json
import os
import sys
import time
from pathlib import Path
from typing import Dict, List

import requests
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow

SCOPES = ["https://www.googleapis.com/auth/photospicker.mediaitems.readonly"]
PICKER_API_BASE = "https://photospicker.googleapis.com/v1"


def get_credentials(credentials_file: Path, token_file: Path) -> Credentials:
    creds = None
    if token_file.exists():
        creds = Credentials.from_authorized_user_file(str(token_file), SCOPES)

    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        else:
            if not credentials_file.exists():
                print(
                    f"Missing {credentials_file}. Download your OAuth Desktop client JSON "
                    "from Google Cloud Console and place it there.",
                    file=sys.stderr,
                )
                sys.exit(1)
            flow = InstalledAppFlow.from_client_secrets_file(str(credentials_file), SCOPES)
            creds = flow.run_local_server(port=0)
        token_file.write_text(creds.to_json(), encoding="utf-8")

    return creds


def auth_headers(creds: Credentials) -> Dict[str, str]:
    return {
        "Authorization": f"Bearer {creds.token}",
        "Content-Type": "application/json",
    }


def create_session(creds: Credentials) -> Dict:
    resp = requests.post(f"{PICKER_API_BASE}/sessions", headers=auth_headers(creds), json={}, timeout=30)
    resp.raise_for_status()
    return resp.json()


def poll_session(creds: Credentials, session_id: str, initial_poll_sec: int = 3, timeout_sec: int = 600) -> Dict:
    deadline = time.time() + timeout_sec
    poll_interval = initial_poll_sec

    while time.time() < deadline:
        resp = requests.get(
            f"{PICKER_API_BASE}/sessions/{session_id}",
            headers=auth_headers(creds),
            timeout=30,
        )
        resp.raise_for_status()
        data = resp.json()

        if data.get("mediaItemsSet"):
            return data

        polling_cfg = data.get("pollingConfig", {})
        if "pollInterval" in polling_cfg:
            # Format is like "5s"
            raw = polling_cfg["pollInterval"].rstrip("s")
            try:
                poll_interval = max(2, int(float(raw)))
            except ValueError:
                pass

        time.sleep(poll_interval)

    raise TimeoutError("Timed out waiting for photo selection in Google Photos Picker.")


def list_media_items(creds: Credentials, session_id: str) -> List[Dict]:
    items: List[Dict] = []
    page_token = None

    while True:
        params = {"sessionId": session_id, "pageSize": 100}
        if page_token:
            params["pageToken"] = page_token

        resp = requests.get(
            f"{PICKER_API_BASE}/mediaItems",
            headers=auth_headers(creds),
            params=params,
            timeout=30,
        )
        resp.raise_for_status()
        data = resp.json()
        items.extend(data.get("mediaItems", []))

        page_token = data.get("nextPageToken")
        if not page_token:
            break

    return items


def delete_session(creds: Credentials, session_id: str) -> None:
    try:
        requests.delete(
            f"{PICKER_API_BASE}/sessions/{session_id}",
            headers=auth_headers(creds),
            timeout=15,
        )
    except requests.RequestException:
        pass


def download_items(creds: Credentials, items: List[Dict], output_dir: Path, max_width: int, max_height: int, clear_existing: bool) -> int:
    output_dir.mkdir(parents=True, exist_ok=True)
    if clear_existing:
        for old in output_dir.iterdir():
            if old.is_file() and old.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp", ".gif"}:
                old.unlink()

    saved = 0
    headers = {"Authorization": f"Bearer {creds.token}"}

    for item in items:
        media_type = item.get("type", "")
        if media_type != "PHOTO":
            continue

        media_file = item.get("mediaFile", {})
        base_url = media_file.get("baseUrl")
        if not base_url:
            continue

        item_id = item.get("id", f"photo_{saved}")
        mime_type = media_file.get("mimeType", "image/jpeg")
        ext = ".png" if mime_type == "image/png" else ".webp" if mime_type == "image/webp" else ".jpg"
        dest = output_dir / f"{item_id}{ext}"

        download_url = f"{base_url}=w{max_width}-h{max_height}"
        resp = requests.get(download_url, headers=headers, timeout=60)
        resp.raise_for_status()
        dest.write_bytes(resp.content)
        saved += 1
        print(f"Downloaded [{saved}]: {dest.name}")

    return saved


def main() -> None:
    repo_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description="Download selected Google Photos items via the Picker API.")
    parser.add_argument("--credentials", type=Path, default=repo_root / "scripts" / "credentials.json")
    parser.add_argument("--token", type=Path, default=repo_root / "scripts" / "token.json")
    parser.add_argument("--output-dir", type=Path, default=repo_root / "photos")
    parser.add_argument("--max-width", type=int, default=1920)
    parser.add_argument("--max-height", type=int, default=1080)
    parser.add_argument("--clear", action="store_true", help="Remove existing images before downloading")
    args = parser.parse_args()

    creds = get_credentials(args.credentials, args.token)
    session = create_session(creds)
    session_id = session["id"]
    picker_uri = session["pickerUri"]

    print("\nOpen this URL in your browser (or on your phone) and select your album/photos:")
    print(f"\n  {picker_uri}/autoclose\n")
    print("Waiting for selection...")

    try:
        poll_session(creds, session_id)
        items = list_media_items(creds, session_id)
        print(f"Found {len(items)} selected item(s). Downloading photos...")
        count = download_items(creds, items, args.output_dir, args.max_width, args.max_height, args.clear)
        print(f"\nDone! Saved {count} photo(s) to {args.output_dir}")
    finally:
        delete_session(creds, session_id)


if __name__ == "__main__":
    main()
