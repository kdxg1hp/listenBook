/**
 * TTS 朗读引擎
 * 基于 Web Speech API 实现
 * 采用分句朗读策略，精确跟踪进度
 */

const TTS = {
  _synth: null,
  _utterance: null,
  _isPaused: false,
  _isSpeaking: false,
  _sentences: [],
  _sentenceIndex: 0,
  _startSentenceIndex: 0,
  _onSentenceStart: null,
  _onSentenceEnd: null,
  _onComplete: null,
  _onError: null,
  _rate: 1.0,
  _pitch: 1.0,
  _volume: 1.0,
  _voice: null,
  _voiceLang: 'zh-CN',
  _restartTimer: null,
  _speakingStopped: false,

  init() {
    if (!window.speechSynthesis) {
      console.error('当前浏览器不支持TTS');
      return false;
    }
    this._synth = window.speechSynthesis;
    // 某些浏览器（尤其 iOS）在持续朗读后会自动停止，
    // 通过 voiceschanged 事件确保语音加载完成
    if (this._synth.onvoiceschanged === undefined) {
      // 部分浏览器不支持此事件，尝试主动加载
      this._synth.getVoices();
    }
    return true;
  },

  /**
   * 获取可用中文语音
   */
  getChineseVoice() {
    const voices = this._synth.getVoices();
    return voices.find(v => v.lang.startsWith('zh')) || null;
  },

  /**
   * 设置语音
   */
  setVoice(lang) {
    this._voiceLang = lang || 'zh-CN';
    const voices = this._synth.getVoices();
    this._voice = voices.find(v => v.lang.startsWith(lang)) || this.getChineseVoice() || voices[0];
  },

  /**
   * 设置精确的语音对象
   */
  setVoiceByURI(voiceURI) {
    const voices = this._synth.getVoices();
    this._voice = voices.find(v => v.voiceURI === voiceURI) || null;
    if (this._voice) {
      this._voiceLang = this._voice.lang;
    }
  },

  /**
   * 设置朗读速度
   */
  setRate(rate) {
    this._rate = Math.max(0.1, Math.min(10, rate));
  },

  /**
   * 设置音调
   */
  setPitch(pitch) {
    this._pitch = Math.max(0, Math.min(2, pitch));
  },

  /**
   * 分句朗读
   * @param {string[]} sentences - 句子列表
   * @param {object} callbacks
   * @param {number} startIndex - 起始句子索引
   */
  speakSentences(sentences, callbacks = {}, startIndex = 0) {
    if (!this._synth && !this.init()) return;

    this.stop();

    if (!sentences || sentences.length === 0) {
      if (callbacks.onComplete) callbacks.onComplete();
      return;
    }

    this._sentences = sentences;
    this._sentenceIndex = startIndex;
    this._startSentenceIndex = startIndex;
    this._onSentenceStart = callbacks.onSentenceStart || (() => {});
    this._onSentenceEnd = callbacks.onSentenceEnd || (() => {});
    this._onComplete = callbacks.onComplete || (() => {});
    this._onError = callbacks.onError || (() => {});
    this._speakingStopped = false;

    this._speakCurrentSentence();
  },

  /**
   * 朗读当前句子
   */
  _speakCurrentSentence() {
    if (this._speakingStopped) return;
    if (this._sentenceIndex >= this._sentences.length) {
      this._isSpeaking = false;
      this._isPaused = false;
      this._onComplete();
      return;
    }

    const text = this._sentences[this._sentenceIndex];
    if (!text || !text.trim()) {
      // 空句子直接跳过
      this._onSentenceEnd(this._sentenceIndex);
      this._sentenceIndex++;
      this._speakCurrentSentence();
      return;
    }

    // 读取前通知
    this._onSentenceStart(this._sentenceIndex, text);

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = this._rate;
    utterance.pitch = this._pitch;
    utterance.volume = this._volume;

    if (this._voice) {
      utterance.voice = this._voice;
    } else {
      utterance.lang = 'zh-CN';
    }

    this._utterance = utterance;
    this._isSpeaking = true;
    this._isPaused = false;

    utterance.onend = () => {
      if (this._speakingStopped) return;
      this._onSentenceEnd(this._sentenceIndex);
      this._sentenceIndex++;
      // iOS Safari 有时连续朗读几秒钟后自动停止，这个定时器确保继续
      this._scheduleNextSentence();
    };

    utterance.onerror = (event) => {
      if (this._speakingStopped) return;
      if (event.error === 'interrupted' || event.error === 'canceled') return;
      // 出错时尝试跳过当前句
      console.warn('TTS sentence error:', event.error, 'skipping sentence', this._sentenceIndex);
      this._onSentenceEnd(this._sentenceIndex);
      this._sentenceIndex++;
      this._scheduleNextSentence();
    };

    this._synth.speak(utterance);
  },

  /**
   * 安排下一句朗读（处理 iOS 朗读暂停问题）
   */
  _scheduleNextSentence() {
    if (this._speakingStopped) return;
    clearTimeout(this._restartTimer);
    this._restartTimer = setTimeout(() => {
      if (this._speakingStopped) return;
      this._speakCurrentSentence();
    }, 50);
  },

  /**
   * 暂停
   */
  pause() {
    if (this._synth && this._isSpeaking && !this._isPaused) {
      this._synth.pause();
      this._isPaused = true;
    }
  },

  /**
   * 恢复
   */
  resume() {
    if (this._synth && this._isPaused) {
      this._synth.resume();
      this._isPaused = false;
    } else if (!this._isSpeaking && !this._isPaused && this._sentences.length > 0) {
      // 如果已停止但还有句子未读完，重新开始
      if (this._sentenceIndex < this._sentences.length) {
        this._speakCurrentSentence();
      }
    }
  },

  /**
   * 停止
   */
  stop() {
    this._speakingStopped = true;
    clearTimeout(this._restartTimer);
    if (this._synth) {
      this._synth.cancel();
    }
    this._isSpeaking = false;
    this._isPaused = false;
    this._utterance = null;
  },

  /**
   * 获取当前朗读状态
   */
  getState() {
    return {
      isSpeaking: this._isSpeaking,
      isPaused: this._isPaused,
      sentenceIndex: this._sentenceIndex,
      totalSentences: this._sentences.length,
      rate: this._rate,
      voice: this._voice ? this._voice.voiceURI : null
    };
  },

  /**
   * 是否在说话
   */
  isSpeaking() {
    return this._isSpeaking;
  },

  /**
   * 是否暂停
   */
  isPaused() {
    return this._isPaused;
  },

  /**
   * 获取所有可用语音列表
   */
  getVoices() {
    if (!this._synth) return [];
    return this._synth.getVoices();
  },

  /**
   * 获取当前语音信息
   */
  getCurrentVoice() {
    return this._voice;
  }
};