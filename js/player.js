/**
 * 播放器控制器
 * 管理播放/暂停、倍速、定时、章节切换等
 * 基于分句朗读模式，支持 Media Session 和 Screen Wake Lock
 */

const Player = {
  _currentBook: null,
  _currentChapterIndex: 0,
  _currentSentenceIndex: 0,
  _sentences: [],
  _timer: null,
  _timerDuration: 0,
  _timerRemaining: 0,
  _isAutoNext: true,
  _isPausedByTimer: false,
  _wakeLock: null,
  _saveTimer: null,
  _batchSaveTimer: null,

  /**
   * 加载书籍
   */
  loadBook(book) {
    this._currentBook = book;
    this._currentChapterIndex = book.currentChapterIndex || 0;
    this._currentSentenceIndex = 0;

    // 恢复倍速设置
    if (book.rate) {
      TTS.setRate(book.rate);
    }
    // 准备当前章节的句子列表
    this._prepareSentences();
  },

  /**
   * 准备当前章节的句子列表
   */
  _prepareSentences() {
    if (!this._currentBook) return;
    const chapters = this._currentBook.chapters;
    if (!chapters || chapters.length === 0) return;
    const chapter = chapters[this._currentChapterIndex];
    if (!chapter) return;
    this._sentences = Parser.splitIntoSentences(chapter.content);

    // 如果之前有保存的 charIndex，计算对应的句子索引
    if (this._currentBook.currentCharIndex > 0 && this._sentences.length > 0) {
      this._currentSentenceIndex = this._calcSentenceIndexAtChar(this._currentBook.currentCharIndex);
    } else {
      this._currentSentenceIndex = 0;
    }
  },

  /**
   * 根据字符位置计算句子索引
   */
  _calcSentenceIndexAtChar(charPos) {
    let accumulated = 0;
    for (let i = 0; i < this._sentences.length; i++) {
      accumulated += this._sentences[i].length;
      if (accumulated > charPos) return i;
    }
    return 0;
  },

  /**
   * 根据字符位置计算在当前章节中的位置
   */
  _calcCharPosAtSentence(sentenceIndex) {
    let pos = 0;
    for (let i = 0; i < sentenceIndex && i < this._sentences.length; i++) {
      pos += this._sentences[i].length;
    }
    return pos;
  },

  /**
   * 开始播放
   */
  play() {
    if (!this._currentBook) return;

    const chapters = this._currentBook.chapters;
    if (!chapters || chapters.length === 0) return;

    const chapter = chapters[this._currentChapterIndex];
    if (!chapter) return;

    // 准备句子列表
    this._prepareSentences();
    if (this._sentences.length === 0) return;

    this._isPausedByTimer = false;
    this._acquireWakeLock();

    TTS.speakSentences(this._sentences, {
      onSentenceStart: (index, text) => {
        this._currentSentenceIndex = index;
        this._updateMediaSession();
        // 通知 App 高亮当前句子
        if (App.onSentenceChange) {
          App.onSentenceChange(index, text);
        }
      },
      onSentenceEnd: (index) => {
        this._updateProgress();
      },
      onComplete: () => {
        this._onChapterEnd();
      },
      onError: (err) => {
        console.error('TTS Error:', err);
      }
    }, this._currentSentenceIndex);

    // 更新 Media Session
    this._updateMediaSession();
  },

  /**
   * 暂停/恢复
   */
  togglePause() {
    if (TTS.isPaused()) {
      TTS.resume();
      this._acquireWakeLock();
      this._updateMediaSession();
      return 'playing';
    } else if (TTS.isSpeaking()) {
      TTS.pause();
      this._releaseWakeLock();
      this._updateMediaSession();
      return 'paused';
    }
    return 'stopped';
  },

  /**
   * 停止
   */
  stop() {
    TTS.stop();
    this._releaseWakeLock();
    this._saveProgressLater();
  },

  /**
   * 上一章
   */
  prevChapter() {
    if (this._currentChapterIndex > 0) {
      this._currentChapterIndex--;
      this._currentSentenceIndex = 0;
      TTS.stop();
      this.play();
      return this._currentChapterIndex;
    }
    return -1;
  },

  /**
   * 下一章
   */
  nextChapter() {
    const chapters = this._currentBook?.chapters || [];
    if (this._currentChapterIndex < chapters.length - 1) {
      this._currentChapterIndex++;
      this._currentSentenceIndex = 0;
      TTS.stop();
      this.play();
      return this._currentChapterIndex;
    }
    return -1;
  },

  /**
   * 跳转到指定章节
   */
  seekChapter(index) {
    const chapters = this._currentBook?.chapters || [];
    if (index >= 0 && index < chapters.length) {
      this._currentChapterIndex = index;
      this._currentSentenceIndex = 0;
      TTS.stop();
      this.play();
      return true;
    }
    return false;
  },

  /**
   * 拖动进度条
   */
  seekProgress(percent) {
    if (!this._currentBook) return;
    const chapters = this._currentBook.chapters;
    if (!chapters || chapters.length === 0) return;

    const totalChars = chapters.reduce((sum, ch) => sum + ch.content.length, 0);
    const targetChar = Math.floor(totalChars * percent);
    let accumulated = 0;

    for (let i = 0; i < chapters.length; i++) {
      if (accumulated + chapters[i].content.length > targetChar) {
        this._currentChapterIndex = i;
        this._currentSentenceIndex = 0;
        // 计算章节内的字符位置，映射到句子
        const chapterCharPos = targetChar - accumulated;
        this._prepareSentences();
        this._currentSentenceIndex = this._calcSentenceIndexAtChar(chapterCharPos);
        break;
      }
      accumulated += chapters[i].content.length;
    }

    TTS.stop();
    this.play();
  },

  /**
   * 快进15秒
   */
  forward() {
    this._skipSentences(3);
  },

  /**
   * 快退15秒
   */
  backward() {
    this._skipSentences(-3);
  },

  /**
   * 按句子跳跃
   */
  _skipSentences(count) {
    if (!this._currentBook || this._sentences.length === 0) return;

    let newIndex = this._currentSentenceIndex + count;
    newIndex = Math.max(0, Math.min(newIndex, this._sentences.length - 1));

    if (newIndex === this._currentSentenceIndex && count !== 0) {
      // 越界时切换章节
      if (count > 0) {
        this.nextChapter();
      } else {
        this.prevChapter();
      }
      return;
    }

    this._currentSentenceIndex = newIndex;
    TTS.stop();
    this.play();
  },

  /**
   * 设置倍速
   */
  setRate(rate) {
    TTS.setRate(rate);
    if (this._currentBook) {
      Storage.updatePlaySettings(this._currentBook.id, { rate });
    }
  },

  /**
   * 设置语音
   */
  setVoice(voiceURI) {
    if (voiceURI) {
      TTS.setVoiceByURI(voiceURI);
      if (this._currentBook) {
        Storage.updatePlaySettings(this._currentBook.id, { voiceURI });
      }
    }
  },

  /**
   * 开始定时关闭
   */
  startTimer(minutes) {
    this.cancelTimer();
    this._timerDuration = minutes;
    this._timerRemaining = minutes * 60;

    this._timer = setInterval(() => {
      this._timerRemaining--;
      if (this._timerRemaining <= 0) {
        this._onTimerEnd();
      }
      this._updateTimerDisplay();
    }, 1000);
  },

  /**
   * 取消定时
   */
  cancelTimer() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
    this._timerDuration = 0;
    this._timerRemaining = 0;
  },

  /**
   * 定时结束回调
   */
  _onTimerEnd() {
    TTS.pause();
    this._isPausedByTimer = true;
    this.cancelTimer();
    this._releaseWakeLock();
    App.showToast('定时关闭已生效');
  },

  /**
   * 更新定时显示
   */
  _updateTimerDisplay() {
    const remaining = this._timerRemaining;
    if (remaining > 0) {
      const mins = Math.floor(remaining / 60);
      const secs = remaining % 60;
      const timerEl = document.getElementById('timerCtrl');
      if (timerEl) {
        timerEl.classList.add('active');
        timerEl.querySelector('.extra-btn-label').textContent = `${mins}:${String(secs).padStart(2, '0')}`;
      }
    }
  },

  /**
   * 章节结束自动下一章
   */
  _onChapterEnd() {
    if (!this._isAutoNext) return;

    const chapters = this._currentBook?.chapters || [];
    if (this._currentChapterIndex < chapters.length - 1) {
      this._currentChapterIndex++;
      this._currentSentenceIndex = 0;
      this._sentences = [];
      this._saveProgress();
      this.play();
      App.updatePlayerUI();
    } else {
      // 整本书读完
      this._saveProgress();
      this._releaseWakeLock();
      App.showToast('全本朗读完成 🎉');
      App.updatePlayerUI();
    }
  },

  /**
   * 保存进度（带防抖）
   */
  _saveProgressLater() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this._saveProgress(), 1000);
  },

  /**
   * 保存进度
   */
  _saveProgress() {
    if (!this._currentBook) return;
    const chapters = this._currentBook.chapters || [];
    const totalChars = chapters.reduce((sum, ch) => sum + ch.content.length, 0);
    let charsBefore = 0;
    for (let i = 0; i < this._currentChapterIndex; i++) {
      charsBefore += chapters[i].content.length;
    }
    const currentCharPos = charsBefore + this._calcCharPosAtSentence(this._currentSentenceIndex);
    const totalProgress = totalChars > 0 ? currentCharPos / totalChars : 0;

    Storage.updateProgress(
      this._currentBook.id,
      this._currentChapterIndex,
      currentCharPos,
      totalProgress
    );
  },

  /**
   * 更新进度（句子结束时调用，批量保存）
   */
  _updateProgress() {
    clearTimeout(this._batchSaveTimer);
    this._batchSaveTimer = setTimeout(() => this._saveProgress(), 10000);
  },

  /**
   * 获取当前播放状态
   */
  getState() {
    const ttsState = TTS.getState();
    const currentSentence = this._sentences[this._currentSentenceIndex] || '';
    return {
      book: this._currentBook,
      chapterIndex: this._currentChapterIndex,
      sentenceIndex: this._currentSentenceIndex,
      currentSentence,
      isPlaying: ttsState.isSpeaking && !ttsState.isPaused,
      isPaused: ttsState.isPaused || this._isPausedByTimer,
      rate: ttsState.rate,
      timerRemaining: this._timerRemaining,
      timerDuration: this._timerDuration
    };
  },

  // ============ Screen Wake Lock ============

  /**
   * 获取屏幕常亮锁
   */
  async _acquireWakeLock() {
    if (!navigator.wakeLock) return;
    try {
      if (this._wakeLock) return;
      this._wakeLock = await navigator.wakeLock.request('screen');
      this._wakeLock.addEventListener('release', () => {
        this._wakeLock = null;
      });
    } catch (err) {
      console.warn('Wake Lock 获取失败:', err);
    }
  },

  /**
   * 释放屏幕常亮锁
   */
  _releaseWakeLock() {
    if (this._wakeLock) {
      try {
        this._wakeLock.release();
      } catch (e) { /* ignore */ }
      this._wakeLock = null;
    }
  },

  // ============ Media Session API ============

  /**
   * 更新 Media Session 信息
   */
  _updateMediaSession() {
    if (!navigator.mediaSession) return;

    const book = this._currentBook;
    if (!book) return;
    const chapters = book.chapters || [];
    const chapter = chapters[this._currentChapterIndex];

    navigator.mediaSession.metadata = new MediaMetadata({
      title: chapter ? chapter.title : '听书',
      artist: book.title,
      album: '听书'
    });

    navigator.mediaSession.playbackState = TTS.isSpeaking() && !TTS.isPaused() ? 'playing' : 'paused';

    // 绑定 action handlers（只绑一次）
    if (!this._mediaSessionBound) {
      this._mediaSessionBound = true;

      const handlers = {
        play: () => {
          if (TTS.isPaused()) {
            TTS.resume();
            this._acquireWakeLock();
          } else if (!TTS.isSpeaking()) {
            this.play();
          }
          App.updatePlayerUI();
        },
        pause: () => {
          TTS.pause();
          this._releaseWakeLock();
          App.updatePlayerUI();
        },
        seekforward: () => this.forward(),
        seekbackward: () => this.backward(),
        previoustrack: () => {
          this.prevChapter();
          App.updatePlayerUI();
        },
        nexttrack: () => {
          this.nextChapter();
          App.updatePlayerUI();
        }
      };

      for (const [action, handler] of Object.entries(handlers)) {
        try {
          navigator.mediaSession.setActionHandler(action, handler);
        } catch (e) { /* ignore */ }
      }
    }
  }
};