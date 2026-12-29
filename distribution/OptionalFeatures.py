"""Install only the optional, on-device features requested in Edits Setup.
Uses a private Python environment. It never reads a creator's media or credentials.
"""
from __future__ import annotations
import hashlib
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tempfile
import urllib.request

WHISPER = "https://huggingface.co/Systran/faster-whisper-base/resolve/ebe41f70d5b6dfa9166e2c581c45c9c0cfc57b66/"
ARTIFACTS = [
    ("whisper-base/config.json", WHISPER + "config.json", "56a6d8110d311f19c8f0471e562832c7527f146b567275bfca59fcf7c184da9a"),
    ("whisper-base/tokenizer.json", WHISPER + "tokenizer.json", "fb7b63191e9bb045082c79fd742a3106a12c99513ab30df4a0d47fa6cb6fd0ab"),
    ("whisper-base/vocabulary.txt", WHISPER + "vocabulary.txt", "34ce3fe1c5041027b3f8d42912270993f986dbc4bb34cf27f951e34a1e453913"),
    ("whisper-base/model.bin", WHISPER + "model.bin", "d01c3014881c9c6f3133c182f3d2887eb6ca1c789a7538c5c007196857a0a6a9"),
    ("rea-video/face_detection_yunet_2023mar.onnx",
     "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx",
     "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4"),
    ("rea-video/en_PP-OCRv4_rec_mobile.onnx",
     "https://www.modelscope.cn/models/RapidAI/RapidOCR/resolve/v3.10.0/onnx/PP-OCRv4/rec/en_PP-OCRv4_rec_mobile.onnx",
     "e8770c967605983d1570cdf5352041dfb68fa0c21664f49f47b155abd3e0e318"),
]
PACKAGES = ("faster-whisper==1.2.1", "opencv-python-headless>=4.10,<6", "numpy>=1.26,<3",
            "pypdfium2>=4.30,<6", "Pillow>=11,<14", "onnxruntime>=1.20,<2")


def checked_dir(path: Path) -> Path:
    path.mkdir(exist_ok=True)
    if path.is_symlink() or path.is_junction() or not path.is_dir():
        raise RuntimeError(f"Expected a regular folder at {path}")
    return path


def digest(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def download(model_root: Path, name: str, url: str, expected: str):
    path = model_root / name
    checked_dir(path.parent)
    if path.is_symlink():
        raise RuntimeError(f"Unexpected link at {path}")
    if path.exists():
        if digest(path) == expected:
            print("Ready:", path.name, flush=True)
            return
        raise RuntimeError(f"An existing model differs from the release. It was not replaced: {path}")
    print("Downloading", name, flush=True)
    with tempfile.TemporaryDirectory(dir=path.parent) as temp:
        candidate = Path(temp) / "download"
        req = urllib.request.Request(url, headers={"User-Agent": "HeyNerdEdits/0.5.2"})
        with urllib.request.urlopen(req, timeout=120) as source, candidate.open("xb") as out:
            if not source.geturl().startswith("https://"):
                raise RuntimeError("Expected HTTPS.")
            shutil.copyfileobj(source, out, length=1024 * 1024)
        if digest(candidate) != expected:
            raise RuntimeError(f"Checksum mismatch for {path.name}. Nothing was installed from that download.")
        candidate.rename(path)


def main():
    if sys.version_info[:2] not in ((3, 12), (3, 13)) or platform.machine().lower() not in ("amd64", "x86_64"):
        raise RuntimeError("Use 64-bit Python 3.12 or 3.13.")
    if len(sys.argv) != 2 or not Path(sys.argv[1]).is_absolute():
        raise RuntimeError("Use SetupTools.exe to choose optional tools.")
    root = Path(sys.argv[1])
    root.mkdir(parents=True, exist_ok=True)
    checked_dir(root)
    cache = checked_dir(root / "Cache")
    models = checked_dir(cache / "Models")
    env = checked_dir(checked_dir(root / "Runtime") / "Features")
    marker = env / "edits.environment"
    if any(env.iterdir()) and not marker.is_file():
        raise RuntimeError("Another environment already exists. It has been left alone.")
    if not marker.exists():
        marker.write_text("Hey Nerd Edits optional environment", encoding="utf-8")
    python = env / "Scripts" / "python.exe"
    print("Preparing optional tools in", env, flush=True)
    if not python.exists():
        subprocess.run([sys.executable, "-I", "-m", "venv", str(env)], check=True)
    tools = [str(python), "-I", "-B"]
    subprocess.run([*tools, "-m", "pip", "--isolated", "--disable-pip-version-check", "--cache-dir",
                    str(cache / "Downloads" / "pip"), "install", "--only-binary=:all:",
                    "--index-url", "https://pypi.org/simple", *PACKAGES], check=True)
    subprocess.run([*tools, "-c",
                    "import av, cv2, numpy, onnxruntime, pypdfium2, PIL; from faster_whisper import WhisperModel"], check=True)
    for artifact in ARTIFACTS:
        download(models, *artifact)
    print("Local features are ready. Recheck tools in Settings.", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("Setup stopped.", error, file=sys.stderr, flush=True)
        if sys.stdin and sys.stdin.isatty():
            try:
                input("Press Enter to return to Setup.")
            except EOFError:
                pass
        sys.exit(1)
