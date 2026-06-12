#!/usr/bin/env python3
"""
📦 听书 APK 打包工具
====================
一键生成 Android APK 安装包，可直接在手机上安装使用。

原理：
1. 启动本地 HTTP 服务器
2. 通过 SSH 隧道（localhost.run）创建公共 HTTPS 地址
3. 调用 PWABuilder 的 CloudAPK 服务生成 APK
4. 下载 APK 到本地

使用方法：
    python package-apk.py

依赖：
    Python 3.7+ （无需额外安装）
"""

import http.server
import socketserver
import json
import urllib.request
import urllib.parse
import subprocess
import threading
import socket
import os
import sys
import time
import re
import shutil
import tempfile
import zipfile
from pathlib import Path

PORT = 8080
APP_DIR = Path(__file__).parent.resolve()

# ============================================================
#  工具函数
# ============================================================

def print_banner():
    print("""
╔══════════════════════════════════════════╗
║     📦 听书 APK 打包工具                 ║
║     一键生成 Android 安装包              ║
╚══════════════════════════════════════════╝
""")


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


def find_free_port(start=8080, end=8100):
    """查找可用端口"""
    for port in range(start, end):
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            s.settimeout(0.5)
            s.bind(('0.0.0.0', port))
            s.close()
            return port
        except:
            continue
    return 8080


# ============================================================
#  步骤 1: 启动本地 HTTP 服务器
# ============================================================

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    """静默 HTTP 处理器（减少控制台输出）"""
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(APP_DIR), **kwargs)

    def log_message(self, format, *args):
        if '/favicon' in str(args):
            return
        if args and len(args) > 1 and '200' in str(args[1]):
            return  # 静默处理正常请求
        print(f"  [HTTP] {self.client_address[0]} - {format % args}")


def start_server():
    """启动本地 HTTP 服务器"""
    global PORT
    PORT = find_free_port()
    server = socketserver.TCPServer(('0.0.0.0', PORT), QuietHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    print(f"  ✅ 本地服务器已启动: http://localhost:{PORT}")
    print(f"  📱 局域网地址: http://{get_local_ip()}:{PORT}")
    return server


# ============================================================
#  步骤 2: 创建 SSH 隧道（公共 HTTPS 地址）
# ============================================================

def create_ssh_tunnel():
    """通过 localhost.run 创建公共 HTTPS 隧道"""
    print("\n  🔗 正在创建公共 HTTPS 隧道...")
    print("     这允许 PWABuilder 在线服务访问你的应用")
    print()

    try:
        ssh_path = shutil.which('ssh')
        if not ssh_path:
            print("  ❌ 找不到 ssh 命令")
            print("  💡 请安装 OpenSSH: https://learn.microsoft.com/zh-cn/windows-server/administration/openssh/openssh_install_firstuse")
            return None

        # 使用 ssh 创建反向隧道
        cmd = [
            ssh_path, '-o', 'StrictHostKeyChecking=no',
            '-o', 'ServerAliveInterval=30',
            '-R', f'80:localhost:{PORT}',
            'nokey@localhost.run'
        ]

        print(f"  ⏳ 正在连接 {PORT} -> localhost.run...")
        print()

        # 启动 SSH 进程并捕获输出
        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1
        )

        # 从输出中提取公共 URL
        url_pattern = re.compile(r'https://[a-z0-9-]+\.localhost\.run')
        public_url = None
        start_time = time.time()
        timeout = 30  # 30 秒超时

        while time.time() - start_time < timeout:
            line = proc.stdout.readline()
            if not line:
                break
            print(f"     {line.rstrip()}")
            sys.stdout.flush()

            match = url_pattern.search(line)
            if match and not public_url:
                public_url = match.group(0)
                print(f"\n  ✅ 公共 HTTPS 地址: {public_url}")
                print(f"  📋 将此地址复制到 PWABuilder 即可打包")

        if not public_url:
            print("\n  ⚠️  未能获取公共地址，请手动操作")
            proc.kill()
            return None

        return public_url, proc

    except FileNotFoundError:
        print("  ❌ 找不到 ssh 命令")
        print("  💡 请安装 OpenSSH 客户端")
        return None
    except Exception as e:
        print(f"  ❌ SSH 隧道创建失败: {e}")
        return None


# ============================================================
#  步骤 3: 调用 PWABuilder CloudAPK API
# ============================================================

def call_pwabuilder_api(public_url):
    """调用 PWABuilder 的 CloudAPK API 生成 APK"""
    print("\n  🤖 正在调用 PWABuilder CloudAPK 服务...")
    print()

    # 准备参数
    manifest_url = f"{public_url}/manifest.json"
    app_name = "听书"
    package_id = "com.listenbook.app"
    launcher_name = "听书"

    options = {
        "pwaUrl": public_url,
        "appVersion": "1.0.0.0",
        "appVersionCode": 1,
        "backgroundColor": "#121212",
        "display": "standalone",
        "enableNotifications": False,
        "enableSiteSettingsShortcut": True,
        "fallbackType": "customtabs",
        "features": {
            "locationDelegation": {"enabled": False},
            "playBilling": {"enabled": False}
        },
        "host": urllib.parse.urlparse(public_url).netloc,
        "iconUrl": f"{public_url}/icons/icon-512.png",
        "includeSourceCode": False,
        "isChromeOSOnly": False,
        "isMetaQuest": False,
        "launcherName": launcher_name,
        "maskableIconUrl": f"{public_url}/icons/icon-512.png",
        "monochromeIconUrl": None,
        "name": app_name,
        "navigationColor": "#121212",
        "navigationColorDark": "#000000",
        "navigationDividerColor": "#121212",
        "navigationDividerColorDark": "#000000",
        "orientation": "portrait",
        "packageId": package_id,
        "shortcuts": [],
        "signing": {
            "alias": "my-key-alias",
            "fullName": "ListenBook Admin",
            "organization": "ListenBook",
            "organizationalUnit": "Engineering",
            "countryCode": "US",
            "keyPassword": "",
            "storePassword": ""
        },
        "signingMode": "new",
        "splashScreenFadeOutDuration": 300,
        "startUrl": "/",
        "themeColor": "#e94560",
        "themeColorDark": "#e94560",
        "webManifestUrl": manifest_url,
        "fullScopeUrl": public_url,
        "minSdkVersion": 23
    }

    # API 端点
    api_url = "https://pwabuilder-cloudapk.azurewebsites.net/enqueuePackageJob"

    print(f"  📤 发送打包请求到 PWABuilder...")
    print(f"     应用: {app_name}")
    print(f"     包名: {package_id}")
    print(f"     URL: {public_url}")
    print()

    try:
        req_data = json.dumps(options).encode('utf-8')
        req = urllib.request.Request(
            api_url,
            data=req_data,
            headers={
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            method='POST'
        )

        with urllib.request.urlopen(req, timeout=120) as resp:
            job_id = resp.read().decode('utf-8').strip()

        # 去除引号（如果存在）
        job_id = job_id.strip('"')
        print(f"  ✅ 打包任务已提交！")
        print(f"     任务 ID: {job_id}")
        print()

        # 轮询任务状态
        print(f"  ⏳ 等待打包完成（约 2-5 分钟）...")
        print()

        poll_url = f"https://pwabuilder-cloudapk.azurewebsites.net/getPackageJob?id={urllib.parse.quote(job_id)}"
        download_url = f"https://pwabuilder-cloudapk.azurewebsites.net/downloadPackageZip?id={urllib.parse.quote(job_id)}"

        max_attempts = 60  # 最多等 10 分钟
        for attempt in range(max_attempts):
            time.sleep(10)
            try:
                poll_req = urllib.request.Request(poll_url)
                with urllib.request.urlopen(poll_req, timeout=10) as poll_resp:
                    status = json.loads(poll_resp.read().decode('utf-8'))
                    job_status = status.get('status', '').lower()
                    print(f"     状态: {job_status} ({attempt + 1}/60)")

                    if job_status == 'completed':
                        print(f"\n  ✅ 打包完成！正在下载 APK...")
                        return download_apk(download_url, job_id)

                    elif job_status in ('failed', 'error'):
                        # 从 errors 数组中提取第一条有效错误信息
                        errors = status.get('errors', [])
                        error_msg = '未知错误'
                        for err in errors:
                            # 提取冒号后的主要内容
                            if '[error]:' in err:
                                parts = err.split('[error]:')
                                if len(parts) > 1:
                                    error_msg = parts[-1].strip()
                                    break
                            elif 'Error:' in err:
                                parts = err.split('Error:')
                                if len(parts) > 1:
                                    error_msg = 'Error:' + parts[-1].strip()
                                    break
                        print(f"\n  ❌ 打包失败!")
                        print(f"     原因: {error_msg[:200]}")
                        print()
                        # 给出解决建议
                        if 'Content-Type' in error_msg:
                            print("  💡 提示: SSH 隧道可能无法正确处理文件类型。")
                        print("     请改用下面的手动方案在 PWABuilder 网站打包。")
                        return None

            except Exception as e:
                print(f"     检查状态中... ({e})")

        print("\n  ⏰ 超时：打包时间过长，请稍后手动下载")
        print(f"     下载地址: {download_url}")
        return None

    except urllib.error.HTTPError as e:
        print(f"  ❌ API 请求失败: {e.code} {e.reason}")
        body = e.read().decode('utf-8', errors='ignore')
        print(f"     响应: {body[:500]}")
        return None
    except Exception as e:
        print(f"  ❌ 请求失败: {e}")
        return None


def download_apk(download_url, job_id):
    """下载生成的 APK 包"""
    download_dir = APP_DIR / "downloads"
    download_dir.mkdir(exist_ok=True)

    zip_path = download_dir / f"listenbook-{job_id[:8]}.zip"

    try:
        req = urllib.request.Request(download_url)
        with urllib.request.urlopen(req, timeout=300) as resp:
            total_size = int(resp.headers.get('Content-Length', 0))
            downloaded = 0
            with open(zip_path, 'wb') as f:
                while True:
                    chunk = resp.read(8192)
                    if not chunk:
                        break
                    f.write(chunk)
                    downloaded += len(chunk)
                    if total_size > 0:
                        pct = downloaded * 100 // total_size
                        print(f"\r     下载进度: {pct}%", end='', flush=True)

        print(f"\n\n  ✅ APK 已下载到: {zip_path}")
        print()

        # 解压 zip 查看 APK
        try:
            with zipfile.ZipFile(zip_path, 'r') as zf:
                apk_files = [f for f in zf.namelist() if f.endswith('.apk')]
                zf.extractall(download_dir)

            for apk in apk_files:
                apk_path = download_dir / apk
                size_mb = apk_path.stat().st_size / (1024 * 1024)
                print(f"  📱 APK 文件: {apk} ({size_mb:.1f} MB)")
                print(f"     路径: {apk_path}")

        except Exception:
            print(f"  📦 下载文件: {zip_path}")

        return zip_path

    except Exception as e:
        print(f"  ❌ 下载失败: {e}")
        return None


# ============================================================
#  主流程
# ============================================================

def main():
    print_banner()

    # 检查应用文件
    if not (APP_DIR / "index.html").exists():
        print("  ❌ 错误：当前目录不是听书应用目录")
        print(f"     找不到 {APP_DIR / 'index.html'}")
        sys.exit(1)

    if not (APP_DIR / "manifest.json").exists():
        print("  ⚠️  未找到 manifest.json，请确保应用已配置为 PWA")
    else:
        print("  ✅ 应用文件检查通过")
        print(f"     目录: {APP_DIR}")
        print()

    # 步骤 1: 启动本地服务器
    print("=" * 50)
    print("  步骤 1/3: 启动本地服务器")
    print("=" * 50)
    server = start_server()
    local_url = f"http://{get_local_ip()}:{PORT}"

    # 步骤 2: 创建 SSH 隧道
    print()
    print("=" * 50)
    print("  步骤 2/3: 创建公共 HTTPS 隧道")
    print("=" * 50)
    print()
    print("  正在连接 localhost.run...")

    tunnel_result = create_ssh_tunnel()

    if tunnel_result:
        public_url, ssh_proc = tunnel_result

        # 步骤 3: 调用 PWABuilder API
        print()
        print("=" * 50)
        print("  步骤 3/3: 调用 PWABuilder CloudAPK")
        print("=" * 50)

        apk_result = call_pwabuilder_api(public_url)

        if apk_result:
            print()
            print("=" * 60)
            print("  🎉 恭喜！APK 打包完成！")
            print("=" * 60)
            print()
            print(f"  📱 安装包路径: {apk_result}")
            print()
            print("  安装方法：")
            print("    1. 将 APK 文件传到手机（微信/QQ/数据线）")
            print("    2. 在手机上点击安装")
            print('    3. 如果提示\u201c未知来源\u201d，请在设置中允许')
            print()
        else:
            print()
            print("  💡 备用方案：PWABuilder 网站手动打包")
            print("  ───────────────────────────────────")
            print(f"  你的公共地址: {public_url}")
            print()
            print("  第1步: 打开 https://pwabuilder.com")
            print("  第2步: 输入上面的地址 → 点 Start")
            print("  第3步: 点 Package for Android → 下载 APK")
            print()
            print("  或者在手机上直接访问该地址:")
            print("  用浏览器菜单 → 添加到主屏幕")
            print()

        # 保持服务运行直到用户按 Ctrl+C
        print()
        print("  ⏎ 按 Ctrl+C 停止服务")
        try:
            while True:
                time.sleep(1)
        except KeyboardInterrupt:
            print("\n  正在关闭...")
            ssh_proc.kill()
            server.shutdown()
            print("  已停止")
    else:
        # 隧道失败，提供手动方案
        print()
        print("  💡 无法自动打包，请用以下方式：")
        print()
        print("  ─── 方式 A: 手机直接连接（推荐）───")
        print(f"  手机连同一 WiFi，访问: {local_url}")
        print("  用浏览器菜单「添加到主屏幕」安装")
        print()
        print("  ─── 方式 B: 部署到免费云服务 ───")
        print("  1. 注册 GitHub: https://github.com")
        print("  2. 创建仓库，上传 listen-book 文件")
        print("  3. 开启 GitHub Pages 获得 HTTPS 地址")
        print("  4. 访问 https://pwabuilder.com")
        print("  5. 输入地址 → 生成 APK")
        print()
        print("  ─── 方式 C: 双击 start-server.cmd ───")
        print("  手机扫码 → 浏览器安装 PWA")
        print()

        print("  ⏎ 按 Ctrl+C 退出")
        try:
            while True:
                time.sleep(1)
        except KeyboardInterrupt:
            server.shutdown()
            print("  已停止")


if __name__ == '__main__':
    main()
