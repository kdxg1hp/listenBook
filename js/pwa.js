/**
 * PWA 注册与安装提示
 */

const PWA = {
  _deferredPrompt: null,

  init() {
    // 注册 Service Worker
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js')
        .then(reg => {
          console.log('SW registered:', reg.scope);
        })
        .catch(err => {
          console.warn('SW registration failed:', err);
        });
    }

    // 监听安装提示事件
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this._deferredPrompt = e;
      this._showInstallBanner();
      this._showInstallPrompt();
    });

    // 监听安装成功
    window.addEventListener('appinstalled', () => {
      console.log('PWA installed');
      this._deferredPrompt = null;
      this._hideInstallBanner();
    });

    // 检测是否已安装（显示模式为 standalone）
    if (window.matchMedia('(display-mode: standalone)').matches) {
      console.log('Running in PWA mode');
    }
  },

  /**
   * 显示安装引导条
   */
  _showInstallBanner() {
    const wrapper = document.querySelector('.import-btn-wrapper');
    if (!wrapper) return;
    if (document.getElementById('installBanner')) return;

    const banner = document.createElement('div');
    banner.id = 'installBanner';
    banner.className = 'install-banner';
    banner.innerHTML = `
      <span>📲 安装「听书」到桌面，离线也能用</span>
      <button class="install-banner-btn" onclick="PWA.install()">安装</button>
      <button class="install-banner-close" onclick="PWA._hideInstallBanner()">✕</button>
    `;
    wrapper.parentNode.insertBefore(banner, wrapper);
  },

  /**
   * 隐藏安装引导条
   */
  _hideInstallBanner() {
    const banner = document.getElementById('installBanner');
    if (banner) banner.remove();
  },

  /**
   * 触发安装
   */
  async install() {
    if (!this._deferredPrompt) {
      App.showToast('请使用浏览器菜单"添加到主屏幕"', 3000);
      return;
    }
    this._deferredPrompt.prompt();
    const result = await this._deferredPrompt.userChoice;
    if (result.outcome === 'accepted') {
      App.showToast('✅ 安装成功', 2000);
    } else {
      App.showToast('已取消安装', 2000);
    }
    this._deferredPrompt = null;
    this._hideInstallBanner();
  },

  /**
   * 显示安装提示（头部按钮）
   */
  _showInstallPrompt() {
    const headerActions = document.querySelector('.header-actions');
    if (!headerActions) return;

    if (document.getElementById('installBtn')) return;

    const btn = document.createElement('button');
    btn.id = 'installBtn';
    btn.className = 'header-btn';
    btn.innerHTML = '📲';
    btn.title = '安装到桌面';
    btn.addEventListener('click', () => this.install());
    headerActions.appendChild(btn);
  },

  /**
   * 触发安装
   */
  async install() {
    if (!this._deferredPrompt) {
      App.showToast('请在浏览器菜单中添加到桌面', 3000);
      return;
    }

    this._deferredPrompt.prompt();
    const result = await this._deferredPrompt.userChoice;

    if (result.outcome === 'accepted') {
      App.showToast('✅ 安装成功', 2000);
    } else {
      App.showToast('已取消安装', 2000);
    }

    this._deferredPrompt = null;
    this._hideInstallBanner();
    // 移除安装按钮
    const btn = document.getElementById('installBtn');
    if (btn) btn.remove();
  }
};