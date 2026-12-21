#!/usr/bin/env python3
"""
Sync photos from Google Photos to a local directory using the Google Photos Picker API.

Compatible with Google's post-March 31, 2025 Photos API changes (which removed
photoslibrary.readonly and photoslibrary.sharing scopes).

Improvements in this version:
  - Reuses a single HTTP/TLS session (avoids repeated SSL handshakes).
  - Retries transient SSL handshake timeouts and network errors with backoff.
  - Resumes cleanly by skipping files that already exist (unless --clear is passed).
  - Continues past individual failed items and prints a summary at the end.
  - Refreshes expired OAuth tokens automatically during long downloads.

Prerequisites:
    pip install google-auth-oauthlib requests

Usage:
    python3 scripts/sync_google_photos_picker.py
    python3 scripts/sync_google_photos_picker.py --clear
"""

import argparse
import sys
import time
from pathlib import Path
from typing import Dict, List

import requests
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

SCOPES = ["https://www.googleapis.com/auth/photospicker.mediaitems.readonly"]
PICKER_API_BASE = "https://photospicker.googleapis.com/v1"


def build_http_session() -> requests.Session:
    session = requests.Session()
    retry = Retry(
        total=4,
        connect=4,
        read=4,
        backoff_factor=1.5,
        status_forcelist=(429, 500, 502, 503, 504),
        allowed_methods=("GET", "POST", "DELETE"),
        raise_on_status=False,
    )
    adapter = HTTPAdapter(max_retries=retry, pool_connections=4, pool_maxsize=4)
    session.mount("https://", adapter)
    session.mount("http://", adapter)
    return session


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


def ensure_fresh_token(creds: Credentials, token_file: Path) -> None:
    if not creds.valid and creds.refresh_token:
        creds.refresh(Request())
        token_file.write_text(creds.to_json(), encoding="utf-8")


def auth_headers(creds: Credentials) -> Dict[str, str]:
    return {
        "Authorization": f"Bearer {creds.token}",
        "Content-Type": "application/json",
    }


def create_session(http: requests.Session, creds: Credentials) -> Dict:
    resp = http.post(f"{PICKER_API_BASE}/sessions", headers=auth_headers(creds), json={}, timeout=(20, 45))
    resp.raise_for_status()
    return resp.json()


def poll_session(
    http: requests.Session,
    creds: Credentials,
    token_file: Path,
    session_id: str,
    initial_poll_sec: int = 3,
    timeout_sec: int = 600,
) -> Dict:
    deadline = time.time() + timeout_sec
    poll_interval = initial_poll_sec

    while time.time() < deadline:
        ensure_fresh_token(creds, token_file)
        resp = http.get(
            f"{PICKER_API_BASE}/sessions/{session_id}",
            headers=auth_headers(creds),
            timeout=(20, 45),
        )
        resp.raise_for_status()
        data = resp.json()

        if data.get("mediaItemsSet"):
            return data

        polling_cfg = data.get("pollingConfig", {})
        if "pollInterval" in polling_cfg:
            raw = polling_cfg["pollInterval"].rstrip("s")
            try:
                poll_interval = max(2, int(float(raw)))
            except ValueError:
                pass

        time.sleep(poll_interval)

    raise TimeoutError("Timed out waiting for photo selection in Google Photos Picker.")


def list_media_items(http: requests.Session, creds: Credentials, token_file: Path, session_id: str) -> List[Dict]:
    items: List[Dict] = []
    page_token = None

    while True:
        ensure_fresh_token(creds, token_file)
        params = {"sessionId": session_id, "pageSize": 100}
        if page_token:
            params["pageToken"] = page_token

        resp = http.get(
            f"{PICKER_API_BASE}/mediaItems",
            headers=auth_headers(creds),
            params=params,
            timeout=(20, 45),
        )
        resp.raise_for_status()
        data = resp.json()
        items.extend(data.get("mediaItems", []))

        page_token = data.get("nextPageToken")
        if not page_token:
            break

    return items


def delete_session(http: requests.Session, creds: Credentials, session_id: str) -> None:
    try:
        http.delete(
            f"{PICKER_API_BASE}/sessions/{session_id}",
            headers=auth_headers(creds),
            timeout=(10, 20),
        )
    except requests.RequestException:
        pass


def download_with_retries(
    http: requests.Session,
    creds: Credentials,
    token_file: Path,
    download_url: str,
    dest: Path,
    attempts: int = 4,
) -> None:
    last_err = None
    for attempt in range(1, attempts + 1):
        try:
            ensure_fresh_token(creds, token_file)
            headers = {"Authorization": f"Bearer {creds.token}"}
            resp = http.get(download_url, headers=headers, timeout=(25, 90))
            resp.raise_for_status()
            dest.write_bytes(resp.content)
            return
        except (requests.exceptions.SSLError, requests.exceptions.Timeout, requests.exceptions.ConnectionError) as exc:
            last_err = exc
            wait_sec = min(15, 2 ** attempt)
            print(f"  Retry {attempt}/{attempts} after network/SSL error ({exc}). Waiting {wait_sec}s...")
            time.sleep(wait_sec)
        except requests.exceptions.HTTPError as exc:
            if exc.response is not None and exc.response.status_code in (429, 500, 502, 503, 504):
                last_err = exc
                wait_sec = min(15, 2 ** attempt)
                print(f"  Retry {attempt}/{attempts} after HTTP {exc.response.status_code}. Waiting {wait_sec}s...")
                time.sleep(wait_sec)
            else:
                raise
    raise last_err


def download_items(
    http: requests.Session,
    creds: Credentials,
    token_file: Path,
    items: List[Dict],
    output_dir: Path,
    max_width: int,
    max_height: int,
    clear_existing: bool,
) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    if clear_existing:
        for old in output_dir.iterdir():
            if old.is_file() and old.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp", ".gif"}:
                old.unlink()

    saved = 0
    skipped = 0
    failed = 0

    photo_items = [item for item in items if item.get("type") == "PHOTO"]
    total = len(photo_items)

    for idx, item in enumerate(photo_items, start=1):
        media_file = item.get("mediaFile", {})
        base_url = media_file.get("baseUrl")
        if not base_url:
            continue

        item_id = item.get("id", f"photo_{idx}")
        mime_type = media_file.get("mimeType", "image/jpeg")
        ext = ".png" if mime_type == "image/png" else ".webp" if mime_type == "image/webp" else ".jpg"
        dest = output_dir / f"{item_id}{ext}"

        if dest.exists() and dest.stat().st_size > 0 and not clear_existing:
            skipped += 1
            print(f"[{idx}/{total}] Skipped (already exists): {dest.name}")
            continue

        download_url = f"{base_url}=w{max_width}-h{max_height}"
        try:
            download_with_retries(http, creds, token_file, download_url, dest)
            saved += 1
            print(f"[{idx}/{total}] Downloaded: {dest.name}")
        except Exception as exc:
            failed += 1
            print(f"[{idx}/{total}] FAILED {dest.name}: {exc}")

    print(f"\nDone! Saved {saved}, skipped {skipped}, failed {failed} (total {total}) in {output_dir}")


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

    http = build_http_session()
    creds = get_credentials(args.credentials, args.token)
    session = create_session(http, creds)
    session_id = session["id"]
    picker_uri = session["pickerUri"]

    print("\nOpen this URL in your browser (or on your phone) and select your album/photos:")
    print(f"\n  {picker_uri}/autoclose\n")
    print("Waiting for selection...")

    try:
        poll_session(http, creds, args.token, session_id)
        items = list_media_items(http, creds, args.token, session_id)
        print(f"Found {len(items)} selected item(s). Downloading photos...")
        download_items(http, creds, args.token, items, args.output_dir, args.max_width, args.max_height, args.clear)
    finally:
        delete_session(http, creds, session_id)


if __name__ == "__main__":
    main()