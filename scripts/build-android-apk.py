#!/usr/bin/env python3
"""Compila EclipseTV para Android TV (co.eclipsetv.app) sin Gradle usando aapt2 + javac + d8 + apksigner."""
import argparse
import os
import pathlib
import re
import shutil
import subprocess
import sys
import zipfile

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
ATV_DIR = REPO_ROOT / "targets" / "android-tv"
WEB_DIR = REPO_ROOT / "targets" / "web-modern"
BUILD_DIR = ATV_DIR / "build"
DIST_DIR = REPO_ROOT / "dist"
TOOLCHAIN = pathlib.Path.home() / ".local" / "share" / "eclipsetv-toolchain"
JDK_BIN = TOOLCHAIN / "jdk-17" / "bin"
SDK_DIR = TOOLCHAIN / "android-sdk"
BUILD_TOOLS = SDK_DIR / "build-tools" / "34.0.0"
PLATFORM_JAR = SDK_DIR / "platforms" / "android-34" / "android.jar"
KEYSTORE = TOOLCHAIN / "debug.keystore"


def run(cmd, env=None):
    print("+", " ".join(str(c) for c in cmd))
    subprocess.run([str(c) for c in cmd], check=True, env=env)


def ensure_keystore():
    if KEYSTORE.exists():
        return
    TOOLCHAIN.mkdir(parents=True, exist_ok=True)
    run([
        JDK_BIN / "keytool",
        "-genkeypair",
        "-v",
        "-keystore", KEYSTORE,
        "-storepass", "android",
        "-alias", "androiddebugkey",
        "-keypass", "android",
        "-keyalg", "RSA",
        "-keysize", "2048",
        "-validity", "10000",
        "-dname", "CN=EclipseTV Local,O=EclipseTV,C=CO",
    ])


def read_manifest_version() -> str:
    txt = (ATV_DIR / "AndroidManifest.xml").read_text(encoding="utf-8")
    m = re.search(r'android:versionName="([^"]+)"', txt)
    if not m:
        return "0.2.6-android-tv"
    return m.group(1)


def main():
    parser = argparse.ArgumentParser(description="Build EclipseTV Android TV APK")
    parser.add_argument(
        "--public",
        action="store_true",
        help="Genera APK publico sanitizado (sin *.local.js, *.local.json ni credenciales)",
    )
    args = parser.parse_args()

    if not PLATFORM_JAR.exists() or not BUILD_TOOLS.exists():
        raise SystemExit(
            f"Falta Android SDK en {SDK_DIR}. Instala platforms;android-34 y build-tools;34.0.0."
        )

    ver_full = read_manifest_version()
    ver_num = ver_full.replace("-android-tv", "")

    env = os.environ.copy()
    env["JAVA_HOME"] = str(TOOLCHAIN / "jdk-17")
    env["PATH"] = f"{JDK_BIN}:{env.get('PATH', '')}"

    ensure_keystore()

    # 1. Generate banner & launcher icon
    run([sys.executable, ATV_DIR / "make_assets.py"])

    # 2. Clean build dir and copy web-modern assets
    if BUILD_DIR.exists():
        shutil.rmtree(BUILD_DIR)
    (BUILD_DIR / "gen").mkdir(parents=True)
    (BUILD_DIR / "obj").mkdir(parents=True)
    (BUILD_DIR / "dex").mkdir(parents=True)
    (BUILD_DIR / "compiled_res").mkdir(parents=True)
    www_out = BUILD_DIR / "assets" / "www"
    if args.public:
        ignore_pats = shutil.ignore_patterns(
            "*.template.json", "*.log", "*.local.js", "*.local.json", ".env*"
        )
    else:
        ignore_pats = shutil.ignore_patterns("*.template.json", "*.log")
    shutil.copytree(WEB_DIR, www_out, ignore=ignore_pats)

    # 3. Compile resources with aapt2
    compiled_zip = BUILD_DIR / "compiled_res" / "res.zip"
    run([
        BUILD_TOOLS / "aapt2",
        "compile",
        "--dir", ATV_DIR / "res",
        "-o", compiled_zip,
    ])

    # 4. Link resources + assets + manifest into base APK & generate R.java
    unsigned_apk = BUILD_DIR / "unsigned.apk"
    run([
        BUILD_TOOLS / "aapt2",
        "link",
        "-o", unsigned_apk,
        "-I", PLATFORM_JAR,
        "--manifest", ATV_DIR / "AndroidManifest.xml",
        "-A", BUILD_DIR / "assets",
        "--java", BUILD_DIR / "gen",
        "--min-sdk-version", "26",
        "--target-sdk-version", "30",
        "--auto-add-overlay",
        compiled_zip,
    ])

    # 5. Compile Java sources (JDK 17 targeting Java 8 bytecode for d8)
    java_files = sorted(ATV_DIR.glob("src/**/*.java")) + sorted((BUILD_DIR / "gen").glob("**/*.java"))
    run([
        JDK_BIN / "javac",
        "-encoding", "UTF-8",
        "-source", "1.8",
        "-target", "1.8",
        "-cp", PLATFORM_JAR,
        "-d", BUILD_DIR / "obj",
        *java_files,
    ], env=env)

    # 6. Dex with d8
    class_files = sorted((BUILD_DIR / "obj").glob("**/*.class"))
    run([
        BUILD_TOOLS / "d8",
        "--min-api", "26",
        "--lib", PLATFORM_JAR,
        "--output", BUILD_DIR / "dex",
        *class_files,
    ], env=env)

    # 7. Inject classes.dex into APK
    dex_file = BUILD_DIR / "dex" / "classes.dex"
    with zipfile.ZipFile(unsigned_apk, "a", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.write(dex_file, arcname="classes.dex")

    # 8. Align & sign
    aligned_apk = BUILD_DIR / "aligned.apk"
    DIST_DIR.mkdir(parents=True, exist_ok=True)
    suffix = "-public" if args.public else ""
    final_apk = DIST_DIR / f"EclipseTV-android-tv-v{ver_num}{suffix}.apk"
    run([BUILD_TOOLS / "zipalign", "-f", "4", unsigned_apk, aligned_apk])
    run([
        BUILD_TOOLS / "apksigner",
        "sign",
        "--ks", KEYSTORE,
        "--ks-pass", "pass:android",
        "--key-pass", "pass:android",
        "--out", final_apk,
        aligned_apk,
    ], env=env)
    run([BUILD_TOOLS / "apksigner", "verify", "--verbose", final_apk], env=env)

    if args.public:
        forbidden = []
        cfg_local = WEB_DIR / "config.local.js"
        if cfg_local.exists():
            raw_cfg = cfg_local.read_text(encoding="utf-8", errors="ignore")
            for m in re.finditer(r'(?:hubUrl|iptvRelayUrl|accessKey)\s*:\s*["\']([^"\']+)["\']', raw_cfg):
                val = m.group(1).strip()
                if len(val) >= 6 and "example" not in val and val != "change-me":
                    forbidden.append(val)
                    if "://" in val:
                        host = val.split("://", 1)[1].split("/", 1)[0]
                        if len(host) >= 6:
                            forbidden.append(host)
        with zipfile.ZipFile(final_apk, "r") as zf:
            bad = [n for n in zf.namelist() if ".local." in n.lower()]
            if bad:
                final_apk.unlink(missing_ok=True)
                raise SystemExit(f"ERROR: APK publico contiene archivos privados: {bad}")
            for name in zf.namelist():
                if name.endswith((".js", ".html", ".json", ".css")):
                    raw = zf.read(name).decode("utf-8", errors="ignore")
                    for lit in forbidden:
                        if lit in raw:
                            final_apk.unlink(missing_ok=True)
                            raise SystemExit(f"ERROR: valor privado detectado en {name}")
        print("[SANITIZE OK] APK publico verificado sin credenciales ni listas locales.")

    print(f"\n[OK] APK listo: {final_apk} ({final_apk.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
