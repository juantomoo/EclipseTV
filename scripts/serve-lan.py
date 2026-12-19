#!/usr/bin/env python3
"""Servidor LAN ligero para probar EclipseTV (targets/web-modern) en Smart TV."""
import argparse
import functools
import http.server
import os
import pathlib
import socket
import socketserver


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Access-Control-Allow-Origin", "*")
        super().end_headers()

    def guess_type(self, path):
        if path.endswith(".js"):
            return "application/javascript; charset=utf-8"
        if path.endswith(".json"):
            return "application/json; charset=utf-8"
        if path.endswith(".css"):
            return "text/css; charset=utf-8"
        if path.endswith(".svg"):
            return "image/svg+xml"
        return super().guess_type(path)


class ReuseTCPServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True


def detect_lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def main():
    parser = argparse.ArgumentParser(description="Serve EclipseTV web-modern on LAN")
    parser.add_argument("--bind", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=8090)
    parser.add_argument("--dir", default=None)
    args = parser.parse_args()

    repo_root = pathlib.Path(__file__).resolve().parent.parent
    serve_dir = pathlib.Path(args.dir) if args.dir else repo_root / "targets" / "web-modern"
    if not serve_dir.is_dir():
        raise SystemExit(f"Directorio no encontrado: {serve_dir}")

    cfg_local = serve_dir / "config.local.js"
    if not cfg_local.exists():
        print("AVISO: No existe config.local.js; copia config.example.js y completa tus URLs.")

    handler = functools.partial(NoCacheHandler, directory=str(serve_dir))
    lan_ip = detect_lan_ip()
    print(f"EclipseTV web-modern sirviendo: {serve_dir}")
    print(f"  Local: http://127.0.0.1:{args.port}/")
    print(f"  LAN:   http://{lan_ip}:{args.port}/")
    print(f"  PID:   {os.getpid()}")

    with ReuseTCPServer((args.bind, args.port), handler) as httpd:
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nDetenido.")


if __name__ == "__main__":
    main()
