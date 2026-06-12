/**
 * TXT 文件解析器
 * 支持自动检测编码、按章节分割
 */

const Parser = {
  // 中文数字映射
  _cnNums: '零一二三四五六七八九十百千万亿',

  /**
   * 检测文件编码（通过 BOM 或内容分析）
   */
  detectEncoding(buffer) {
    // UTF-8 BOM
    if (buffer[0] === 0xEF && buffer[1] === 0xBB && buffer[2] === 0xBF) {
      return 'utf-8';
    }
    // UTF-16 LE BOM
    if (buffer[0] === 0xFF && buffer[1] === 0xFE) {
      return 'utf-16le';
    }
    // UTF-16 BE BOM
    if (buffer[0] === 0xFE && buffer[1] === 0xFF) {
      return 'utf-16be';
    }
    // 默认 UTF-8
    return 'utf-8';
  },

  /**
   * 读取文件内容为文本（支持自动编码检测）
   */
  async readFileAsText(file) {
    return new Promise((resolve, reject) => {
      // 先以 ArrayBuffer 方式读取，检测编码
      const bufferReader = new FileReader();
      bufferReader.onload = (e) => {
        const buffer = new Uint8Array(e.target.result);
        const encoding = this.detectEncoding(buffer);
        let text;

        try {
          if (encoding === 'utf-8') {
            // UTF-8：直接用 TextDecoder 解码（自动处理 BOM）
            const decoder = new TextDecoder('utf-8');
            text = decoder.decode(buffer);
          } else if (encoding === 'utf-16le' || encoding === 'utf-16be') {
            const decoder = new TextDecoder(encoding);
            text = decoder.decode(buffer);
          } else {
            // 回退：尝试 GBK/GB2312（通过 TextDecoder 或默认读取）
            try {
              const decoder = new TextDecoder('gbk');
              text = decoder.decode(buffer);
            } catch {
              // 浏览器不支持 gbk，用 UTF-8 读取
              const reader = new FileReader();
              reader.onload = (e2) => resolve(e2.target.result);
              reader.readAsText(file);
              return;
            }
          }
        } catch (err) {
          // 解码失败，回退到默认方式
          const reader = new FileReader();
          reader.onload = (e2) => resolve(e2.target.result);
          reader.readAsText(file);
          return;
        }

        // 如果以 BOM 开头（仅 UTF-8 BOM 已被 TextDecoder 处理），去除剩余 BOM 字符
        if (text.charCodeAt(0) === 0xFEFF) {
          text = text.slice(1);
        }
        resolve(text);
      };
      bufferReader.onerror = () => reject(new Error('文件读取失败'));
      bufferReader.readAsArrayBuffer(file);
    });
  },

  /**
   * 文件名提取标题
   */
  extractTitle(filename) {
    // 去掉扩展名
    let name = filename.replace(/\.[^.]+$/, '');
    // 常见TXT书名的清理
    name = name.replace(/[【\[\(（].*?[】\]\)）]/g, '').trim();
    return name || '未命名书籍';
  },

  /**
   * 智能分割章节
   * 支持多种中文章节格式
   */
  splitChapters(text) {
    // 章节匹配正则 - 覆盖常见格式
    const chapterPatterns = [
      /第[一二三四五六七八九十百千万亿]+章/g,
      /第[一二三四五六七八九十百千万亿]+节/g,
      /第\d+章/g,
      /第\d+节/g,
      /第\d+卷/g,
      /第[一二三四五六七八九十百千万亿]+卷/g,
      /第\d+回/g,
      /Chapter\s+\d+/gi,
      /Part\s+\d+/gi,
      /Volume\s+\d+/gi,
      /Section\s+\d+/gi,
      /^[【\[（(]\d+[】\]）)]/gm,
      /^\d+[\.、]/gm,
      /^序[^。]*$/m,
      /^前言[^。]*$/m,
      /^后记[^。]*$/m,
      /^尾声[^。]*$/m,
      /^楔子[^。]*$/m,
      /^引子[^。]*$/m,
      /^番外[^。]*$/m,
      /^[—\-=]{3,}.*?[—\-=]{3,}/gm,
      /^\s*[【\[].+?[】\]]\s*$/gm,
      /^[【\[][^\n]{1,30}[】\]]/gm,
    ];

    // 合并所有匹配模式
    const combinedPattern = new RegExp(
      chapterPatterns.map(p => '(?:' + p.source + ')').join('|'),
      'gm'
    );

    const lines = text.split(/\r?\n/);
    const chapters = [];
    let currentLines = [];
    let currentTitle = '开头';
    let chapterIndex = 0;

    const isChapterTitle = (line) => {
      const trimmed = line.trim();
      if (!trimmed) return false;
      combinedPattern.lastIndex = 0;
      combinedPattern.test(trimmed);
      combinedPattern.lastIndex = 0;
      return combinedPattern.test(trimmed);
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();

      if (isChapterTitle(line) && currentLines.length > 0) {
        // 保存上一章
        chapters.push({
          id: chapterIndex++,
          title: currentTitle,
          content: currentLines.join('\n').trim()
        });
        currentLines = [];
        currentTitle = trimmed.slice(0, 50); // 限制标题长度
      }

      currentLines.push(line);
    }

    // 保存最后一章
    if (currentLines.length > 0) {
      chapters.push({
        id: chapterIndex++,
        title: currentTitle,
        content: currentLines.join('\n').trim()
      });
    }

    // 如果章节数量小于 2 或标题没有变化，按段落模式分割
    if (chapters.length <= 1 || (chapters.length === 2 && chapters[1].title === currentTitle)) {
      return this._splitByParagraphs(text);
    }

    return chapters;
  },

  /**
   * 按段落分割（每500行一段）
   */
  _splitByParagraphs(text) {
    const lines = text.split(/\r?\n/);
    const chunkSize = 500;
    const chapters = [];
    let index = 0;

    for (let i = 0; i < lines.length; i += chunkSize) {
      const chunk = lines.slice(i, i + chunkSize);
      chapters.push({
        id: index++,
        title: `第${this._toCnNumber(index)}部分`,
        content: chunk.join('\n').trim()
      });
    }

    return chapters;
  },

  /**
   * 数字转中文数字
   */
  _toCnNumber(num) {
    const digits = '零一二三四五六七八九';
    const units = ['', '十', '百', '千', '万'];
    if (num <= 9) return digits[num];
    if (num <= 99) {
      const tens = Math.floor(num / 10);
      const ones = num % 10;
      let result = tens === 1 ? '十' : digits[tens] + '十';
      if (ones > 0) result += digits[ones];
      return result;
    }
    return String(num);
  },

  /**
   * 计算文本的字符数
   */
  countChars(text) {
    return text.replace(/\s/g, '').length;
  },

  /**
   * 获取章节的完整文本
   */
  getFullText(chapters) {
    return chapters.map(ch => ch.content).join('\n');
  },

  /**
   * 将文本拆分为句子列表
   * 按中文标点（。！？；）和换行分割
   */
  splitIntoSentences(text) {
    if (!text) return [];
    // 分割标点：句号、问号、感叹号、分号、冒号、换行
    const parts = text.split(/(?<=[。！？；\n])|(?<=[。！？；]\s*)|(?=\n)/);
    const sentences = [];
    let current = '';
    for (const part of parts) {
      if (!part) continue;
      current += part;
      // 如果当前片段以句子结束符结尾或是换行，则作为一句话
      if (/[。！？；]\s*$/.test(current) || part === '\n' || part.startsWith('\n')) {
        const trimmed = current.trim();
        if (trimmed) {
          sentences.push(trimmed);
        }
        current = '';
      }
    }
    // 剩余内容
    const remaining = current.trim();
    if (remaining) {
      sentences.push(remaining);
    }
    // 如果句子太长（>500字符），进一步按逗号分割
    const result = [];
    for (const s of sentences) {
      if (s.length > 500) {
        const subParts = s.split(/(?<=[，、：\s])/);
        for (const sub of subParts) {
          const trimmed = sub.trim();
          if (trimmed) result.push(trimmed);
        }
      } else {
        result.push(s);
      }
    }
    return result;
  }
};