from __future__ import annotations

import csv
import hashlib
import json
import os
import shutil
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, List, Optional


CATEGORY_EXTENSIONS: Dict[str, set[str]] = {
    "Images": {".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".svg", ".ico", ".heic"},
    "Documents": {".pdf", ".doc", ".docx", ".txt", ".md", ".rtf", ".odt", ".xls", ".xlsx", ".csv", ".ppt", ".pptx"},
    "Videos": {".mp4", ".mkv", ".avi", ".mov", ".wmv", ".webm"},
    "Audio": {".mp3", ".wav", ".flac", ".aac", ".ogg", ".m4a"},
    "Archives": {".zip", ".rar", ".7z", ".tar", ".gz", ".bz2"},
    "Code": {".py", ".js", ".ts", ".jsx", ".tsx", ".html", ".css", ".json", ".yaml", ".yml", ".sql", ".sh", ".ps1"},
    "Installers": {".exe", ".msi", ".msix", ".apk"},
}


def _resolve_user_path(raw: str) -> Path:
    text = (raw or "").strip()
    lower = text.lower()
    home = Path.home()
    shortcuts = {
        "downloads": home / "Downloads",
        "documents": home / "Documents",
        "desktop": home / "Desktop",
        "pictures": home / "Pictures",
        "music": home / "Music",
        "videos": home / "Videos",
        "home": home,
        "~": home,
    }
    if lower in shortcuts:
        return shortcuts[lower]
    for key, base in shortcuts.items():
        if lower.startswith(key + "/") or lower.startswith(key + "\\"):
            rel = text[len(key) + 1 :]
            return (base / rel).resolve()
    return Path(text).expanduser().resolve()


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
        "verification": "Operation did not succeed.",
        "error": error,
        "recoverable": recoverable,
    }


def list_directory(path: str = "downloads", limit: int = 100) -> Dict[str, Any]:
    try:
        target = _resolve_user_path(path)
        if not target.exists():
            return _fail(f"Directory does not exist: {target}")
        if not target.is_dir():
            return _fail(f"Path is not a directory: {target}")

        items = []
        for entry in sorted(target.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower()))[:limit]:
            try:
                stat = entry.stat()
                items.append({
                    "name": entry.name,
                    "path": str(entry),
                    "is_dir": entry.is_dir(),
                    "size_bytes": 0 if entry.is_dir() else stat.st_size,
                    "extension": entry.suffix.lower() if entry.is_file() else "",
                    "modified": stat.st_mtime,
                })
            except OSError:
                continue

        return _ok(
            {"path": str(target), "count": len(items), "items": items},
            f"Listed {len(items)} items in {target}.",
            f"Verified directory {target} exists and read {len(items)} entries.",
        )
    except Exception as exc:
        return _fail(f"Failed to list directory: {exc}", recoverable=True)


def search_files(
    query: str = "",
    directory: str = "~",
    extension: Optional[str] = None,
    max_results: int = 40,
) -> Dict[str, Any]:
    try:
        root = _resolve_user_path(directory)
        if not root.exists():
            return _fail(f"Search root does not exist: {root}")

        q = (query or "").strip().lower()
        ext = (extension or "").strip().lower()
        if ext and not ext.startswith("."):
            ext = "." + ext

        matches: List[Dict[str, Any]] = []
        skip_dirs = {"node_modules", ".git", ".next", "__pycache__", ".venv", "venv", "$Recycle.Bin", "AppData"}

        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [d for d in dirnames if d not in skip_dirs and not d.startswith(".")]
            for name in filenames:
                name_l = name.lower()
                if ext and not name_l.endswith(ext):
                    continue
                if q and q not in name_l:
                    continue
                full = Path(dirpath) / name
                try:
                    st = full.stat()
                    matches.append({
                        "name": name,
                        "path": str(full),
                        "size_bytes": st.st_size,
                        "extension": full.suffix.lower(),
                        "modified": st.st_mtime,
                    })
                except OSError:
                    continue
                if len(matches) >= max_results:
                    break
            if len(matches) >= max_results:
                break

        return _ok(
            {"root": str(root), "query": query, "extension": ext, "count": len(matches), "matches": matches},
            f"Found {len(matches)} matching file(s) in {root}.",
            f"Verified search across {root} returned {len(matches)} readable files.",
        )
    except Exception as exc:
        return _fail(f"File search failed: {exc}", recoverable=True)


def read_document(path: str, max_chars: int = 12000) -> Dict[str, Any]:
    try:
        target = _resolve_user_path(path)
        if not target.exists() or not target.is_file():
            return _fail(f"File not found: {target}")

        ext = target.suffix.lower()
        content = ""

        if ext == ".docx":
            try:
                import docx  # python-docx
                doc = docx.Document(str(target))
                content = "\n".join(p.text for p in doc.paragraphs if p.text.strip())
            except ImportError:
                return _fail("python-docx is not installed to read .docx files.")
        elif ext == ".pdf":
            try:
                import pypdf
                reader = pypdf.PdfReader(str(target))
                pages = [page.extract_text() or "" for page in reader.pages[:30]]
                content = "\n\n".join(pages)
            except ImportError:
                return _fail("pypdf is not installed. Install pypdf to extract text from PDF documents.")
        elif ext == ".csv":
            with target.open("r", encoding="utf-8", errors="replace", newline="") as f:
                rows = list(csv.reader(f))[:200]
                content = "\n".join(", ".join(r) for r in rows)
        elif ext == ".json":
            raw = target.read_text(encoding="utf-8", errors="replace")
            try:
                parsed = json.loads(raw)
                content = json.dumps(parsed, indent=2)
            except Exception:
                content = raw
        else:
            content = target.read_text(encoding="utf-8", errors="replace")

        truncated = len(content) > max_chars
        excerpt = content[:max_chars]
        return _ok(
            {
                "path": str(target),
                "size_bytes": target.stat().st_size,
                "char_count": len(content),
                "truncated": truncated,
                "content": excerpt,
            },
            f"Read {len(excerpt)} characters from {target.name}.",
            f"Verified file {target} exists and extracted {len(excerpt)} chars.",
        )
    except Exception as exc:
        return _fail(f"Failed to read document {path}: {exc}", recoverable=True)


def create_file(path: str, content: str = "", overwrite: bool = False) -> Dict[str, Any]:
    try:
        target = _resolve_user_path(path)
        if target.exists() and not overwrite:
            return _fail(f"File already exists and overwrite=False: {target}")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        if not target.exists():
            return _fail(f"Verification failed: {target} was not created.")
        return _ok(
            {"path": str(target), "size_bytes": target.stat().st_size},
            f"Created file {target}.",
            f"Verified {target} exists on disk ({target.stat().st_size} bytes).",
        )
    except Exception as exc:
        return _fail(f"Failed to create file: {exc}", recoverable=True)


def create_folder(path: str) -> Dict[str, Any]:
    try:
        target = _resolve_user_path(path)
        target.mkdir(parents=True, exist_ok=True)
        if not target.is_dir():
            return _fail(f"Verification failed: {target} is not a directory.")
        return _ok(
            {"path": str(target)},
            f"Created folder {target}.",
            f"Verified directory {target} exists.",
        )
    except Exception as exc:
        return _fail(f"Failed to create folder: {exc}", recoverable=True)


def rename_file(source: str, new_name: str) -> Dict[str, Any]:
    try:
        src = _resolve_user_path(source)
        if not src.exists():
            return _fail(f"Source does not exist: {src}")
        dst = src.parent / Path(new_name).name
        if dst.exists():
            return _fail(f"Target name already exists: {dst}")
        src.rename(dst)
        if not dst.exists() or src.exists():
            return _fail("Verification failed after rename.")
        return _ok(
            {"old_path": str(src), "new_path": str(dst)},
            f"Renamed {src.name} to {dst.name}.",
            f"Verified {dst} exists and {src} no longer exists.",
        )
    except Exception as exc:
        return _fail(f"Rename failed: {exc}", recoverable=True)


def move_file(source: str, destination: str) -> Dict[str, Any]:
    try:
        src = _resolve_user_path(source)
        dst_raw = _resolve_user_path(destination)
        if not src.exists():
            return _fail(f"Source does not exist: {src}")
        dst = (dst_raw / src.name) if dst_raw.is_dir() else dst_raw
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(src), str(dst))
        if not dst.exists():
            return _fail(f"Verification failed: destination {dst} not found after move.")
        return _ok(
            {"source": str(src), "destination": str(dst)},
            f"Moved {src.name} to {dst}.",
            f"Verified {dst} exists at destination.",
        )
    except Exception as exc:
        return _fail(f"Move failed: {exc}", recoverable=True)


def copy_file(source: str, destination: str) -> Dict[str, Any]:
    try:
        src = _resolve_user_path(source)
        dst_raw = _resolve_user_path(destination)
        if not src.exists():
            return _fail(f"Source does not exist: {src}")
        dst = (dst_raw / src.name) if dst_raw.is_dir() else dst_raw
        dst.parent.mkdir(parents=True, exist_ok=True)
        if src.is_dir():
            shutil.copytree(str(src), str(dst), dirs_exist_ok=True)
        else:
            shutil.copy2(str(src), str(dst))
        if not dst.exists():
            return _fail(f"Verification failed: copy {dst} not found.")
        return _ok(
            {"source": str(src), "destination": str(dst)},
            f"Copied {src.name} to {dst}.",
            f"Verified {dst} exists on disk.",
        )
    except Exception as exc:
        return _fail(f"Copy failed: {exc}", recoverable=True)


def delete_file(path: str, permanent: bool = False) -> Dict[str, Any]:
    try:
        target = _resolve_user_path(path)
        if not target.exists():
            return _fail(f"Target does not exist: {target}")
        if permanent:
            if target.is_dir():
                shutil.rmtree(target)
            else:
                target.unlink()
            method = "permanently deleted"
        else:
            from send2trash import send2trash
            send2trash(str(target))
            method = "moved to Recycle Bin"

        if target.exists():
            return _fail(f"Verification failed: {target} still exists after deletion.")
        return _ok(
            {"path": str(target), "permanent": permanent},
            f"Successfully {method} {target.name}.",
            f"Verified {target} is no longer at its original path.",
        )
    except Exception as exc:
        return _fail(f"Delete failed: {exc}", recoverable=False)


def _categorize_extension(ext: str) -> str:
    ext_l = ext.lower()
    for category, exts in CATEGORY_EXTENSIONS.items():
        if ext_l in exts:
            return category
    return "Other"


def organize_folder(folder: str = "downloads", dry_run: bool = False) -> Dict[str, Any]:
    try:
        target = _resolve_user_path(folder)
        if not target.exists() or not target.is_dir():
            return _fail(f"Folder does not exist: {target}")

        plan: List[Dict[str, str]] = []
        moved: List[Dict[str, str]] = []
        skipped: List[str] = []

        for entry in target.iterdir():
            if not entry.is_file() or entry.name.startswith("."):
                continue
            category = _categorize_extension(entry.suffix)
            dest_dir = target / category
            dest_path = dest_dir / entry.name
            if dest_path.exists():
                stem = entry.stem
                suffix = entry.suffix
                counter = 1
                while (dest_dir / f"{stem}_{counter}{suffix}").exists():
                    counter += 1
                dest_path = dest_dir / f"{stem}_{counter}{suffix}"

            plan.append({"file": entry.name, "category": category, "destination": str(dest_path)})
            if not dry_run:
                dest_dir.mkdir(parents=True, exist_ok=True)
                shutil.move(str(entry), str(dest_path))
                if dest_path.exists():
                    moved.append({"file": entry.name, "category": category, "destination": str(dest_path)})
                else:
                    skipped.append(entry.name)

        if dry_run:
            return _ok(
                {"folder": str(target), "dry_run": True, "planned_count": len(plan), "plan": plan[:100]},
                f"Dry-run complete: {len(plan)} files in {target} would be organized into category folders.",
                f"Verified {target} scanned safely without modifying any files.",
            )

        return _ok(
            {
                "folder": str(target),
                "dry_run": False,
                "moved_count": len(moved),
                "skipped_count": len(skipped),
                "moved": moved[:100],
            },
            f"Organized {len(moved)} file(s) in {target} by category.",
            f"Verified {len(moved)} moved files exist in destination category folders.",
        )
    except Exception as exc:
        return _fail(f"Failed to organize folder: {exc}", recoverable=True)


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()


def find_duplicates(directory: str = "downloads", min_size_bytes: int = 1) -> Dict[str, Any]:
    try:
        target = _resolve_user_path(directory)
        if not target.exists() or not target.is_dir():
            return _fail(f"Directory does not exist: {target}")

        by_size: Dict[int, List[Path]] = defaultdict(list)
        for root, _, files in os.walk(target):
            for name in files:
                p = Path(root) / name
                try:
                    sz = p.stat().st_size
                    if sz >= min_size_bytes:
                        by_size[sz].append(p)
                except OSError:
                    continue

        duplicates: List[Dict[str, Any]] = []
        reclaimable_bytes = 0

        for size, paths in by_size.items():
            if len(paths) < 2:
                continue
            by_hash: Dict[str, List[str]] = defaultdict(list)
            for p in paths:
                try:
                    by_hash[_sha256_file(p)].append(str(p))
                except OSError:
                    continue
            for file_hash, group in by_hash.items():
                if len(group) > 1:
                    reclaimable_bytes += size * (len(group) - 1)
                    duplicates.append({
                        "sha256": file_hash[:16],
                        "size_bytes": size,
                        "files": group,
                    })

        return _ok(
            {
                "directory": str(target),
                "duplicate_groups": len(duplicates),
                "reclaimable_bytes": reclaimable_bytes,
                "reclaimable_mb": round(reclaimable_bytes / (1024 * 1024), 2),
                "duplicates": duplicates[:50],
            },
            f"Found {len(duplicates)} duplicate file group(s) in {target} ({round(reclaimable_bytes / (1024 * 1024), 2)} MB reclaimable).",
            f"Verified duplicate scan using SHA-256 hashing across {target}.",
        )
    except Exception as exc:
        return _fail(f"Duplicate scan failed: {exc}", recoverable=True)
