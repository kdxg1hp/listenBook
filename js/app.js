/**
 * 主应用逻辑
 * 管理页面切换、UI更新、事件绑定
 */

const App = {
  _currentPage: 'bookshelf',
  _importInput: null,
  _currentSentenceText: '',

  async init() {
    // 初始化 TTS
    if (!TTS.init()) {
      this.showToast('当前浏览器不支持语音合成', 3000);
    }

    // 等待语音列表加载
    const trySetVoice = () => {
      const savedVoice = localStorage.getItem('listenbook_voice');
      if (savedVoice) {
        TTS.setVoiceByURI(savedVoice);
      } else {
        TTS.setVoice('zh-CN');
      }
    };
    window.speechSynthesis.onvoiceschanged = () => {
      trySetVoice();
    };
    // 立即尝试设置语音
    setTimeout(() => trySetVoice(), 500);

    // 初始化 PWA
    PWA.init();

    // 创建隐藏的文件输入
    this._createImportInput();

    // 绑定事件
    this._bindEvents();

    // 加载书架
    await this._loadBookshelf();

    // 自动续播：如果上次有在播放的书籍且未读完，自动恢复并播放
    const books = await Storage.getBooks();
    if (books.length > 0) {
      const lastBook = books[0];
      if (lastBook.currentChapterIndex !== undefined && (lastBook.progress || 0) < 1) {
        Player.loadBook(lastBook);
        this.showPlayer(lastBook.id);
        this.updatePlayerUI();
        // 自动续播
        setTimeout(() => {
          Player.play();
          this.updatePlayerUI();
          this.showToast('继续播放');
        }, 300);
      } else if (lastBook.currentChapterIndex !== undefined) {
        Player.loadBook(lastBook);
        this.showPlayer(lastBook.id);
        this.updatePlayerUI();
      }
    }
  },

  /**
   * 句子切换回调（被 Player 调用）
   */
  onSentenceChange(index, text) {
    this._currentSentenceText = text;
    this._highlightCurrentSentence(index, text);
  },

  /**
   * 高亮当前朗读的句子
   */
  _highlightCurrentSentence(index, text) {
    const container = document.getElementById('sentenceDisplay');
    if (!container) return;

    const sentenceItems = container.querySelectorAll('.sentence-item');
    if (sentenceItems.length > 0 && sentenceItems[index]) {
      // 滚动到当前句子
      sentenceItems[index].scrollIntoView({ block: 'center', behavior: 'smooth' });
      // 高亮
      sentenceItems.forEach((el, i) => {
        el.classList.toggle('active', i === index);
      });
    }
  },

  /**
   * 创建隐藏文件输入
   */
  _createImportInput() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.txt,.text,.md,.csv,.json,.xml,.html,.htm';
    input.style.display = 'none';
    input.multiple = true;
    input.addEventListener('change', (e) => this._handleFileImport(e));
    document.body.appendChild(input);
    this._importInput = input;
  },

  /**
   * 打开文件选择器
   */
  openImportPicker() {
    this._importInput.value = '';
    this._importInput.click();
  },

  /**
   * 处理文件导入
   */
  async _handleFileImport(event) {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    this.showToast('正在导入...');

    for (const file of files) {
      try {
        const text = await Parser.readFileAsText(file);
        const title = Parser.extractTitle(file.name);
        const chapters = Parser.splitChapters(text);

        const book = {
          id: Storage.generateId(),
          title,
          fileName: file.name,
          fileSize: file.size,
          chapters,
          totalChars: Parser.countChars(text),
          chapterCount: chapters.length,
          currentChapterIndex: 0,
          currentCharIndex: 0,
          progress: 0,
          rate: 1.0
        };

        await Storage.addBook(book);
        this.showToast(`✅ 导入成功: ${title}`);
      } catch (err) {
        console.error('Import error:', err);
        this.showToast(`❌ 导入失败: ${file.name}`, 3000);
      }
    }

    await this._loadBookshelf();
  },

  /**
   * 加载书架
   */
  async _loadBookshelf() {
    const container = document.getElementById('bookshelfList');
    const empty = document.getElementById('bookshelfEmpty');

    const books = await Storage.getBooks();

    if (books.length === 0) {
      container.innerHTML = '';
      empty.style.display = 'flex';
      return;
    }

    empty.style.display = 'none';
    container.innerHTML = books.map(book => this._renderBookCard(book)).join('');
  },

  /**
   * 渲染书籍卡片
   */
  _renderBookCard(book) {
    const chars = book.totalChars || 0;
    const sizeStr = chars > 100000 ? `${(chars / 10000).toFixed(1)}万字` :
                    chars > 10000 ? `${(chars / 10000).toFixed(2)}万字` :
                    `${chars}字`;
    const progress = Math.round((book.progress || 0) * 100);
    const chapterInfo = book.currentChapterIndex !== undefined ?
      `第${book.currentChapterIndex + 1}章 / 共${book.chapterCount}章` :
      `共${book.chapterCount}章`;

    return `
      <div class="book-card" data-id="${book.id}" onclick="App.showPlayer('${book.id}')">
        <div class="book-card-icon">📖</div>
        <div class="book-card-info">
          <div class="book-card-title">${this._escapeHtml(book.title)}</div>
          <div class="book-card-meta">${chapterInfo} · ${sizeStr}</div>
          <div class="book-card-progress">
            <div class="book-card-progress-bar" style="width:${progress}%"></div>
          </div>
        </div>
        <button class="book-card-delete" onclick="event.stopPropagation(); App.deleteBook('${book.id}')">✕</button>
      </div>
    `;
  },

  /**
   * 显示播放页面
   */
  async showPlayer(bookId) {
    const book = await Storage.getBook(bookId);
    if (!book) {
      this.showToast('书籍不存在');
      return;
    }

    Player.loadBook(book);

    // 切换页面
    document.getElementById('bookshelfPage').classList.remove('active');
    document.getElementById('playerPage').classList.add('active');
    this._currentPage = 'player';

    this.updatePlayerUI();
  },

  /**
   * 返回书架
   */
  showBookshelf() {
    TTS.stop();
    Player.stop();

    document.getElementById('playerPage').classList.remove('active');
    document.getElementById('bookshelfPage').classList.add('active');
    this._currentPage = 'bookshelf';

    this._loadBookshelf();
  },

  /**
   * 更新播放器UI
   */
  updatePlayerUI() {
    const state = Player.getState();
    const book = state.book;
    if (!book) return;

    const chapters = book.chapters || [];
    const chapter = chapters[state.chapterIndex];

    // 标题
    document.getElementById('playerTitle').textContent = book.title;
    document.getElementById('playerChapter').textContent = chapter ?
      chapter.title : '';
    document.getElementById('playerPosition').textContent =
      `第${state.chapterIndex + 1}章 / 共${chapters.length}章`;

    // 播放按钮
    const playBtn = document.getElementById('playBtn');
    if (state.isPlaying) {
      playBtn.innerHTML = '⏸';
    } else {
      playBtn.innerHTML = '▶';
    }

    // 倍速显示
    document.getElementById('rateBtnLabel').textContent = `${state.rate}x`;

    // 进度条
    this._updateProgressBar();

    // 渲染句子显示区
    this._renderSentenceDisplay();
  },

  /**
   * 渲染句子显示区
   */
  _renderSentenceDisplay() {
    const state = Player.getState();
    const book = state.book;
    if (!book) return;
    const chapters = book.chapters || [];
    const chapter = chapters[state.chapterIndex];
    if (!chapter) return;

    const container = document.getElementById('sentenceDisplay');
    if (!container) return;

    // 只在章节变化时重新渲染（优化性能）
    const chapterKey = `${book.id}_${state.chapterIndex}`;
    if (container.dataset.chapterKey === chapterKey) return;
    container.dataset.chapterKey = chapterKey;

    const sentences = Parser.splitIntoSentences(chapter.content);
    container.innerHTML = sentences.map((s, i) =>
      `<div class="sentence-item ${i === state.sentenceIndex ? 'active' : ''}"
            data-index="${i}"
            onclick="App._onSentenceClick(${i})">${this._escapeHtml(s)}</div>`
    ).join('');
  },

  /**
   * 点击句子跳转播放
   */
  _onSentenceClick(index) {
    const state = Player.getState();
    if (!state.book) return;

    // 更新句子索引
    const container = document.getElementById('sentenceDisplay');
    if (container) {
      container.querySelectorAll('.sentence-item').forEach((el, i) => {
        el.classList.toggle('active', i === index);
      });
    }

    TTS.stop();
    const sentences = Parser.splitIntoSentences(
      state.book.chapters[state.chapterIndex].content
    );
    Player._sentences = sentences;
    Player._currentSentenceIndex = index;
    Player.play();
  },

  /**
   * 更新进度条（基于句子）
   */
  _updateProgressBar() {
    const state = Player.getState();
    const book = state.book;
    if (!book || !book.chapters) return;

    const totalChars = book.chapters.reduce((s, ch) => s + ch.content.length, 0);
    if (totalChars === 0) return;

    let charsBefore = 0;
    for (let i = 0; i < state.chapterIndex; i++) {
      charsBefore += book.chapters[i].content.length;
    }
    // 基于句子计算当前字符位置
    const sentences = book.chapters[state.chapterIndex] ?
      Parser.splitIntoSentences(book.chapters[state.chapterIndex].content) : [];
    let sentenceChars = 0;
    for (let i = 0; i < state.sentenceIndex && i < sentences.length; i++) {
      sentenceChars += sentences[i].length;
    }
    const currentTotal = charsBefore + sentenceChars;
    const progress = currentTotal / totalChars;

    const progressBar = document.getElementById('progressBar');
    progressBar.value = progress;
    progressBar.style.background = `linear-gradient(to right, var(--accent) ${progress * 100}%, var(--bg-input) ${progress * 100}%)`;

    const percentEl = document.getElementById('progressPercent');
    if (percentEl) {
      percentEl.textContent = `${Math.round(progress * 100)}%`;
    }
  },

  /**
   * 播放/暂停切换
   */
  togglePlay() {
    const state = Player.getState();
    if (!state.book) {
      this.showToast('请先选择书籍');
      return;
    }

    if (state.isPlaying) {
      Player.togglePause();
    } else if (state.isPaused) {
      Player.togglePause();
    } else {
      Player.play();
    }

    this.updatePlayerUI();
  },

  /**
   * 播放（暴露给HTML onclick）
   */
  async playBook(bookId) {
    const book = await Storage.getBook(bookId);
    if (!book) return;
    Player.loadBook(book);
    Player.play();
    this.updatePlayerUI();
  },

  /**
   * 删除书籍（移动端友好）
   */
  async deleteBook(bookId) {
    // 使用自定义确认弹窗替代 confirm（移动端更友好）
    const toast = document.getElementById('toast');
    toast.textContent = '👆 点击再次确认删除';
    toast.classList.add('show', 'toast-warning');
    toast.dataset.pendingDelete = bookId;

    // 3秒内再次点击 toast 确认删除
    clearTimeout(this._deleteConfirmTimer);
    this._deleteConfirmTimer = setTimeout(() => {
      toast.classList.remove('show', 'toast-warning');
      delete toast.dataset.pendingDelete;
    }, 3000);
  },

  /**
   * 处理 Toast 点击（删除确认）
   */
  async _handleToastClick() {
    const toast = document.getElementById('toast');
    const bookId = toast.dataset.pendingDelete;
    if (!bookId) return;

    clearTimeout(this._deleteConfirmTimer);
    toast.classList.remove('show', 'toast-warning');
    delete toast.dataset.pendingDelete;

    await Storage.deleteBook(bookId);
    await this._loadBookshelf();
    this.showToast('已删除');
  },

  /**
   * 显示底部弹出面板
   */
  showSheet(sheetId) {
    document.getElementById('sheetOverlay').classList.add('show');
    document.getElementById(sheetId).classList.add('show');
  },

  /**
   * 隐藏底部面板
   */
  hideSheet() {
    document.getElementById('sheetOverlay').classList.remove('show');
    document.querySelectorAll('.sheet').forEach(s => s.classList.remove('show'));
  },

  /**
   * 设置倍速
   */
  setRate(rate) {
    Player.setRate(rate);
    this.hideSheet();
    this.updatePlayerUI();
    this.showToast(`倍速: ${rate}x`);
  },

  /**
   * 打开倍速选择面板
   */
  openRateSheet() {
    const state = Player.getState();
    const currentRate = state.rate;
    const items = document.querySelectorAll('#rateSheet .sheet-item');
    items.forEach(item => {
      const val = parseFloat(item.dataset.value);
      item.classList.toggle('active', val === currentRate);
    });
    this.showSheet('rateSheet');
  },

  /**
   * 打开语音选择面板
   */
  openVoiceSheet() {
    const voices = TTS.getVoices().filter(v => v.lang.startsWith('zh'));
    if (voices.length === 0) {
      this.showToast('没有可用的中文语音', 2000);
      return;
    }

    const currentVoice = TTS.getCurrentVoice();
    const list = document.getElementById('voiceList');
    if (!list) return;

    list.innerHTML = voices.map(v => {
      const label = `${v.name} (${v.lang})`;
      const isActive = currentVoice && v.voiceURI === currentVoice.voiceURI;
      return `
        <li class="sheet-item ${isActive ? 'active' : ''}" data-voice="${v.voiceURI}" onclick="App.selectVoice('${v.voiceURI}')">
          <span class="sheet-item-label">${label}</span>
          <span class="sheet-item-check">✓</span>
        </li>
      `;
    }).join('');

    this.showSheet('voiceSheet');
  },

  /**
   * 选择语音
   */
  selectVoice(voiceURI) {
    Player.setVoice(voiceURI);
    localStorage.setItem('listenbook_voice', voiceURI);
    this.hideSheet();
    this.showToast('语音已切换', 1500);
  },

  /**
   * 打开章节选择面板
   */
  openChapterSheet() {
    const state = Player.getState();
    const book = state.book;
    if (!book || !book.chapters) return;

    const list = document.getElementById('chapterList');
    list.innerHTML = book.chapters.map((ch, i) => `
      <div class="sheet-chapter-item ${i === state.chapterIndex ? 'current' : ''}"
           onclick="App.seekChapter(${i})">
        ${this._escapeHtml(ch.title)}
      </div>
    `).join('');

    this.showSheet('chapterSheet');
  },

  /**
   * 跳转章节
   */
  seekChapter(index) {
    Player.seekChapter(index);
    this.hideSheet();
    this.updatePlayerUI();
  },

  /**
   * 打开定时面板
   */
  openTimerSheet() {
    this.showSheet('timerSheet');
  },

  /**
   * 设置定时
   */
  setTimer(minutes) {
    if (minutes === 0) {
      Player.cancelTimer();
      document.getElementById('timerCtrl').classList.remove('active');
      document.getElementById('timerCtrl').querySelector('.extra-btn-label').textContent = '定时';
    } else {
      Player.startTimer(minutes);
    }
    this.hideSheet();
    this.showToast(minutes > 0 ? `定时关闭: ${minutes}分钟` : '定时已取消');
  },

  /**
   * Toast 提示
   */
  showToast(message, duration = 2000) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      toast.classList.remove('show');
    }, duration);
  },

  /**
   * HTML转义
   */
  _escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  },

  /**
   * 绑定全局事件
   */
  _bindEvents() {
    // 进度条拖动
    const progressBar = document.getElementById('progressBar');
    progressBar.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      progressBar.style.background = `linear-gradient(to right, var(--accent) ${val * 100}%, var(--bg-input) ${val * 100}%)`;
    });
    progressBar.addEventListener('change', (e) => {
      Player.seekProgress(parseFloat(e.target.value));
    });

    // 键盘快捷键
    document.addEventListener('keydown', (e) => {
      if (this._currentPage !== 'player') return;
      switch (e.code) {
        case 'Space':
          e.preventDefault();
          this.togglePlay();
          break;
        case 'ArrowLeft':
          Player.backward();
          break;
        case 'ArrowRight':
          Player.forward();
          break;
        case 'ArrowUp':
          Player.prevChapter();
          this.updatePlayerUI();
          break;
        case 'ArrowDown':
          Player.nextChapter();
          this.updatePlayerUI();
          break;
      }
    });

    // 打开导入
    document.getElementById('importBtn').addEventListener('click', () => this.openImportPicker());

    // 返回书架
    document.getElementById('backBtn').addEventListener('click', () => this.showBookshelf());

    // 播放控制
    document.getElementById('playBtn').addEventListener('click', () => this.togglePlay());
    document.getElementById('prevBtn').addEventListener('click', () => {
      Player.prevChapter();
      this.updatePlayerUI();
    });
    document.getElementById('nextBtn').addEventListener('click', () => {
      Player.nextChapter();
      this.updatePlayerUI();
    });
    document.getElementById('backwardBtn').addEventListener('click', () => Player.backward());
    document.getElementById('forwardBtn').addEventListener('click', () => Player.forward());

    // 额外功能按钮
    document.getElementById('rateCtrl').addEventListener('click', () => this.openRateSheet());
    document.getElementById('chapterCtrl').addEventListener('click', () => this.openChapterSheet());
    document.getElementById('timerCtrl').addEventListener('click', () => this.openTimerSheet());

    // 语音选择按钮（如果存在）
    const voiceCtrl = document.getElementById('voiceCtrl');
    if (voiceCtrl) {
      voiceCtrl.addEventListener('click', () => this.openVoiceSheet());
    }

    // 面板遮罩关闭
    document.getElementById('sheetOverlay').addEventListener('click', () => this.hideSheet());

    // Toast 点击（删除确认）
    document.getElementById('toast').addEventListener('click', () => this._handleToastClick());

    // 添加 Sheet 触摸拖动关闭
    this._initSheetDrag();
  },

  /**
   * 初始化 Sheet 触摸拖动关闭手势
   */
  _initSheetDrag() {
    const sheets = document.querySelectorAll('.sheet');
    let startY = 0;
    let currentY = 0;
    let isDragging = false;
    let sheetEl = null;

    const onTouchStart = (e) => {
      sheetEl = e.currentTarget;
      // 只有从 handle 区域或顶部开始拖动才触发
      const rect = sheetEl.getBoundingClientRect();
      const touchY = e.touches[0].clientY;
      if (touchY < rect.top + 60) {
        startY = touchY;
        currentY = touchY;
        isDragging = true;
        sheetEl.style.transition = 'none';
      }
    };

    const onTouchMove = (e) => {
      if (!isDragging || !sheetEl) return;
      currentY = e.touches[0].clientY;
      const diff = currentY - startY;
      if (diff > 0) {
        sheetEl.style.transform = `translateY(${diff}px)`;
      }
    };

    const onTouchEnd = () => {
      if (!isDragging || !sheetEl) return;
      isDragging = false;
      sheetEl.style.transition = 'transform 0.3s ease';

      const diff = currentY - startY;
      if (diff > 80) {
        // 拖动距离超过阈值，关闭
        this.hideSheet();
      } else {
        // 恢复原位
        sheetEl.style.transform = '';
      }
      sheetEl = null;
    };

    sheets.forEach(sheet => {
      sheet.addEventListener('touchstart', onTouchStart, { passive: true });
      sheet.addEventListener('touchmove', onTouchMove, { passive: true });
      sheet.addEventListener('touchend', onTouchEnd, { passive: true });
    });
  }
};

// 页面加载后初始化
document.addEventListener('DOMContentLoaded', () => App.init());