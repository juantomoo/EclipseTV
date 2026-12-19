#!/usr/bin/env python3
"""Compila EclipseTV para Android TV (co.eclipsetv.app) sin Gradle usando aapt2 + javac + d8 + apksigner."""
import os
import pathlib
import shutil
import subprocess
import sys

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


def main():
    if not PLATFORM_JAR.exists() or not BUILD_TOOLS.exists():
        raise SystemExit(
            f"Falta Android SDK en {SDK_DIR}. Instala platforms;android-34 y build-tools;34.0.0."
        )

    env = os.environ.copy()
    env["JAVA_HOME"] = str(TOOLCHAIN / "jdk-17")
    env["PATH"] = f"{JDK_BIN}:{env.get('PATH', '')}"

    ensure_keystore()

    # 1. Generate banner & launcher icon
    run([sys.executable, ATV_DIR / "make_assets.py"])

    # 2. Clean build dir and copy web-modern assets (local config included inside APK only)
    if BUILD_DIR.exists():
        shutil.rmtree(BUILD_DIR)
    (BUILD_DIR / "gen").mkdir(parents=True)
    (BUILD_DIR / "obj").mkdir(parents=True)
    (BUILD_DIR / "dex").mkdir(parents=True)
    (BUILD_DIR / "compiled_res").mkdir(parents=True)
    www_out = BUILD_DIR / "assets" / "www"
    shutil.copytree(WEB_DIR, www_out, ignore=shutil.ignore_patterns("*.template.json", "*.log"))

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
    import zipfile
    dex_file = BUILD_DIR / "dex" / "classes.dex"
    with zipfile.ZipFile(unsigned_apk, "a", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.write(dex_file, arcname="classes.dex")

    # 8. Align & sign
    aligned_apk = BUILD_DIR / "aligned.apk"
    DIST_DIR.mkdir(parents=True, exist_ok=True)
    final_apk = DIST_DIR / "EclipseTV-android-tv-v0.2.0.apk"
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
    print(f"\n[OK] APK listo: {final_apk} ({final_apk.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
