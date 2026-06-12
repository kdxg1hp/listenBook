/**
 * IndexedDB 存储层
 * 管理书籍数据和阅读进度
 */

const DB_NAME = 'ListenBookDB';
const DB_VERSION = 1;
const STORE_BOOKS = 'books';

const Storage = {
  _db: null,

  /**
   * 打开数据库
   */
  async _openDB() {
    if (this._db) return this._db;

    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_BOOKS)) {
          const store = db.createObjectStore(STORE_BOOKS, { keyPath: 'id' });
          store.createIndex('title', 'title', { unique: false });
          store.createIndex('addedAt', 'addedAt', { unique: false });
        }
      };

      request.onsuccess = (event) => {
        this._db = event.target.result;
        resolve(this._db);
      };

      request.onerror = () => reject(new Error('数据库打开失败'));
    });
  },

  /**
   * 获取所有书籍列表
   */
  async getBooks() {
    const db = await this._openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_BOOKS, 'readonly');
      const store = tx.objectStore(STORE_BOOKS);
      const request = store.getAll();

      request.onsuccess = () => {
        const books = request.result || [];
        // 按添加时间倒序排列
        books.sort((a, b) => b.addedAt - a.addedAt);
        resolve(books);
      };
      request.onerror = () => reject(new Error('获取书籍列表失败'));
    });
  },

  /**
   * 添加书籍
   */
  async addBook(book) {
    const db = await this._openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_BOOKS, 'readwrite');
      const store = tx.objectStore(STORE_BOOKS);
      const request = store.add({
        ...book,
        addedAt: Date.now(),
        lastReadAt: Date.now()
      });

      request.onsuccess = () => resolve(request.result);
      request.onerror = (e) => reject(new Error('添加书籍失败'));
    });
  },

  /**
   * 更新书籍信息
   */
  async updateBook(id, updates) {
    const db = await this._openDB();
    const book = await this.getBook(id);
    if (!book) throw new Error('书籍不存在');

    const updated = {
      ...book,
      ...updates,
      id,
      lastReadAt: Date.now()
    };

    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_BOOKS, 'readwrite');
      const store = tx.objectStore(STORE_BOOKS);
      const request = store.put(updated);

      request.onsuccess = () => resolve(updated);
      request.onerror = () => reject(new Error('更新书籍失败'));
    });
  },

  /**
   * 获取单本书籍
   */
  async getBook(id) {
    const db = await this._openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_BOOKS, 'readonly');
      const store = tx.objectStore(STORE_BOOKS);
      const request = store.get(id);

      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(new Error('获取书籍失败'));
    });
  },

  /**
   * 删除书籍
   */
  async deleteBook(id) {
    const db = await this._openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_BOOKS, 'readwrite');
      const store = tx.objectStore(STORE_BOOKS);
      const request = store.delete(id);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(new Error('删除书籍失败'));
    });
  },

  /**
   * 更新阅读进度
   */
  async updateProgress(id, chapterId, charIndex, progress) {
    return this.updateBook(id, {
      currentChapterIndex: chapterId,
      currentCharIndex: charIndex,
      progress,
      lastReadAt: Date.now()
    });
  },

  /**
   * 更新播放设置
   */
  async updatePlaySettings(id, settings) {
    return this.updateBook(id, settings);
  },

  /**
   * 生成唯一ID
   */
  generateId() {
    return 'book_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  }
};