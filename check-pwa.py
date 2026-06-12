#!/usr/bin/env python3
"""诊断 PWA 安装问题的测试脚本"""
import urllib.request
import json
import sys

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8080'

def check(path, label):
    url = f'{BASE}{path}'
    try:
        resp = urllib.request.urlopen(url, timeout=5)
        info = f'HTTP {resp.status}'
        ct = resp.headers.get('Content-Type', '?')
        size = len(resp.read())
        print(f'  [PASS] {label}')
        print(f'         {url}')
        print(f'         Status={info} | Type={ct} | Size={size}B')
        return True, resp
    except Exception as e:
        print(f'  [FAIL] {label}')
        print(f'         {url}')
        print(f'         {e}')
        return False, None

print('=' * 56)
print('  听书 PWA 诊断工具')
print('=' * 56)
print()

# 1. 服务器连通性
print('--- 1. 服务器连通性 ---')
ok, _ = check('/', '首页')
print()

# 2. Manifest
print('--- 2. Web App Manifest ---')
ok_manifest, resp = check('/manifest.json', 'manifest.json')
if ok_manifest:
    try:
        resp.seek(0)
        manifest = json.loads(resp.read().decode('utf-8'))
        checks = [
            ('name', manifest.get('name')),
            ('short_name', manifest.get('short_name')),
            ('start_url', manifest.get('start_url')),
            ('display', manifest.get('display')),
            ('icons count', len(manifest.get('icons', []))),
        ]
        for k, v in checks:
            status = 'OK' if v else 'MISSING'
            print(f'    [{status}] {k}: {v}')
        
        # 检查图标
        for icon in manifest.get('icons', []):
            icon_ok, _ = check(icon['src'], f"icon {icon['sizes']}")
    except Exception as e:
        print(f'    [ERROR] manifest 解析失败: {e}')
print()

# 3. Service Worker
print('--- 3. Service Worker ---')
ok_sw, resp = check('/sw.js', 'sw.js')
if ok_sw:
    try:
        resp.seek(0)
        content = resp.read().decode('utf-8')
        if 'CACHE_NAME' in content:
            print('    [OK] sw.js 包含 CACHE_NAME')
        if 'self.addEventListener' in content:
            print('    [OK] sw.js 注册了事件监听')
    except Exception as e:
        print(f'    [ERROR] 读取 sw.js 失败: {e}')
print()

# 4. JS 文件
print('--- 4. JavaScript 文件 ---')
for js in ['js/app.js', 'js/tts.js', 'js/player.js', 'js/parser.js', 'js/storage.js', 'js/pwa.js']:
    check('/' + js, js)
print()

# 5. CSS
print('--- 5. CSS ---')
check('/css/style.css', 'style.css')
print()

# 6. 关键 MIME 类型检查
print('--- 6. MIME 类型检查 ---')
tests = {
    '/manifest.json': ['application/json', 'application/manifest+json'],
    '/js/app.js': ['application/javascript', 'text/javascript'],
    '/css/style.css': ['text/css'],
    '/icons/icon-192.png': ['image/png'],
}
for path, expected_types in tests.items():
    ok, resp = check(path, f'MIME: {path}')
    if ok:
        ct = resp.headers.get('Content-Type', '').split(';')[0].strip()
        if ct in expected_types:
            print(f'    [OK] Content-Type: {ct}')
        else:
            print(f'    [WARN] Content-Type: {ct} (期望: {expected_types[0]})')

print()
print('--- 诊断完成 ---')
print()
print('如果以上全部 PASS，则 PWA 技术基础没问题。')
print('Chrome on Android 安装失败最常见原因:')
print('  1. 需 HTTPS 而非 HTTP (Chrome 90+ 要求)')
print('  2. 手机和电脑不在同一 WiFi')
print('  3. 防火墙阻止了 8080 端口')
print()
print('如果始终无法安装 PWA，建议打包成 APK:')
print('  打开 apk-guide.html 查看图文教程')
print()
