#!/usr/bin/env python3
"""
听书 - 本地服务器启动脚本
=========================
在电脑上启动 HTTP/HTTPS 服务，手机连同一 WiFi 即可访问。
自动生成自签名证书，支持 Chrome PWA 安装（需要 HTTPS）。
"""

import http.server
import socket
import ssl
import os
import sys
import webbrowser
import time
import ipaddress
from pathlib import Path
from datetime import datetime, timedelta, timezone

try:
    from cryptography import x509
    from cryptography.x509.oid import NameOID
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.hazmat.primitives import serialization as Serialization
    from cryptography.hazmat.backends import default_backend
    HAS_CRYPTOGRAPHY = True
except ImportError:
    HAS_CRYPTOGRAPHY = False

PORT = 4433  # 用 4433 避免 Mac/Linux 权限问题
DIR = Path(__file__).parent.resolve()

os.chdir(str(DIR))


# ============================================================
#  工具函数
# ============================================================

def get_local_ip():
    """获取本机局域网 IP"""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(('8.8.8.8', 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return '127.0.0.1'


def print_qr_code(url):
    """打印二维码（使用字符画）"""
    try:
        import qrcode
        qr = qrcode.QRCode(box_size=2, border=1)
        qr.add_data(url)
        qr.print_ascii(invert=True)
        return True
    except ImportError:
        return False


# ============================================================
#  自签名证书生成
# ============================================================

def generate_self_signed_cert(cert_path, key_path):
    """生成自签名 SSL 证书"""
    if not HAS_CRYPTOGRAPHY:
        return False

    try:
        key = rsa.generate_private_key(
            public_exponent=65537,
            key_size=2048,
            backend=default_backend()
        )

        subject = issuer = x509.Name([
            x509.NameAttribute(NameOID.COUNTRY_NAME, 'CN'),
            x509.NameAttribute(NameOID.STATE_OR_PROVINCE_NAME, 'Beijing'),
            x509.NameAttribute(NameOID.LOCALITY_NAME, 'Beijing'),
            x509.NameAttribute(NameOID.ORGANIZATION_NAME, 'ListenBook'),
            x509.NameAttribute(NameOID.COMMON_NAME, 'localhost'),
        ])

        now = datetime.now(timezone.utc)
        cert = x509.CertificateBuilder().subject_name(
            subject
        ).issuer_name(
            issuer
        ).public_key(
            key.public_key()
        ).serial_number(
            x509.random_serial_number()
        ).not_valid_before(
            now
        ).not_valid_after(
            now + timedelta(days=365 * 10)  # 10年有效期
        ).add_extension(
            x509.SubjectAlternativeName([
                x509.DNSName('localhost'),
                x509.DNSName(get_local_ip()),
                x509.IPAddress(ipaddress.IPv4Address(get_local_ip())),
            ]),
            critical=False,
        ).sign(key, hashes.SHA256(), backend=default_backend())

        # 写私钥
        with open(key_path, 'wb') as f:
            f.write(key.private_bytes(
                encoding=Serialization.Encoding.PEM,
                format=Serialization.PrivateFormat.TraditionalOpenSSL,
                encryption_algorithm=Serialization.NoEncryption(),
            ))

        # 写证书
        with open(cert_path, 'wb') as f:
            f.write(cert.public_bytes(Serialization.Encoding.PEM))

        return True
    except Exception as e:
        print(f'  证书生成失败: {e}')
        return False


# ============================================================
#  自定义 Handler（添加安全头 + CORS）
# ============================================================

class PWAHTTPHandler(http.server.SimpleHTTPRequestHandler):
    """添加 PWA 所需的安全头"""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIR), **kwargs)

    def end_headers(self):
        # 允许 Service Worker 跨域
        self.send_header('Service-Worker-Allowed', '/')
        # 安全头（HTTPS 需要）
        self.send_header('Access-Control-Allow-Origin', '*')
        super().end_headers()

    def log_message(self, format, *args):
        if args and len(args) > 1:
            if '200' in str(args[1]):
                return  # 静默正常请求
        print(f'  [HTTP] {self.client_address[0]} - {format % args}')


# ============================================================
#  服务器管理
# ============================================================

def start_http_server(port, handler):
    """启动一个 HTTP 或 HTTPS 服务器，返回 (server, is_https)"""
    try:
        httpd = http.server.HTTPServer(('0.0.0.0', port), handler)
        return httpd, False
    except OSError:
        return None, False


def wrap_https(httpd, cert_path, key_path):
    """将 HTTP 服务器包装为 HTTPS"""
    try:
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(cert_path, key_path)
        httpd.socket = context.wrap_socket(httpd.socket, server_side=True)
        return True
    except Exception as e:
        print(f'  ⚠️  HTTPS 启动失败: {e}')
        return False


# ============================================================
#  主函数
# ============================================================

HTTP_PORT = 8080
HTTPS_PORT = 4433


def start_server():
    local_ip = get_local_ip()
    http_url = f'http://{local_ip}:{HTTP_PORT}'
    https_url = f'https://{local_ip}:{HTTPS_PORT}'

    # 生成证书
    cert_path = None
    key_path = None
    has_https = False
    if HAS_CRYPTOGRAPHY:
        cert_dir = DIR / '.certs'
        cert_dir.mkdir(exist_ok=True)
        cert_path = cert_dir / 'server.crt'
        key_path = cert_dir / 'server.key'
        if generate_self_signed_cert(cert_path, key_path):
            has_https = True

    # 显示横幅
    print()
    print('=' * 56)
    print('  📚  听书 - 手机连接服务器')
    print('=' * 56)
    print()

    print(f'  📶 电脑访问: {http_url}')
    print()
    if has_https:
        print(f'  🔒 手机访问 (HTTPS): {https_url}')
        print('     ⚠️  首次会提示安全警告 → 点"高级→继续前往"')
    else:
        print(f'  📱 手机访问: {http_url}')
        print('     💡 如果手机无法安装，试试 HTTPS 方案:')
        print('         运行: pip install cryptography')
        print('         然后重启 start-server.cmd')
    print()

    # 打印二维码（优先 HTTPS）
    qr_url = https_url if has_https else http_url
    has_qr = print_qr_code(qr_url)

    if not has_qr:
        print('  (扫码功能: pip install qrcode[pil])')
        print()

    print(f'  📲 打开后点浏览器菜单 → 添加到主屏幕')
    print()
    print('  ⚡ 手机和电脑必须在同一 WiFi 网络下')
    print()
    print('  按 Ctrl+C 停止服务器')
    print('=' * 56)
    print()

    # 自动打开桌面浏览器（用 HTTP）
    try:
        webbrowser.open(http_url)
        print(f'  ✅ 已在桌面浏览器打开')
        print()
    except Exception:
        pass

    # ======== 启动 HTTP 服务器 (端口 8080) ========
    handler = PWAHTTPHandler
    http_servers = []

    # 始终启动 HTTP
    httpd, _ = start_http_server(HTTP_PORT, handler)
    if httpd:
        http_servers.append(('HTTP', HTTP_PORT, httpd, False))
        print(f'  ✅ HTTP 服务已启动: http://0.0.0.0:{HTTP_PORT}')
    else:
        print(f'  ⚠️  端口 {HTTP_PORT} 被占用，HTTP 服务未启动')

    # ======== 可选启动 HTTPS 服务器 (端口 4433) ========
    if has_https and cert_path and key_path:
        httpsd, _ = start_http_server(HTTPS_PORT, handler)
        if httpsd:
            if wrap_https(httpsd, cert_path, key_path):
                http_servers.append(('HTTPS', HTTPS_PORT, httpsd, True))
                print(f'  ✅ HTTPS 服务已启动: https://0.0.0.0:{HTTPS_PORT}')
            else:
                httpsd.server_close()
        else:
            print(f'  ⚠️  端口 {HTTPS_PORT} 被占用，HTTPS 未启动')

    if not http_servers:
        print(f'\n  ❌ 无法启动任何服务器！')
        print('     请检查端口是否被占用，或重启电脑')
        input('\n  按 Enter 键退出...')
        sys.exit(1)

    print()
    print(f'  共启动 {len(http_servers)} 个服务，等待连接...')
    print()

    # 同时运行所有服务器
    import threading
    threads = []
    for name, port, server, is_https in http_servers:
        t = threading.Thread(target=server.serve_forever, daemon=True)
        t.start()
        threads.append(t)

    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print('\n  正在关闭服务...')
        for name, port, server, is_https in http_servers:
            server.shutdown()
        print('  已停止')


if __name__ == '__main__':
    start_server()
