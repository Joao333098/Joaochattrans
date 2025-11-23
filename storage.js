// Sistema de armazenamento com fallback para localStorage
class StorageManager {
    constructor() {
        this.dbName = 'WriteboxDB';
        this.db = null;
        this.useMongoDBWhenAvailable = true;
        this.initPromise = this.init();
    }

    async init() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, 1);

            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                this.db = request.result;
                resolve();
            };

            request.onupgradeneeded = (event) => {
                const db = event.target.result;

                if (!db.objectStoreNames.contains('documents')) {
                    db.createObjectStore('documents', { keyPath: 'id', autoIncrement: true });
                }
                if (!db.objectStoreNames.contains('files')) {
                    db.createObjectStore('files', { keyPath: 'id', autoIncrement: true });
                }
                if (!db.objectStoreNames.contains('transcriptions')) {
                    db.createObjectStore('transcriptions', { keyPath: 'id', autoIncrement: true });
                }
                if (!db.objectStoreNames.contains('chatHistory')) {
                    db.createObjectStore('chatHistory', { keyPath: 'id', autoIncrement: true });
                }
            };
        });
    }

    async save(storeName, data) {
        try {
            if (this.useMongoDBWhenAvailable) {
                let response;
                if (storeName === 'documents') {
                    response = await fetch('/api/documents/save', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(data)
                    });
                } else if (storeName === 'chatHistory') {
                    response = await fetch('/api/chat/save', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(data)
                    });
                } else if (storeName === 'transcriptions') {
                    response = await fetch('/api/transcriptions/save', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(data)
                    });
                } else if (storeName === 'files') {
                    response = await fetch('/api/files/save', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(data)
                    });
                }
                
                if (response && response.ok) {
                    const result = await response.json();
                    if (result.useLocalStorage) {
                        console.warn('B2 indisponível, mudando para IndexedDB local permanentemente');
                        this.useMongoDBWhenAvailable = false;
                    } else if (result.id) {
                        console.log('✅ Salvo no B2:', result.id);
                        return result.id;
                    }
                } else if (response) {
                    console.warn(`Erro na resposta (${response.status}):`, response.statusText);
                    const result = await response.json().catch(() => ({}));
                    if (result.useLocalStorage) {
                        console.warn('B2 indisponível, mudando para IndexedDB local permanentemente');
                        this.useMongoDBWhenAvailable = false;
                    }
                }
            }
        } catch (error) {
            console.warn('Erro ao conectar B2:', error.message);
            this.useMongoDBWhenAvailable = false;
        }

        const transaction = this.db.transaction([storeName], 'readwrite');
        const store = transaction.objectStore(storeName);
        return new Promise((resolve, reject) => {
            const request = store.put(data);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async getAll(storeName) {
        try {
            if (this.useMongoDBWhenAvailable) {
                let response;
                if (storeName === 'documents') {
                    response = await fetch('/api/documents/all');
                } else if (storeName === 'chatHistory') {
                    response = await fetch('/api/chat/history');
                } else if (storeName === 'transcriptions') {
                    response = await fetch('/api/transcriptions/history');
                } else if (storeName === 'files') {
                    response = await fetch('/api/files/all');
                }
                
                if (response && response.ok) {
                    return await response.json();
                } else if (response && (response.status === 503 || !response.ok)) {
                    try {
                        const errorData = await response.json();
                        if (errorData.useLocalStorage) {
                            console.warn('B2 indisponível, mudando para IndexedDB local permanentemente');
                            this.useMongoDBWhenAvailable = false;
                        }
                    } catch {
                        console.warn('B2 indisponível, mudando para IndexedDB local permanentemente');
                        this.useMongoDBWhenAvailable = false;
                    }
                }
            }
        } catch (error) {
            console.warn('B2 não disponível, mudando para IndexedDB local permanentemente');
            this.useMongoDBWhenAvailable = false;
        }

        const transaction = this.db.transaction([storeName], 'readonly');
        const store = transaction.objectStore(storeName);
        return new Promise((resolve, reject) => {
            const request = store.getAll();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async get(storeName, id) {
        try {
            if (this.useMongoDBWhenAvailable && storeName === 'documents') {
                const response = await fetch(`/api/documents/${id}`);
                if (response.ok) {
                    return await response.json();
                } else if (!response.ok) {
                    try {
                        const errorData = await response.json();
                        if (errorData.useLocalStorage) {
                            console.warn('B2 indisponível, mudando para IndexedDB local permanentemente');
                            this.useMongoDBWhenAvailable = false;
                        }
                    } catch {
                        console.warn('B2 indisponível, mudando para IndexedDB local permanentemente');
                        this.useMongoDBWhenAvailable = false;
                    }
                }
            }
        } catch (error) {
            console.warn('B2 não disponível, mudando para IndexedDB local permanentemente');
            this.useMongoDBWhenAvailable = false;
        }

        const transaction = this.db.transaction([storeName], 'readonly');
        const store = transaction.objectStore(storeName);
        return new Promise((resolve, reject) => {
            const request = store.get(id);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async delete(storeName, id) {
        try {
            if (this.useMongoDBWhenAvailable) {
                let response;
                if (storeName === 'documents') {
                    response = await fetch(`/api/documents/${id}`, { method: 'DELETE' });
                } else if (storeName === 'chatHistory') {
                    response = await fetch(`/api/chat/${id}`, { method: 'DELETE' });
                } else if (storeName === 'transcriptions') {
                    response = await fetch(`/api/transcriptions/${id}`, { method: 'DELETE' });
                } else if (storeName === 'files') {
                    response = await fetch(`/api/files/${id}`, { method: 'DELETE' });
                }
                
                if (response && !response.ok) {
                    try {
                        const errorData = await response.json();
                        if (errorData.useLocalStorage) {
                            console.warn('B2 indisponível, mudando para IndexedDB local permanentemente');
                            this.useMongoDBWhenAvailable = false;
                        }
                    } catch {
                        console.warn('B2 indisponível, mudando para IndexedDB local permanentemente');
                        this.useMongoDBWhenAvailable = false;
                    }
                }
            }
        } catch (error) {
            console.warn('B2 não disponível, mudando para IndexedDB local permanentemente');
            this.useMongoDBWhenAvailable = false;
        }

        const transaction = this.db.transaction([storeName], 'readwrite');
        const store = transaction.objectStore(storeName);
        return store.delete(id);
    }
};

// Exportar como global
window.StorageManager = StorageManager;

// Inicializar e disparar evento
(async function() {
    window.storageManager = new StorageManager();
    await window.storageManager.initPromise;
    console.log('✓ Storage inicializado');
    window.dispatchEvent(new Event('storage-ready'));
})();