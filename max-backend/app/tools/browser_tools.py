from __future__ import annotations

import asyncio
import html
import re
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import quote_plus, urlparse

import httpx
from bs4 import BeautifulSoup

from app.config import DOWNLOADS_OUT_DIR, SCREENSHOTS_DIR
from app.security.policy import emergency_stop


CHROME_CANDIDATES = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
]


def _find_browser_executable() -> Optional[str]:
    for cand in CHROME_CANDIDATES:
        if Path(cand).exists():
            return cand
    return None


def _ok(data: Any, summary: str, verification: str) -> Dict[str, Any]:
    return {
        "success": True,
        "data": data,
        "summary": summary,
        "verification": verification,
        "error": None,
        "recoverable": False,
    }


def _fail(error: str, recoverable: bool = False, data: Any = None) -> Dict[str, Any]:
    return {
        "success": False,
        "data": data,
        "summary": error,
        "verification": "Browser action did not succeed.",
        "error": error,
        "recoverable": recoverable,
    }


def _detect_captcha_or_gate(title: str, text: str) -> Optional[str]:
    blob = f"{title} {text[:3000]}".lower()
    markers = [
        ("recaptcha", "reCAPTCHA challenge detected"),
        ("hcaptcha", "hCaptcha challenge detected"),
        ("cf-turnstile", "Cloudflare Turnstile challenge detected"),
        ("verify you are human", "Anti-bot human verification gate detected"),
        ("checking your browser before accessing", "Anti-bot interstitial gate detected"),
        ("just a moment...", "Cloudflare challenge page detected"),
    ]
    for marker, msg in markers:
        if marker in blob:
            return msg
    return None


class BrowserSessionManager:
    """Manages an optional Playwright browser session with multi-tab support."""

    def __init__(self) -> None:
        self._pw = None
        self._browser = None
        self._context = None
        self._pages: Dict[str, Any] = {}
        self._active_tab_id: Optional[str] = None
        self._lock = asyncio.Lock()

    async def _ensure_started(self, headless: bool = True) -> None:
        from playwright.async_api import async_playwright

        if self._browser is not None and self._context is not None:
            return

        self._pw = await async_playwright().start()
        exe = _find_browser_executable()
        launch_kwargs: Dict[str, Any] = {"headless": headless}
        if exe:
            launch_kwargs["executable_path"] = exe

        self._browser = await self._pw.chromium.launch(**launch_kwargs)
        self._context = await self._browser.new_context(accept_downloads=True)
        page = await self._context.new_page()
        tab_id = "tab-1"
        self._pages[tab_id] = page
        self._active_tab_id = tab_id

    async def get_active_page(self, tab_id: Optional[str] = None):
        await self._ensure_started()
        tid = tab_id or self._active_tab_id
        if not tid or tid not in self._pages:
            if self._pages:
                tid = next(iter(self._pages.keys()))
                self._active_tab_id = tid
            else:
                page = await self._context.new_page()
                tid = f"tab-{len(self._pages) + 1}"
                self._pages[tid] = page
                self._active_tab_id = tid
        return tid, self._pages[tid]

    async def manage_tabs(self, action: str = "list", tab_id: Optional[str] = None, url: Optional[str] = None) -> Dict[str, Any]:
        async with self._lock:
            try:
                await self._ensure_started()
            except ImportError:
                return _fail("Playwright is not installed. Run `pip install playwright` to use multi-tab browser control.")
            except Exception as exc:
                return _fail(f"Failed to start Playwright browser: {exc}")

            act = (action or "list").lower()
            if act == "new":
                tid = f"tab-{len(self._pages) + 1}"
                page = await self._context.new_page()
                if url:
                    await page.goto(url, wait_until="domcontentloaded", timeout=20000)
                self._pages[tid] = page
                self._active_tab_id = tid
            elif act == "switch" and tab_id:
                if tab_id not in self._pages:
                    return _fail(f"Tab '{tab_id}' not found.")
                self._active_tab_id = tab_id
                await self._pages[tab_id].bring_to_front()
            elif act == "close":
                target_id = tab_id or self._active_tab_id
                if target_id and target_id in self._pages:
                    await self._pages[target_id].close()
                    del self._pages[target_id]
                    self._active_tab_id = next(iter(self._pages.keys()), None)

            tabs_info = []
            for tid, pg in self._pages.items():
                tabs_info.append({
                    "tab_id": tid,
                    "url": pg.url,
                    "title": await pg.title(),
                    "active": tid == self._active_tab_id,
                })
            return _ok(
                {"active_tab": self._active_tab_id, "tabs": tabs_info},
                f"Browser has {len(tabs_info)} open tab(s) (active={self._active_tab_id}).",
                "Verified Playwright tab states.",
            )

    async def close(self) -> None:
        async with self._lock:
            try:
                if self._context:
                    await self._context.close()
                if self._browser:
                    await self._browser.close()
                if self._pw:
                    await self._pw.stop()
            except Exception:
                pass
            finally:
                self._pages.clear()
                self._active_tab_id = None
                self._context = None
                self._browser = None
                self._pw = None


browser_manager = BrowserSessionManager()


async def web_search(query: str, max_results: int = 6) -> Dict[str, Any]:
    if emergency_stop.is_stopped:
        return _fail("Emergency stop is active.")
    q = (query or "").strip()
    if not q:
        return _fail("Search query is required.")

    search_url = f"https://html.duckduckgo.com/html/?q={quote_plus(q)}"
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"
    }

    try:
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            resp = await client.get(search_url, headers=headers)
            resp.raise_for_status()
            soup = BeautifulSoup(resp.text, "lxml")

        results: List[Dict[str, str]] = []
        for item in soup.select(".result"):
            title_el = item.select_one(".result__a")
            snippet_el = item.select_one(".result__snippet")
            if not title_el:
                continue
            href = title_el.get("href", "")
            title = title_el.get_text(" ", strip=True)
            snippet = snippet_el.get_text(" ", strip=True) if snippet_el else ""
            if title and href:
                results.append({
                    "title": html.unescape(title),
                    "url": href,
                    "snippet": html.unescape(snippet),
                })
            if len(results) >= max_results:
                break

        return _ok(
            {"query": q, "count": len(results), "results": results},
            f"Found {len(results)} search result(s) for '{q}'.",
            f"Verified HTTP 200 search response and parsed {len(results)} results.",
        )
    except Exception as exc:
        return _fail(f"Web search failed: {exc}", recoverable=True)


async def browser_open(url: str, tab_id: Optional[str] = None, take_screenshot: bool = True) -> Dict[str, Any]:
    if emergency_stop.is_stopped:
        return _fail("Emergency stop is active.")
    target = (url or "").strip()
    if not target:
        return _fail("URL is required.")
    if not target.startswith(("http://", "https://")):
        target = "https://" + target

    # Try Playwright first
    try:
        async with browser_manager._lock:
            tid, page = await browser_manager.get_active_page(tab_id)
            await page.goto(target, wait_until="domcontentloaded", timeout=25000)
            title = await page.title()
            final_url = page.url
            body_text = await page.evaluate("() => document.body ? document.body.innerText : ''")
            links = await page.evaluate(
                "() => Array.from(document.querySelectorAll('a[href]')).slice(0, 25).map(a => ({text: (a.innerText || '').trim(), href: a.href})).filter(l => l.text)"
            )

            gate = _detect_captcha_or_gate(title, body_text)
            if gate:
                return _fail(f"CAPTCHA_OR_AUTH_REQUIRED: {gate} on {final_url}. User interaction is required.", recoverable=False)

            shot_data = None
            if take_screenshot:
                fname = f"web_{uuid.uuid4().hex[:8]}.png"
                out_path = SCREENSHOTS_DIR / fname
                await page.screenshot(path=str(out_path))
                shot_data = {"filename": fname, "url": f"/api/files/screenshot/{fname}"}

            clean_text = re.sub(r"\n{3,}", "\n\n", body_text or "").strip()[:8000]
            return _ok(
                {
                    "engine": "playwright",
                    "tab_id": tid,
                    "url": final_url,
                    "title": title,
                    "text_excerpt": clean_text,
                    "links": links,
                    "screenshot": shot_data,
                    "untrusted_web_content": True,
                },
                f"Opened '{title}' ({final_url}) in tab {tid}.",
                f"Verified Playwright navigation to {final_url} (extracted {len(clean_text)} chars).",
            )
    except ImportError:
        pass
    except Exception as exc:
        # Fall back to HTTP fetch for read-only page extraction if browser launch failed
        fallback_err = str(exc)
        try:
            async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
                resp = await client.get(target, headers={"User-Agent": "Mozilla/5.0"})
                resp.raise_for_status()
                soup = BeautifulSoup(resp.text, "lxml")
                for tag in soup(["script", "style", "noscript"]):
                    tag.decompose()
                title = soup.title.get_text(strip=True) if soup.title else target
                text = re.sub(r"\s+", " ", soup.get_text(" ", strip=True))[:8000]
                gate = _detect_captcha_or_gate(title, text)
                if gate:
                    return _fail(f"CAPTCHA_OR_AUTH_REQUIRED: {gate} on {target}.", recoverable=False)
                return _ok(
                    {
                        "engine": "httpx_fallback",
                        "url": str(resp.url),
                        "title": title,
                        "text_excerpt": text,
                        "playwright_note": fallback_err,
                        "untrusted_web_content": True,
                    },
                    f"Fetched '{title}' ({resp.url}) via HTTP fallback.",
                    f"Verified HTTP {resp.status_code} response and extracted {len(text)} chars.",
                )
        except Exception as exc2:
            return _fail(f"Failed to open URL {target}: {exc2} (Playwright: {fallback_err})", recoverable=True)

    # Direct httpx fallback when Playwright is not installed
    try:
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            resp = await client.get(target, headers={"User-Agent": "Mozilla/5.0"})
            resp.raise_for_status()
            soup = BeautifulSoup(resp.text, "lxml")
            for tag in soup(["script", "style", "noscript"]):
                tag.decompose()
            title = soup.title.get_text(strip=True) if soup.title else target
            text = re.sub(r"\s+", " ", soup.get_text(" ", strip=True))[:8000]
            gate = _detect_captcha_or_gate(title, text)
            if gate:
                return _fail(f"CAPTCHA_OR_AUTH_REQUIRED: {gate} on {target}.", recoverable=False)
            return _ok(
                {
                    "engine": "httpx",
                    "url": str(resp.url),
                    "title": title,
                    "text_excerpt": text,
                    "untrusted_web_content": True,
                },
                f"Fetched '{title}' ({resp.url}).",
                f"Verified HTTP {resp.status_code} response and extracted {len(text)} chars.",
            )
    except Exception as exc:
        return _fail(f"Failed to fetch {target}: {exc}", recoverable=True)


async def browser_click(selector: Optional[str] = None, text: Optional[str] = None, tab_id: Optional[str] = None) -> Dict[str, Any]:
    if emergency_stop.is_stopped:
        return _fail("Emergency stop is active.")
    try:
        async with browser_manager._lock:
            tid, page = await browser_manager.get_active_page(tab_id)
            if selector:
                await page.click(selector, timeout=10000)
                target_desc = selector
            elif text:
                await page.get_by_text(text, exact=False).first.click(timeout=10000)
                target_desc = f"text='{text}'"
            else:
                return _fail("Provide either 'selector' or 'text' to click.")
            await page.wait_for_timeout(500)
            return _ok(
                {"tab_id": tid, "url": page.url, "title": await page.title(), "clicked": target_desc},
                f"Clicked {target_desc} on {page.url}.",
                f"Verified click action completed; current URL is {page.url}.",
            )
    except ImportError:
        return _fail("Playwright is not installed. Interactive clicking requires Playwright.")
    except Exception as exc:
        return _fail(f"Browser click failed: {exc}", recoverable=True)


async def browser_fill(selector: str, value: str, press_enter: bool = False, tab_id: Optional[str] = None) -> Dict[str, Any]:
    if emergency_stop.is_stopped:
        return _fail("Emergency stop is active.")
    try:
        async with browser_manager._lock:
            tid, page = await browser_manager.get_active_page(tab_id)
            await page.fill(selector, value, timeout=10000)
            if press_enter:
                await page.press(selector, "Enter")
                await page.wait_for_timeout(800)
            return _ok(
                {"tab_id": tid, "selector": selector, "url": page.url, "press_enter": press_enter},
                f"Filled '{selector}' on {page.url}.",
                "Verified form input filled via Playwright.",
            )
    except ImportError:
        return _fail("Playwright is not installed. Form filling requires Playwright.")
    except Exception as exc:
        return _fail(f"Browser fill failed: {exc}", recoverable=True)


async def browser_download(url: str, filename: Optional[str] = None) -> Dict[str, Any]:
    if emergency_stop.is_stopped:
        return _fail("Emergency stop is active.")
    target = (url or "").strip()
    if not target.startswith(("http://", "https://")):
        return _fail("Valid http/https URL is required for download.")
    try:
        parsed = urlparse(target)
        default_name = Path(parsed.path).name or f"download_{uuid.uuid4().hex[:8]}"
        out_path = DOWNLOADS_OUT_DIR / Path(filename or default_name).name
        async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
            resp = await client.get(target)
            resp.raise_for_status()
            out_path.write_bytes(resp.content)
        return _ok(
            {"path": str(out_path), "size_bytes": out_path.stat().st_size, "url": target},
            f"Downloaded {out_path.name} ({out_path.stat().st_size} bytes).",
            f"Verified downloaded file saved at {out_path}.",
        )
    except Exception as exc:
        return _fail(f"Download failed: {exc}", recoverable=True)


async def browser_upload(selector: str, file_path: str, tab_id: Optional[str] = None) -> Dict[str, Any]:
    if emergency_stop.is_stopped:
        return _fail("Emergency stop is active.")
    fpath = Path(file_path).expanduser().resolve()
    if not fpath.exists() or not fpath.is_file():
        return _fail(f"Upload file not found: {fpath}")
    try:
        async with browser_manager._lock:
            tid, page = await browser_manager.get_active_page(tab_id)
            await page.set_input_files(selector, str(fpath), timeout=10000)
            return _ok(
                {"tab_id": tid, "selector": selector, "file_path": str(fpath), "url": page.url},
                f"Uploaded {fpath.name} to '{selector}'.",
                "Verified file input assigned in Playwright.",
            )
    except ImportError:
        return _fail("Playwright is not installed. File upload automation requires Playwright.")
    except Exception as exc:
        return _fail(f"Browser upload failed: {exc}", recoverable=True)
