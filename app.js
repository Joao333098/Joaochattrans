// Gerenciador de navegação
class NavigationManager {
    constructor() {
        this.hamburger = document.getElementById('hamburger-btn');
        this.sidebar = document.getElementById('sidebar');
        this.overlay = document.getElementById('menu-overlay');
        this.navItems = document.querySelectorAll('.nav-item');
        this.pages = document.querySelectorAll('.page');

        this.init();
    }

    init() {
        // Toggle menu
        this.hamburger.addEventListener('click', () => {
            this.toggleMenu();
        });

        this.overlay.addEventListener('click', () => {
            this.closeMenu();
        });

        // Navegação entre páginas
        this.navItems.forEach(item => {
            item.addEventListener('click', () => {
                const pageName = item.dataset.page;
                this.navigateTo(pageName);
                this.closeMenu();
            });
        });

        // Restaurar última página após tudo inicializar
        setTimeout(() => this.restoreLastPage(), 100);
    }

    toggleMenu() {
        this.sidebar.classList.toggle('active');
        this.overlay.classList.toggle('active');
        this.hamburger.classList.toggle('active');
    }

    closeMenu() {
        this.sidebar.classList.remove('active');
        this.overlay.classList.remove('active');
        this.hamburger.classList.remove('active');
    }

    navigateTo(pageName) {
        // Update active nav item
        this.navItems.forEach(item => {
            item.classList.toggle('active', item.dataset.page === pageName);
        });

        // Update active page
        this.pages.forEach(page => {
            page.classList.toggle('active', page.id === `${pageName}-page`);
        });

        // Salvar última página visitada
        localStorage.setItem('lastPage', pageName);
    }

    restoreLastPage() {
        const lastPage = localStorage.getItem('lastPage') || 'editor';
        this.navigateTo(lastPage);
    }
}

// Editor Manager
class EditorManager {
    constructor(storage) {
        this.storage = storage;
        this.editor = document.getElementById('editor');
        this.titleInput = document.getElementById('doc-title');
        this.wordCount = document.getElementById('word-count');
        this.charCount = document.getElementById('char-count');
        this.saveStatus = document.getElementById('save-status');
        this.currentDoc = null;
        this.autoSaveTimeout = null;

        this.init();
    }

    init() {
        // Carrega último documento
        this.loadLastDocument();

        // Auto-save
        this.editor.addEventListener('input', () => {
            this.updateStats();
            this.scheduleAutoSave();
        });

        this.titleInput.addEventListener('input', () => {
            this.scheduleAutoSave();
        });

        // Botões
        document.getElementById('new-doc-btn').addEventListener('click', () => this.newDocument());
        document.getElementById('save-btn').addEventListener('click', () => this.save(true));
        document.getElementById('organize-btn').addEventListener('click', () => this.organizeText());
        document.getElementById('export-btn').addEventListener('click', () => this.exportTxt());
    }

    updateStats() {
        const text = this.editor.innerText;
        const words = text.trim().split(/\s+/).filter(w => w.length > 0).length;
        const chars = text.length;

        this.wordCount.textContent = `${words} palavras`;
        this.charCount.textContent = `${chars} caracteres`;
    }

    scheduleAutoSave() {
        clearTimeout(this.autoSaveTimeout);
        this.autoSaveTimeout = setTimeout(() => {
            this.save();
        }, 2000);
    }

    async save(manual = false) {
        const content = this.editor.innerHTML;
        let title = this.titleInput.value.trim();

        // Gerar título automaticamente se vazio
        if (!title && content.length > 10) {
            try {
                const response = await fetch('/api/generate-title', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ content: this.editor.innerText })
                });
                const data = await response.json();
                title = data.title || 'Sem título';
                this.titleInput.value = title;
            } catch (error) {
                console.error('Erro ao gerar título:', error);
                title = 'Sem título';
            }
        } else if (!title) {
            title = 'Sem título';
        }

        const doc = {
            id: this.currentDoc?.id,
            title,
            content,
            type: 'editor',
            lastModified: new Date().toISOString()
        };

        try {
            const id = await this.storage.save('documents', doc);
            if (!this.currentDoc) {
                this.currentDoc = { ...doc, id };
            }
            this.showSaveStatus(manual ? 'Salvo!' : 'Salvo automaticamente', true);
        } catch (error) {
            console.error('Erro ao salvar documento:', error.message, error);
            this.showSaveStatus('Erro ao salvar - usando armazenamento local', false);
        }
    }

    async loadLastDocument() {
        try {
            const docs = await this.storage.getAll('documents');
            console.log('Documentos carregados:', docs);
            if (docs && docs.length > 0) {
                const lastDoc = docs[docs.length - 1];
                this.loadDocument(lastDoc);
            }
        } catch (error) {
            console.error('Erro ao carregar último documento:', error);
        }
    }

    loadDocument(doc) {
        this.currentDoc = doc;
        this.titleInput.value = doc.title;
        this.editor.innerHTML = doc.content;
        this.updateStats();
    }

    newDocument() {
        if (confirm('Criar novo documento? As alterações não salvas serão perdidas.')) {
            this.currentDoc = null;
            this.titleInput.value = '';
            this.editor.innerHTML = '';
            this.updateStats();
        }
    }

    async organizeText() {
        const content = this.editor.innerText.trim();
        if (!content) {
            alert('Escreva algo antes de organizar!');
            return;
        }

        this.showSaveStatus('Organizando...', true);

        try {
            const response = await fetch('/api/generate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    prompt: `Organize, corrija erros gramaticais e ortográficos, e melhore a estrutura deste texto. Mantenha o significado original e o tom:\n\n${content}`,
                    systemInstruction: 'Você é um editor profissional especializado em português. Organize, corrija e melhore APENAS o conteúdo do texto. Mantenha o tom e estilo do autor. Responda APENAS com o texto revisado, sem explicações adicionais.'
                })
            });

            if (!response.ok) {
                throw new Error(`Erro HTTP: ${response.status}`);
            }

            const data = await response.json();
            if (data.text && data.text.trim()) {
                this.editor.innerHTML = data.text.replace(/\n/g, '<br>');
                this.save(true);
                this.showSaveStatus('Texto organizado com sucesso!', true);
            } else {
                this.showSaveStatus('Não foi possível organizar o texto agora', false);
            }
        } catch (error) {
            console.error('Erro ao organizar texto:', error.message);
            this.showSaveStatus('Não foi possível organizar agora. Tente novamente.', false);
        }
    }

    showSaveStatus(message, isSuccess) {
        this.saveStatus.textContent = message;
        this.saveStatus.className = 'save-status' + (isSuccess ? ' success' : '');
        setTimeout(() => {
            this.saveStatus.textContent = '';
        }, 3000);
    }

    exportTxt() {
        const title = this.titleInput.value.trim() || 'documento';
        const text = this.editor.innerText;
        
        if (!text.trim()) {
            alert('Escreva algo antes de exportar!');
            return;
        }

        // Criar blob e baixar
        const element = document.createElement('a');
        element.setAttribute('href', 'data:text/plain;charset=utf-8,' + encodeURIComponent(text));
        element.setAttribute('download', `${title}.txt`);
        element.style.display = 'none';
        document.body.appendChild(element);
        element.click();
        document.body.removeChild(element);
        
        this.showSaveStatus('Exportado em TXT!', true);
    }
}

// Documents List Manager
class DocumentsManager {
    constructor(storage, editorManager, navigationManager) {
        this.storage = storage;
        this.editorManager = editorManager;
        this.navigationManager = navigationManager;
        this.grid = document.getElementById('documents-grid');
        this.searchInput = document.getElementById('search-docs');

        this.init();
    }

    init() {
        this.searchInput.addEventListener('input', (e) => {
            this.render(e.target.value);
        });

        // Atualizar lista quando a página de documentos for aberta
        const docsNavItem = document.querySelector('[data-page="documents"]');
        docsNavItem.addEventListener('click', () => {
            this.render();
        });
    }

    async render(searchQuery = '') {
        const docs = await this.storage.getAll('documents');
        let filtered = docs.reverse();

        if (searchQuery) {
            filtered = filtered.filter(doc =>
                doc.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                doc.content.toLowerCase().includes(searchQuery.toLowerCase())
            );
        }

        if (filtered.length === 0) {
            this.grid.innerHTML = '<div class="empty-state-dark"><p>Nenhum documento encontrado</p></div>';
            return;
        }

        this.grid.innerHTML = filtered.map(doc => {
            let typeLabel = 'Documento';
            let typeColor = '#007AFF';
            let typeIcon = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                <polyline points="14 2 14 8 20 8"/>
            </svg>`;
            
            if (doc.type === 'chat') {
                typeLabel = 'Chat IA';
                typeColor = '#34C759';
                typeIcon = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                </svg>`;
            } else if (doc.type === 'transcription') {
                typeLabel = 'Transcrição';
                typeColor = '#FF9500';
                typeIcon = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                    <line x1="12" y1="19" x2="12" y2="23"/>
                    <line x1="8" y1="23" x2="16" y2="23"/>
                </svg>`;
            }
            
            return `
            <div class="doc-card" data-id="${doc.id}" data-type="${doc.type || 'editor'}">
                <div class="doc-card-type" style="color: ${typeColor}">
                    ${typeIcon}
                    <span>${typeLabel}</span>
                </div>
                <div class="doc-card-title">${doc.title}</div>
                <div class="doc-card-preview">${this.getPreview(doc.content)}</div>
                <div class="doc-card-meta">
                    <span>${new Date(doc.lastModified || doc.timestamp || doc.date).toLocaleDateString()}</span>
                    <span>${this.getWordCount(doc.content)} palavras</span>
                    <button class="download-btn" data-id="${doc.id}" title="Baixar TXT">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                            <polyline points="7 10 12 15 17 10"/>
                            <line x1="12" y1="15" x2="12" y2="3"/>
                        </svg>
                    </button>
                </div>
            </div>
        `}).join('');

        // Add click handlers
        this.grid.querySelectorAll('.doc-card').forEach(card => {
            card.addEventListener('click', (e) => {
                if (e.target.closest('.download-btn')) {
                    const docId = e.target.closest('.download-btn').dataset.id;
                    this.downloadDocument(docId);
                } else {
                    let id = card.dataset.id;
                    if (/^\d+$/.test(id)) {
                        id = parseInt(id);
                    }
                    this.openDocument(id);
                }
            });
        });
    }

    async downloadDocument(id) {
        try {
            const response = await fetch(`/api/documents/download/${id}`);
            if (!response.ok) throw new Error('Erro ao baixar');
            
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `documento_${id}.txt`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
        } catch (error) {
            console.error('Erro ao baixar documento:', error);
            alert('Erro ao baixar documento');
        }
    }

    async openDocument(id) {
        const doc = await this.storage.get('documents', id);
        if (!doc) {
            console.error('Documento não encontrado:', id);
            return;
        }

        console.log('📂 Abrindo documento:', { type: doc.type, title: doc.title, id: doc.id });
        
        // Fechar modal de documentos se estiver aberto
        const docsPage = document.getElementById('documents-page');
        
        // Navegar baseado no tipo do documento
        if (doc.type === 'chat') {
            console.log('💬 Navegando para Chat AI...');
            this.navigationManager.navigateTo('chat');
            
            setTimeout(() => {
                if (window.chat && doc.messages) {
                    window.chat.messages = doc.messages;
                    window.chat.renderMessages();
                    
                    localStorage.setItem('writebox-current-chat', JSON.stringify({
                        id: doc.id,
                        messages: doc.messages,
                        timestamp: doc.timestamp || Date.now(),
                        date: doc.date || new Date().toLocaleString()
                    }));
                    
                    console.log('✅ Chat restaurado:', doc.messages.length, 'mensagens');
                } else {
                    console.warn('⚠️ Chat não está pronto');
                }
            }, 200);
            
        } else if (doc.type === 'transcription') {
            console.log('🎤 Navegando para Transcrição...');
            this.navigationManager.navigateTo('transcription');
            
            setTimeout(() => {
                if (window.transcription) {
                    const transcriptContent = doc.text || doc.content || '';
                    window.transcription.currentTranscript = transcriptContent;
                    window.transcription.updateTranscriptDisplay(transcriptContent, '');
                    console.log('✅ Transcrição restaurada');
                } else {
                    console.warn('⚠️ Transcrição não está pronta');
                }
            }, 200);
            
        } else {
            console.log('📝 Navegando para Editor...');
            this.navigationManager.navigateTo('editor');
            this.editorManager.loadDocument(doc);
        }
    }

    getPreview(html) {
        const div = document.createElement('div');
        div.innerHTML = html;
        return div.innerText.substring(0, 150) + '...';
    }

    getWordCount(html) {
        const div = document.createElement('div');
        div.innerHTML = html;
        return div.innerText.trim().split(/\s+/).filter(w => w.length > 0).length;
    }
}

// Chat Manager
class ChatManager {
    constructor(storage) {
        this.storage = storage;
        this.messagesContainer = document.getElementById('chat-messages');
        this.chatInput = document.getElementById('chat-input');
        this.sendBtn = document.getElementById('send-btn');
        this.attachBtn = document.getElementById('attach-btn');
        this.fileInput = document.getElementById('chat-file-input');
        this.clearBtn = document.getElementById('clear-chat-btn');
        this.messages = [];
        this.attachedFiles = [];

        this.init();
    }

    init() {
        this.sendBtn.addEventListener('click', () => this.sendMessage());
        this.chatInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendMessage();
            }
        });

        this.attachBtn.addEventListener('click', () => this.fileInput.click());
        this.fileInput.addEventListener('change', (e) => this.handleFileAttach(e));
        this.clearBtn.addEventListener('click', () => this.clearChat());
        
        // New chat button
        document.getElementById('new-chat-btn')?.addEventListener('click', () => this.newChat());
        
        // History button
        document.getElementById('chat-history-btn')?.addEventListener('click', () => this.showChatHistory());
        
        // Close chat history modal
        document.getElementById('close-chat-history-modal')?.addEventListener('click', () => {
            document.getElementById('chat-history-modal').style.display = 'none';
        });

        this.loadHistory();
    }

    async newChat() {
        if (this.messages.length > 0) {
            // Salvar conversa atual no histórico compartilhado
            await this.saveChatToHistory();
            // Salvar também no storage
            await this.saveHistory();
        }
        
        // Limpar sem confirmação já que salvamos
        this.messages = [];
        this.messagesContainer.innerHTML = `
            <div class="chat-welcome">
                <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                </svg>
                <h2>Como posso ajudar?</h2>
                <p>Envie mensagens, PDFs, fotos e faça perguntas!</p>
            </div>
        `;
    }

    async saveChatToHistory() {
        const chatData = {
            messages: this.messages,
            timestamp: Date.now(),
            date: new Date().toLocaleString()
        };
        
        // Salvar no B2/Backend
        try {
            await this.storage.save('chatHistory', chatData);
        } catch (error) {
            console.error('Erro ao salvar chat no B2:', error.message || error);
        }
        
        // Manter localStorage como fallback
        const chatHistory = JSON.parse(localStorage.getItem('shared-chat-history') || '[]');
        chatHistory.unshift({
            type: 'chat',
            ...chatData
        });
        
        if (chatHistory.length > 50) chatHistory.splice(50);
        localStorage.setItem('shared-chat-history', JSON.stringify(chatHistory));
    }

    showChatHistory() {
        const modal = document.getElementById('chat-history-modal');
        const listContainer = document.getElementById('chat-history-list');
        
        const chatHistory = JSON.parse(localStorage.getItem('shared-chat-history') || '[]')
            .filter(item => item.type === 'chat');
        
        if (chatHistory.length === 0) {
            listContainer.innerHTML = '<p style="text-align: center; color: var(--text-tertiary); padding: 40px;">Nenhuma conversa salva</p>';
        } else {
            listContainer.innerHTML = chatHistory.map((item, index) => `
                <div class="history-item">
                    <div class="history-item-header">
                        <div class="history-item-title">Conversa ${index + 1}</div>
                        <div class="history-item-date">${item.date}</div>
                    </div>
                    <div class="history-item-preview">${item.messages[0]?.content.substring(0, 150) || 'Conversa vazia'}...</div>
                    <div class="history-item-actions">
                        <button onclick="chat.loadChatFromHistory(${index})">Carregar</button>
                        <button onclick="chat.deleteChatHistory(${index})">Excluir</button>
                    </div>
                </div>
            `).join('');
        }
        
        modal.style.display = 'flex';
    }

    loadChatFromHistory(index) {
        const chatHistory = JSON.parse(localStorage.getItem('shared-chat-history') || '[]')
            .filter(item => item.type === 'chat');
        const item = chatHistory[index];
        
        if (!item) return;
        
        this.messages = item.messages;
        this.renderMessages();
        document.getElementById('chat-history-modal').style.display = 'none';
    }

    async loadHistory() {
        try {
            const history = await this.storage.getAll('chatHistory');
            if (history && history.length > 0) {
                const lastChat = history.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))[0];
                this.messages = lastChat.messages || [];
            }
            this.renderMessages();
        } catch (error) {
            console.error('Erro ao carregar histórico:', error);
            this.renderMessages();
        }
    }
    
    deleteChatHistory(index) {
        if (!confirm('Deseja excluir esta conversa?')) return;
        
        const chatHistory = JSON.parse(localStorage.getItem('shared-chat-history') || '[]');
        const chatOnlyHistory = chatHistory.filter(item => item.type === 'chat');
        const itemToDelete = chatOnlyHistory[index];
        
        // Remove item from full history
        const indexInFull = chatHistory.indexOf(itemToDelete);
        if (indexInFull > -1) {
            chatHistory.splice(indexInFull, 1);
            localStorage.setItem('shared-chat-history', JSON.stringify(chatHistory));
        }
        
        this.showChatHistory();
    }

    renderMessages() {
        if (!this.messagesContainer) return;
        
        if (this.messages.length === 0) {
            this.messagesContainer.innerHTML = `
                <div class="chat-welcome">
                    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                    </svg>
                    <h2>Como posso ajudar?</h2>
                    <p>Envie mensagens, PDFs, fotos e faça perguntas!</p>
                </div>
            `;
            return;
        }
        
        this.messagesContainer.innerHTML = this.messages.map(msg => `
            <div class="message ${msg.role === 'user' ? 'user-message' : 'ai-message'}">
                <div class="message-content">${this.escapeHtml(msg.content)}</div>
            </div>
        `).join('');
        
        this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    async sendMessage() {
        const text = this.chatInput.value.trim();
        if (!text && this.attachedFiles.length === 0) return;

        // Add user message
        this.addMessage('user', text);
        this.chatInput.value = '';

        // Prepare API request
        const files = await Promise.all(this.attachedFiles.map(async file => ({
            data: await this.fileToBase64(file),
            mimeType: file.type
        })));

        this.attachedFiles = [];

        // Get toggle states
        const useThinking = document.getElementById('chat-thinking-toggle')?.checked || false;
        const useSearch = document.getElementById('chat-search-toggle')?.checked || false;

        try {
            this.sendBtn.disabled = true;
            
            // Buscar documentos e histórico para contexto
            let documentsContext = '';
            let conversationContext = '';
            const useDocuments = document.getElementById('chat-docs-toggle')?.checked !== false;
            
            if (useDocuments) {
                try {
                    const docs = await this.storage.getAll('documents');
                    if (docs && docs.length > 0) {
                        const recentDocs = docs.slice(-5); // Últimos 5 documentos
                        documentsContext = '\n\nDocumentos disponíveis para consulta:\n' + 
                            recentDocs.map(d => `- "${d.title}": ${d.content.replace(/<[^>]*>/g, '').substring(0, 150)}...`).join('\n');
                    }
                    
                    // Adicionar contexto de conversas anteriores do chat
                    const chatDocs = docs.filter(d => d.type === 'chat').slice(-3);
                    if (chatDocs.length > 0) {
                        conversationContext = '\n\nConversas anteriores (para contexto):\n' +
                            chatDocs.map(c => {
                                const preview = c.messages ? c.messages.slice(-2).map(m => `${m.role}: ${m.content.substring(0, 80)}`).join('\n') : '';
                                return `- "${c.title}":\n${preview}`;
                            }).join('\n\n');
                    }
                } catch (error) {
                    console.log('Não foi possível carregar documentos para contexto');
                }
            }
            
            const systemInstruction = 'Você é um assistente inteligente e prestativo. ' +
                (useDocuments ? 'Você tem acesso aos documentos do usuário e pode consultá-los quando perguntado. Você também tem acesso ao histórico de conversas anteriores para manter continuidade. ' : '') +
                documentsContext + conversationContext;
            
            const response = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    messages: this.messages.map(m => ({
                        role: m.role === 'user' ? 'user' : 'assistant',
                        content: m.content
                    })),
                    systemInstruction
                })
            });

            const data = await response.json();
            if (data.error) {
                this.addMessage('ai', 'Erro: ' + data.error);
            } else {
                this.addMessage('ai', data.text);
            }
            
            // Salvar conversa após cada mensagem
            await this.saveHistory();
        } catch (error) {
            console.error('Erro no chat:', error);
            this.addMessage('ai', 'Desculpe, ocorreu um erro. Tente novamente.');
        } finally {
            this.sendBtn.disabled = false;
        }
    }

    addMessage(role, content, thinking = null) {
        // Remove welcome message
        const welcome = this.messagesContainer.querySelector('.chat-welcome');
        if (welcome) welcome.remove();

        // Add message
        this.messages.push({ role, content });

        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${role}`;
        
        if (role === 'ai' && thinking && thinking.trim()) {
            const thinkingId = 'main-chat-thinking-' + Date.now();
            messageDiv.innerHTML = `
                <div class="thinking-container" id="container-${thinkingId}">
                    <button class="thinking-toggle" onclick="document.getElementById('container-${thinkingId}').classList.toggle('expanded')">
                        <span class="thinking-icon">⟩</span>
                        <span class="thinking-label">Pensamento</span>
                    </button>
                    <div class="thinking-content" id="${thinkingId}">
                        ${thinking.replace(/\n/g, '<br>')}
                    </div>
                </div>
                <div class="message-text">${content.replace(/\n/g, '<br>')}</div>
                <div class="message-actions">
                    <button class="copy-btn" onclick="navigator.clipboard.writeText('${content.replace(/'/g, "\\'")}'); this.textContent='✓ Copiado!';">📋 Copiar</button>
                </div>
            `;
        } else {
            const escapedContent = content.replace(/'/g, "\\'");
            messageDiv.innerHTML = `
                <div>${content}</div>
                <div class="message-actions">
                    <button class="copy-btn" onclick="navigator.clipboard.writeText('${escapedContent}'); this.innerHTML='<svg width=\\'16\\' height=\\'16\\' viewBox=\\'0 0 24 24\\' fill=\\'none\\' stroke=\\'currentColor\\' stroke-width=\\'2\\'><polyline points=\\'20 6 9 17 4 12\\'/></svg> Copiado!';">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                            <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
                        </svg>
                        Copiar
                    </button>
                </div>
            `;
        }
        
        this.messagesContainer.appendChild(messageDiv);

        this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;

        // Save to storage
        this.saveHistory();
    }

    async handleFileAttach(event) {
        const files = Array.from(event.target.files);
        this.attachedFiles.push(...files);

        alert(`${files.length} arquivo(s) anexado(s): ${files.map(f => f.name).join(', ')}`);
    }

    fileToBase64(file) {
        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(',')[1]);
            reader.readAsDataURL(file);
        });
    }

    clearChat() {
        if (confirm('Limpar toda a conversa?')) {
            this.messages = [];
            this.messagesContainer.innerHTML = `
                <div class="chat-welcome">
                    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                    </svg>
                    <h2>Como posso ajudar?</h2>
                    <p>Envie mensagens, PDFs, fotos e faça perguntas!</p>
                </div>
            `;
            this.saveHistory();
        }
    }

    async saveHistory() {
        if (this.messages.length === 0) return;
        
        try {
            // Gerar título baseado na primeira mensagem
            const firstUserMsg = this.messages.find(m => m.role === 'user');
            const title = firstUserMsg ? 
                `💬 ${firstUserMsg.content.substring(0, 50)}${firstUserMsg.content.length > 50 ? '...' : ''}` : 
                '💬 Chat sem título';
            
            const chatData = {
                id: Date.now().toString(),
                title: title,
                content: this.messages.map(m => `**${m.role === 'user' ? 'Você' : 'IA'}:** ${m.content}`).join('\n\n'),
                messages: this.messages,
                type: 'chat',
                timestamp: Date.now(),
                date: new Date().toLocaleString(),
                lastModified: new Date().toISOString()
            };
            
            // Salvar como documento para aparecer em "Meus Documentos"
            await this.storage.save('documents', chatData);
            
            // Também salvar no localStorage como backup
            localStorage.setItem('writebox-current-chat', JSON.stringify(chatData));
        } catch (error) {
            console.error('Erro ao salvar histórico:', error);
            // Fallback para localStorage
            localStorage.setItem('writebox-current-chat', JSON.stringify({
                id: Date.now().toString(),
                messages: this.messages,
                timestamp: Date.now(),
                date: new Date().toLocaleString()
            }));
        }
    }

    async loadHistory() {
        try {
            // Tentar carregar do storage primeiro
            const history = await this.storage.get('chatHistory', 1);
            if (history && history.messages && history.messages.length > 0) {
                this.messages = history.messages;
                this.renderMessages();
                return;
            }
        } catch (error) {
            console.error('Erro ao carregar do storage:', error);
        }
        
        // Fallback para localStorage
        try {
            const localChat = localStorage.getItem('writebox-current-chat');
            if (localChat) {
                const data = JSON.parse(localChat);
                if (data.messages && data.messages.length > 0) {
                    this.messages = data.messages;
                    this.renderMessages();
                }
            }
        } catch (error) {
            console.error('Erro ao carregar do localStorage:', error);
        }
    }

    renderMessages() {
        const welcome = this.messagesContainer.querySelector('.chat-welcome');
        if (welcome) welcome.remove();

        this.messages.forEach(msg => {
            const messageDiv = document.createElement('div');
            messageDiv.className = `message ${msg.role}`;
            messageDiv.textContent = msg.content;
            this.messagesContainer.appendChild(messageDiv);
        });
    }
}

// Files Manager
class FilesManager {
    constructor(storage) {
        this.storage = storage;
        this.uploadBtn = document.getElementById('upload-btn');
        this.fileInput = document.getElementById('file-upload');
        this.filesGrid = document.getElementById('files-grid');

        this.init();
    }

    init() {
        this.uploadBtn.addEventListener('click', () => this.fileInput.click());
        this.fileInput.addEventListener('change', (e) => this.handleUpload(e.target.files));

        // Drag and drop
        this.filesGrid.addEventListener('dragover', (e) => {
            e.preventDefault();
        });

        this.filesGrid.addEventListener('drop', (e) => {
            e.preventDefault();
            this.handleUpload(e.dataTransfer.files);
        });

        const filesNavItem = document.querySelector('[data-page="files"]');
        filesNavItem.addEventListener('click', () => this.render());
    }

    async handleUpload(files) {
        for (const file of files) {
            const fileData = {
                name: file.name,
                size: file.size,
                mimeType: file.type,
                type: 'file',
                uploadDate: new Date().toISOString(),
                data: await this.fileToBase64(file)
            };

            await this.storage.save('files', fileData);
        }

        this.render();
    }

    fileToBase64(file) {
        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.readAsDataURL(file);
        });
    }

    async render() {
        const files = await this.storage.getAll('files');

        if (files.length === 0) {
            this.filesGrid.innerHTML = `
                <div class="empty-state-dark">
                    <svg width="80" height="80" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                        <path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/>
                        <polyline points="13 2 13 9 20 9"/>
                    </svg>
                    <p>Nenhum arquivo</p>
                    <p class="subtitle">Clique em Upload ou arraste arquivos aqui</p>
                </div>
            `;
            return;
        }

        this.filesGrid.innerHTML = files.reverse().map(file => `
            <div class="file-card" data-id="${file.id}" data-name="${file.name}" data-data="${file.data}">
                <svg class="file-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/>
                    <polyline points="13 2 13 9 20 9"/>
                </svg>
                <div class="file-name">${file.name}</div>
                <div class="file-meta">
                    <span>${this.formatSize(file.size)}</span>
                </div>
            </div>
        `).join('');

        this.filesGrid.querySelectorAll('.file-card').forEach(card => {
            card.addEventListener('click', () => {
                const name = card.dataset.name;
                const data = card.dataset.data;
                this.downloadFile(name, data);
            });
        });
    }

    downloadFile(name, data) {
        const link = document.createElement('a');
        link.href = data;
        link.download = name;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }

    formatSize(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    }
}

// Transcription Manager
class TranscriptionManager {
    constructor(storage) {
        this.storage = storage;
        this.languageSelect = document.getElementById('language-select');
        this.startBtn = document.getElementById('start-recording-btn');
        this.saveBtn = document.getElementById('save-transcript-btn');
        this.exportBtn = document.getElementById('export-transcript-btn');
        this.viewHistoryBtn = document.getElementById('view-history-btn');
        this.transcriptText = document.getElementById('transcript-text');
        this.aiResponse = document.getElementById('ai-response');
        this.liveStatus = document.getElementById('live-status');
        this.recognition = null;
        this.isRecording = false;
        this.currentTranscript = '';
        this.interimTranscript = '';
        this.chatMessages = [];

        this.init();
    }

    init() {
        // Recording controls
        this.startBtn.addEventListener('click', () => this.toggleRecording());
        this.saveBtn.addEventListener('click', () => this.saveTranscript());
        this.exportBtn.addEventListener('click', () => this.exportTranscript());
        this.viewHistoryBtn.addEventListener('click', () => this.showHistory());

        // Live translation toggle
        document.getElementById('live-translation-toggle')?.addEventListener('change', (e) => {
            const panel = document.getElementById('live-translation-panel');
            panel.style.display = e.target.checked ? 'block' : 'none';
        });

        // Translation modal
        document.getElementById('close-translation-modal')?.addEventListener('click', () => {
            document.getElementById('translation-modal').style.display = 'none';
        });
        
        // Transcript translation button
        document.getElementById('transcript-translation-btn')?.addEventListener('click', () => {
            this.openTranslationModal();
        });

        document.querySelectorAll('.translation-tool-btn').forEach(btn => {
            btn.addEventListener('click', () => this.handleTranslationTool(btn.dataset.tool));
        });

        // Word hover for AI context
        this.transcriptText.addEventListener('mouseup', (e) => this.handleWordSelection(e));

        // Tab switching
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
                document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
                btn.classList.add('active');
                document.getElementById(`${btn.dataset.tab}-tab`).classList.add('active');
            });
        });

        // AI tools
        document.querySelectorAll('.ai-tool-btn').forEach(btn => {
            btn.addEventListener('click', () => this.handleAIAction(btn.dataset.action));
        });

        // Chat
        document.getElementById('transcript-chat-send').addEventListener('click', () => this.sendChatMessage());
        document.getElementById('transcript-chat-input').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.sendChatMessage();
        });

        // History modal
        document.getElementById('close-history-modal').addEventListener('click', () => {
            document.getElementById('history-modal').style.display = 'none';
        });

        // Setup speech recognition
        this.setupSpeechRecognition();
    }

    setupSpeechRecognition() {
        if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
            const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
            this.recognition = new SpeechRecognition();
            this.recognition.continuous = true;
            this.recognition.interimResults = true;
            this.recognition.maxAlternatives = 1;

            this.recognition.onresult = async (event) => {
                let interim = '';
                let final = '';

                for (let i = event.resultIndex; i < event.results.length; i++) {
                    const transcript = event.results[i][0].transcript;
                    if (event.results[i].isFinal) {
                        final += transcript + ' ';
                    } else {
                        interim = transcript;
                    }
                }

                if (final) {
                    this.currentTranscript += final;
                    this.updateTranscriptDisplay(this.currentTranscript, '');

                    // Auto-enhance with AI every few sentences
                    if (this.currentTranscript.split('.').length % 3 === 0) {
                        await this.enhanceRealtimeText();
                    }
                } else if (interim) {
                    this.interimTranscript = interim;
                    this.updateTranscriptDisplay(this.currentTranscript, interim);
                }
            };

            this.recognition.onerror = (event) => {
                console.error('Speech recognition error:', event.error);
                if (this.isRecording) {
                    this.toggleRecording();
                }
            };

            this.recognition.onend = () => {
                if (this.isRecording) {
                    this.recognition.start();
                }
            };
        }
    }

    toggleRecording() {
        if (!this.recognition) {
            alert('Reconhecimento de voz não suportado neste navegador.');
            return;
        }

        if (this.isRecording) {
            this.recognition.stop();
            this.startBtn.innerHTML = `
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10"/>
                    <circle cx="12" cy="12" r="3" fill="currentColor"/>
                </svg>
                Gravar
            `;
            this.liveStatus.style.display = 'none';
            this.isRecording = false;
            
            // Auto-save quando parar de gravar
            if (this.currentTranscript.trim()) {
                this.saveTranscript();
            }
        } else {
            const placeholder = this.transcriptText.querySelector('.placeholder');
            if (placeholder) placeholder.remove();

            this.recognition.lang = this.languageSelect.value;
            this.recognition.start();
            this.startBtn.innerHTML = `
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="6" y="6" width="12" height="12"/>
                </svg>
                Parar
            `;
            this.liveStatus.style.display = 'flex';
            this.isRecording = true;
        }
    }

    updateTranscriptDisplay(final, interim) {
        const placeholder = this.transcriptText.querySelector('.placeholder');
        if (placeholder) placeholder.remove();

        this.transcriptText.innerHTML = final + 
            (interim ? `<span style="color: #999; font-style: italic;">${interim}</span>` : '');
        
        // Apply highlight markers
        this.applyHighlightMarkers();
        
        // Live translation
        if (document.getElementById('live-translation-toggle')?.checked) {
            this.translateLive(final);
        }
        
        // Auto-detect questions
        this.detectQuestions(final);
    }

    async enhanceRealtimeText() {
        try {
            const response = await fetch('/api/transcription/enhance-realtime', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    partialText: this.currentTranscript,
                    language: this.languageSelect.value
                })
            });

            const data = await response.json();
            if (data.enhanced) {
                this.currentTranscript = data.enhanced;
            }
        } catch (error) {
            console.error('Error enhancing text:', error);
        }
    }

    openTranslationModal() {
        document.getElementById('translation-modal').style.display = 'flex';
    }

    async handleAIAction(action) {
        const transcript = this.currentTranscript.trim();
        if (!transcript) {
            alert('Não há transcrição para processar!');
            return;
        }

        // Aplicar marcadores (converter **texto** em destaque)
        this.applyHighlightMarkers();

        // Get toggle states
        const useThinking = document.getElementById('transcript-thinking-toggle')?.checked || false;
        const useSearch = document.getElementById('transcript-search-toggle')?.checked || false;

        // Get target language for translation
        let targetLang = null;
        if (action === 'translate') {
            targetLang = document.getElementById('translate-target-lang').value;
        }

        try {
            // Disable all buttons during processing
            const buttons = document.querySelectorAll('.ai-tool-btn');
            buttons.forEach(btn => btn.disabled = true);
            
            this.aiResponse.innerHTML = '<div style="text-align: center; color: var(--accent-color);">🤖 Processando...</div>';

            const response = await fetch('/api/transcription/process', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    text: transcript,
                    language: this.languageSelect.value,
                    action,
                    useThinking,
                    useSearch,
                    targetLang
                })
            });

            const data = await response.json();
            
            if (data.error) {
                this.aiResponse.innerHTML = `<div style="color: var(--error-color);">❌ Erro: ${data.error}</div>`;
            } else if (data.result) {
                // Format result based on action
                let formattedResult = data.result;
                
                if (action === 'keywords' || action === 'topics' || action === 'entities') {
                    // Format lists better
                    formattedResult = formattedResult.replace(/\n/g, '<br>');
                } else if (action === 'action-items') {
                    formattedResult = formattedResult.replace(/\n/g, '<br>');
                } else {
                    formattedResult = formattedResult.replace(/\n\n/g, '</p><p>').replace(/\n/g, '<br>');
                    formattedResult = '<p>' + formattedResult + '</p>';
                }
                
                // Display thinking if present
                let thinkingHtml = '';
                if (data.thinking && data.thinking.trim()) {
                    const thinkingId = 'thinking-' + Date.now();
                    thinkingHtml = `
                        <div class="thinking-container" id="container-${thinkingId}">
                            <button class="thinking-toggle" onclick="document.getElementById('container-${thinkingId}').classList.toggle('expanded')">
                                <span class="thinking-icon">⟩</span>
                                <span class="thinking-label">Pensamento do Gemini</span>
                            </button>
                            <div class="thinking-content" id="${thinkingId}">
                                ${data.thinking.replace(/\n/g, '<br>')}
                            </div>
                        </div>
                    `;
                }
                
                this.aiResponse.innerHTML = thinkingHtml + formattedResult;
                
                // Save to history
                this.saveToAIToolHistory(action, formattedResult, data.thinking);
            } else {
                this.aiResponse.innerHTML = '<div style="color: var(--text-tertiary);">Sem resultado</div>';
            }
        } catch (error) {
            console.error('Erro:', error);
            if (error.message && error.message.includes('429')) {
                this.aiResponse.innerHTML = `<div style="color: var(--error-color);">⚠️ Limite de requisições atingido. Aguarde 30 segundos e tente novamente. Use menos ferramentas de IA de uma vez.</div>`;
            } else {
                this.aiResponse.innerHTML = `<div style="color: var(--error-color);">❌ Erro ao processar: ${error.message}</div>`;
            }
        } finally {
            // Re-enable buttons
            const buttons = document.querySelectorAll('.ai-tool-btn');
            buttons.forEach(btn => btn.disabled = false);
        }
    }

    async sendChatMessage() {
        const input = document.getElementById('transcript-chat-input');
        const message = input.value.trim();
        if (!message) return;

        const messagesContainer = document.getElementById('transcript-chat-messages');
        const welcome = messagesContainer.querySelector('.chat-welcome');
        if (welcome) welcome.remove();

        // Get toggle states
        const useThinking = document.getElementById('transcript-thinking-toggle')?.checked || false;
        const useSearch = document.getElementById('transcript-search-toggle')?.checked || false;

        // Add user message
        this.addChatMessage('user', message);
        input.value = '';

        try {
            const response = await fetch('/api/transcription/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    message,
                    transcriptContext: this.currentTranscript,
                    history: this.chatMessages,
                    useThinking,
                    useSearch
                })
            });

            const data = await response.json();
            if (data.error) {
                this.addChatMessage('ai', 'Erro: ' + data.error);
            } else {
                this.addChatMessage('ai', data.response, data.thinking);
            }
        } catch (error) {
            console.error('Error in chat:', error);
            this.addChatMessage('ai', 'Erro ao processar sua pergunta: ' + error.message);
        }
    }

    addChatMessage(role, content, thinking = null) {
        const messagesContainer = document.getElementById('transcript-chat-messages');
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${role}`;
        
        if (role === 'ai' && thinking && thinking.trim()) {
            const thinkingId = 'chat-thinking-' + Date.now();
            messageDiv.innerHTML = `
                <div class="thinking-container" id="container-${thinkingId}">
                    <button class="thinking-toggle" onclick="document.getElementById('container-${thinkingId}').classList.toggle('expanded')">
                        <span class="thinking-icon">⟩</span>
                        <span class="thinking-label">Pensamento</span>
                    </button>
                    <div class="thinking-content" id="${thinkingId}">
                        ${thinking.replace(/\n/g, '<br>')}
                    </div>
                </div>
                <div class="message-text">${content.replace(/\n/g, '<br>')}</div>
            `;
        } else {
            messageDiv.textContent = content;
        }
        
        messagesContainer.appendChild(messageDiv);
        messagesContainer.scrollTop = messagesContainer.scrollHeight;

        this.chatMessages.push({ role, content });
        
        // Salvar no histórico compartilhado
        const chatHistory = JSON.parse(localStorage.getItem('shared-chat-history') || '[]');
        const existingTranscript = chatHistory.find(item => item.type === 'transcript-active');
        
        if (existingTranscript) {
            existingTranscript.messages = this.chatMessages;
            existingTranscript.timestamp = Date.now();
            existingTranscript.date = new Date().toLocaleString();
        } else {
            chatHistory.unshift({
                type: 'transcript-active',
                messages: this.chatMessages,
                timestamp: Date.now(),
                date: new Date().toLocaleString()
            });
        }
        
        if (chatHistory.length > 50) chatHistory.splice(50);
        localStorage.setItem('shared-chat-history', JSON.stringify(chatHistory));
    }

    saveToAIToolHistory(action, result, thinking) {
        const historyKey = 'ai-tool-history';
        const history = JSON.parse(localStorage.getItem(historyKey) || '[]');
        
        history.unshift({
            action,
            result,
            thinking,
            timestamp: Date.now(),
            date: new Date().toLocaleString()
        });
        
        // Keep only last 50 items
        if (history.length > 50) {
            history.splice(50);
        }
        
        localStorage.setItem(historyKey, JSON.stringify(history));
    }

    showAIToolHistory() {
        const historyKey = 'ai-tool-history';
        const history = JSON.parse(localStorage.getItem(historyKey) || '[]');
        
        if (history.length === 0) {
            alert('Nenhum histórico de ferramentas AI encontrado.');
            return;
        }
        
        const actionNames = {
            'improve': 'Melhorar Texto',
            'summarize': 'Resumir',
            'keywords': 'Palavras-chave',
            'questions': 'Gerar Perguntas',
            'translate': 'Traduzir',
            'topics': 'Identificar Tópicos',
            'sentiment': 'Análise de Sentimento',
            'entities': 'Entidades',
            'action-items': 'Itens de Ação',
            'minutes': 'Ata de Reunião'
        };
        
        const historyHtml = history.map((item, index) => `
            <div class="history-item-card" onclick="transcription.loadFromAIToolHistory(${index})">
                <div class="history-item-header">
                    <strong>${actionNames[item.action] || item.action}</strong>
                    <span style="font-size: 12px; color: var(--text-tertiary);">${item.date}</span>
                </div>
                <div class="history-item-preview">${item.result.substring(0, 100)}...</div>
            </div>
        `).join('');
        
        this.aiResponse.innerHTML = `
            <div style="margin-bottom: 16px;">
                <button class="btn-small" onclick="transcription.clearAIToolResponse()" style="margin-right: 8px;">← Voltar</button>
                <button class="btn-small" onclick="transcription.clearAIToolHistory()">Limpar Histórico</button>
            </div>
            <div class="history-grid">${historyHtml}</div>
        `;
    }

    loadFromAIToolHistory(index) {
        const historyKey = 'ai-tool-history';
        const history = JSON.parse(localStorage.getItem(historyKey) || '[]');
        const item = history[index];
        
        if (!item) return;
        
        let thinkingHtml = '';
        if (item.thinking && item.thinking.trim()) {
            const thinkingId = 'history-thinking-' + Date.now();
            thinkingHtml = `
                <div class="thinking-container" id="container-${thinkingId}">
                    <button class="thinking-toggle" onclick="document.getElementById('container-${thinkingId}').classList.toggle('expanded')">
                        <span class="thinking-icon">⟩</span>
                        <span class="thinking-label">Pensamento do Gemini</span>
                    </button>
                    <div class="thinking-content" id="${thinkingId}">
                        ${item.thinking.replace(/\n/g, '<br>')}
                    </div>
                </div>
            `;
        }
        
        this.aiResponse.innerHTML = `
            <div style="margin-bottom: 16px;">
                <button class="btn-small" onclick="transcription.showAIToolHistory()">← Voltar ao Histórico</button>
            </div>
            ${thinkingHtml}
            ${item.result}
        `;
    }

    clearAIToolResponse() {
        this.aiResponse.innerHTML = '';
    }

    clearAIToolHistory() {
        if (confirm('Deseja realmente limpar todo o histórico de ferramentas AI?')) {
            localStorage.removeItem('ai-tool-history');
            this.aiResponse.innerHTML = '';
            alert('Histórico limpo com sucesso!');
        }
    }

    async saveTranscript() {
        if (!this.currentTranscript.trim()) {
            alert('Não há transcrição para salvar!');
            return;
        }

        const preview = this.currentTranscript.substring(0, 50);
        const transcript = {
            id: Date.now().toString(),
            text: this.currentTranscript,
            content: this.currentTranscript,
            language: this.languageSelect.value,
            date: new Date().toISOString(),
            title: `🎤 ${preview}${this.currentTranscript.length > 50 ? '...' : ''}`,
            type: 'transcription',
            timestamp: Date.now(),
            lastModified: new Date().toISOString()
        };

        try {
            // Salvar como documento para aparecer em "Meus Documentos"
            await this.storage.save('documents', transcript);
            alert('Transcrição salva com sucesso!');
        } catch (error) {
            console.error('Erro ao salvar:', error);
            alert('Erro ao salvar transcrição');
        }
    }

    async showHistory() {
        const modal = document.getElementById('history-modal');
        const listContainer = document.getElementById('history-list');

        const transcriptions = await this.storage.getAll('transcriptions');

        if (transcriptions.length === 0) {
            listContainer.innerHTML = '<p style="text-align: center; color: var(--text-tertiary); padding: 40px;">Nenhuma transcrição salva</p>';
        } else {
            listContainer.innerHTML = transcriptions.reverse().map(t => `
                <div class="history-item" data-id="${t.id}">
                    <div class="history-item-header">
                        <div class="history-item-title">${t.title}</div>
                        <div class="history-item-date">${new Date(t.date).toLocaleString()}</div>
                    </div>
                    <div class="history-item-preview">${t.text.substring(0, 150)}...</div>
                    <div class="history-item-actions">
                        <button onclick="transcription.loadHistoryItem(${t.id})">Carregar</button>
                        <button onclick="transcription.deleteHistoryItem(${t.id})">Excluir</button>
                    </div>
                </div>
            `).join('');
        }

        modal.style.display = 'flex';
    }

    async loadHistoryItem(id) {
        const transcript = await this.storage.get('transcriptions', id);
        if (transcript) {
            this.currentTranscript = transcript.text;
            this.updateTranscriptDisplay(this.currentTranscript, '');
            this.languageSelect.value = transcript.language;
            document.getElementById('history-modal').style.display = 'none';
        }
    }

    async deleteHistoryItem(id) {
        if (confirm('Deseja excluir esta transcrição?')) {
            await this.storage.delete('transcriptions', id);
            this.showHistory();
        }
    }

    exportTranscript() {
        const text = this.currentTranscript;
        if (!text.trim()) {
            alert('Não há transcrição para exportar!');
            return;
        }

        const blob = new Blob([text], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `transcricao-${Date.now()}.txt`;
        a.click();
        URL.revokeObjectURL(url);
    }

    // Dicionário offline multilíngue expandido
    getDictionary() {
        return {
            // Português - Inglês
            'pt-en': {
                'olá': 'hello', 'oi': 'hi', 'tchau': 'bye', 'adeus': 'goodbye',
                'bom': 'good', 'boa': 'good', 'dia': 'day', 'tarde': 'afternoon', 'noite': 'night',
                'obrigado': 'thank you', 'obrigada': 'thank you', 'por favor': 'please',
                'sim': 'yes', 'não': 'no', 'talvez': 'maybe',
                'hoje': 'today', 'ontem': 'yesterday', 'amanhã': 'tomorrow',
                'agora': 'now', 'depois': 'later', 'antes': 'before',
                'tudo': 'everything', 'bem': 'well', 'muito': 'very', 'pouco': 'little',
                'casa': 'house', 'trabalho': 'work', 'escola': 'school', 'família': 'family',
                'amigo': 'friend', 'amor': 'love', 'tempo': 'time', 'vida': 'life',
                'mundo': 'world', 'pessoa': 'person', 'coisa': 'thing', 'lugar': 'place',
                'teste': 'test', 'livro': 'book', 'carro': 'car', 'comida': 'food', 'água': 'water',
                'gato': 'cat', 'cachorro': 'dog', 'rato': 'mouse', 'animal': 'animal',
                'roedor': 'rodent', 'camundongo': 'mouse', 'de': 'of', 'e': 'and',
                'ou': 'or', 'mas': 'but', 'porque': 'because', 'quando': 'when',
                'onde': 'where', 'como': 'how', 'quem': 'who', 'que': 'what',
                'este': 'this', 'esse': 'that', 'aquele': 'that', 'meu': 'my',
                'seu': 'your', 'nosso': 'our', 'deles': 'their', 'dela': 'her',
                'dele': 'his', 'fazer': 'do', 'ir': 'go', 'vir': 'come', 'ver': 'see',
                'falar': 'speak', 'dizer': 'say', 'saber': 'know', 'poder': 'can',
                'querer': 'want', 'precisar': 'need', 'ter': 'have', 'ser': 'be',
                'estar': 'be', 'grande': 'big', 'pequeno': 'small', 'novo': 'new',
                'velho': 'old', 'jovem': 'young', 'bonito': 'beautiful', 'feio': 'ugly'
            },
            'en-pt': {
                'hello': 'olá', 'hi': 'oi', 'bye': 'tchau', 'goodbye': 'adeus',
                'good': 'bom', 'day': 'dia', 'afternoon': 'tarde', 'night': 'noite',
                'thank you': 'obrigado', 'please': 'por favor',
                'yes': 'sim', 'no': 'não', 'maybe': 'talvez',
                'today': 'hoje', 'yesterday': 'ontem', 'tomorrow': 'amanhã',
                'now': 'agora', 'later': 'depois', 'before': 'antes',
                'everything': 'tudo', 'well': 'bem', 'very': 'muito', 'little': 'pouco',
                'house': 'casa', 'work': 'trabalho', 'school': 'escola', 'family': 'família',
                'friend': 'amigo', 'love': 'amor', 'time': 'tempo', 'life': 'vida',
                'world': 'mundo', 'person': 'pessoa', 'thing': 'coisa', 'place': 'lugar',
                'test': 'teste', 'book': 'livro', 'car': 'carro', 'food': 'comida', 'water': 'água',
                'cat': 'gato', 'dog': 'cachorro', 'mouse': 'rato', 'animal': 'animal',
                'rodent': 'roedor', 'of': 'de', 'and': 'e', 'or': 'ou', 'but': 'mas',
                'because': 'porque', 'when': 'quando', 'where': 'onde', 'how': 'como',
                'who': 'quem', 'what': 'que', 'this': 'este', 'that': 'esse',
                'my': 'meu', 'your': 'seu', 'our': 'nosso', 'their': 'deles',
                'her': 'dela', 'his': 'dele', 'do': 'fazer', 'go': 'ir', 'come': 'vir',
                'see': 'ver', 'speak': 'falar', 'say': 'dizer', 'know': 'saber',
                'can': 'poder', 'want': 'querer', 'need': 'precisar', 'have': 'ter',
                'be': 'ser', 'big': 'grande', 'small': 'pequeno', 'new': 'novo',
                'old': 'velho', 'young': 'jovem', 'beautiful': 'bonito', 'ugly': 'feio'
            },
            // Português - Espanhol
            'pt-es': {
                'olá': 'hola', 'oi': 'hola', 'tchau': 'adiós', 'adeus': 'adiós',
                'bom': 'bueno', 'boa': 'buena', 'dia': 'día', 'tarde': 'tarde', 'noite': 'noche',
                'obrigado': 'gracias', 'obrigada': 'gracias', 'por favor': 'por favor',
                'sim': 'sí', 'não': 'no', 'talvez': 'quizás',
                'hoje': 'hoy', 'ontem': 'ayer', 'amanhã': 'mañana',
                'agora': 'ahora', 'depois': 'después', 'antes': 'antes',
                'tudo': 'todo', 'bem': 'bien', 'muito': 'mucho', 'pouco': 'poco',
                'casa': 'casa', 'trabalho': 'trabajo', 'escola': 'escuela', 'família': 'familia',
                'amigo': 'amigo', 'amor': 'amor', 'tempo': 'tiempo', 'vida': 'vida',
                'mundo': 'mundo', 'pessoa': 'persona', 'coisa': 'cosa', 'lugar': 'lugar',
                'teste': 'prueba', 'livro': 'libro', 'carro': 'coche', 'comida': 'comida', 'água': 'agua'
            },
            'es-pt': {
                'hola': 'olá', 'adiós': 'tchau',
                'bueno': 'bom', 'buena': 'boa', 'día': 'dia', 'tarde': 'tarde', 'noche': 'noite',
                'gracias': 'obrigado', 'por favor': 'por favor',
                'sí': 'sim', 'no': 'não', 'quizás': 'talvez',
                'hoy': 'hoje', 'ayer': 'ontem', 'mañana': 'amanhã',
                'ahora': 'agora', 'después': 'depois', 'antes': 'antes',
                'todo': 'tudo', 'bien': 'bem', 'mucho': 'muito', 'poco': 'pouco',
                'casa': 'casa', 'trabajo': 'trabalho', 'escuela': 'escola', 'familia': 'família',
                'amigo': 'amigo', 'amor': 'amor', 'tiempo': 'tempo', 'vida': 'vida',
                'mundo': 'mundo', 'persona': 'pessoa', 'cosa': 'coisa', 'lugar': 'lugar',
                'prueba': 'teste', 'libro': 'livro', 'coche': 'carro', 'comida': 'comida', 'agua': 'água'
            },
            // Português - Francês
            'pt-fr': {
                'olá': 'bonjour', 'oi': 'salut', 'tchau': 'au revoir', 'adeus': 'adieu',
                'bom': 'bon', 'boa': 'bonne', 'dia': 'jour', 'tarde': 'après-midi', 'noite': 'nuit',
                'obrigado': 'merci', 'obrigada': 'merci', 'por favor': "s'il vous plaît",
                'sim': 'oui', 'não': 'non', 'talvez': 'peut-être',
                'hoje': "aujourd'hui", 'ontem': 'hier', 'amanhã': 'demain',
                'agora': 'maintenant', 'depois': 'après', 'antes': 'avant',
                'tudo': 'tout', 'bem': 'bien', 'muito': 'très', 'pouco': 'peu',
                'casa': 'maison', 'trabalho': 'travail', 'escola': 'école', 'família': 'famille',
                'amigo': 'ami', 'amor': 'amour', 'tempo': 'temps', 'vida': 'vie',
                'mundo': 'monde', 'pessoa': 'personne', 'coisa': 'chose', 'lugar': 'lieu',
                'teste': 'test', 'livro': 'livre', 'carro': 'voiture', 'comida': 'nourriture', 'água': 'eau'
            },
            'fr-pt': {
                'bonjour': 'olá', 'salut': 'oi', 'au revoir': 'tchau', 'adieu': 'adeus',
                'bon': 'bom', 'bonne': 'boa', 'jour': 'dia', 'après-midi': 'tarde', 'nuit': 'noite',
                'merci': 'obrigado', "s'il vous plaît": 'por favor',
                'oui': 'sim', 'non': 'não', 'peut-être': 'talvez',
                "aujourd'hui": 'hoje', 'hier': 'ontem', 'demain': 'amanhã',
                'maintenant': 'agora', 'après': 'depois', 'avant': 'antes',
                'tout': 'tudo', 'bien': 'bem', 'très': 'muito', 'peu': 'pouco',
                'maison': 'casa', 'travail': 'trabalho', 'école': 'escola', 'famille': 'família',
                'ami': 'amigo', 'amour': 'amor', 'temps': 'tempo', 'vie': 'vida',
                'monde': 'mundo', 'personne': 'pessoa', 'chose': 'coisa', 'lieu': 'lugar',
                'test': 'teste', 'livre': 'livro', 'voiture': 'carro', 'nourriture': 'comida', 'eau': 'água'
            },
            // Português - Alemão
            'pt-de': {
                'olá': 'hallo', 'oi': 'hi', 'tchau': 'tschüss', 'adeus': 'auf wiedersehen',
                'bom': 'gut', 'boa': 'gut', 'dia': 'tag', 'tarde': 'nachmittag', 'noite': 'nacht',
                'obrigado': 'danke', 'obrigada': 'danke', 'por favor': 'bitte',
                'sim': 'ja', 'não': 'nein', 'talvez': 'vielleicht',
                'hoje': 'heute', 'ontem': 'gestern', 'amanhã': 'morgen',
                'agora': 'jetzt', 'depois': 'später', 'antes': 'vorher',
                'tudo': 'alles', 'bem': 'gut', 'muito': 'sehr', 'pouco': 'wenig',
                'casa': 'haus', 'trabalho': 'arbeit', 'escola': 'schule', 'família': 'familie',
                'amigo': 'freund', 'amor': 'liebe', 'tempo': 'zeit', 'vida': 'leben',
                'mundo': 'welt', 'pessoa': 'person', 'coisa': 'ding', 'lugar': 'ort',
                'teste': 'test', 'livro': 'buch', 'carro': 'auto', 'comida': 'essen', 'água': 'wasser'
            },
            'de-pt': {
                'hallo': 'olá', 'hi': 'oi', 'tschüss': 'tchau', 'auf wiedersehen': 'adeus',
                'gut': 'bom', 'tag': 'dia', 'nachmittag': 'tarde', 'nacht': 'noite',
                'danke': 'obrigado', 'bitte': 'por favor',
                'ja': 'sim', 'nein': 'não', 'vielleicht': 'talvez',
                'heute': 'hoje', 'gestern': 'ontem', 'morgen': 'amanhã',
                'jetzt': 'agora', 'später': 'depois', 'vorher': 'antes',
                'alles': 'tudo', 'sehr': 'muito', 'wenig': 'pouco',
                'haus': 'casa', 'arbeit': 'trabalho', 'schule': 'escola', 'familie': 'família',
                'freund': 'amigo', 'liebe': 'amor', 'zeit': 'tempo', 'leben': 'vida',
                'welt': 'mundo', 'person': 'pessoa', 'ding': 'coisa', 'ort': 'lugar',
                'test': 'teste', 'buch': 'livro', 'auto': 'carro', 'essen': 'comida', 'wasser': 'água'
            },
            // Português - Italiano
            'pt-it': {
                'olá': 'ciao', 'oi': 'ciao', 'tchau': 'ciao', 'adeus': 'addio',
                'bom': 'buono', 'boa': 'buona', 'dia': 'giorno', 'tarde': 'pomeriggio', 'noite': 'notte',
                'obrigado': 'grazie', 'obrigada': 'grazie', 'por favor': 'per favore',
                'sim': 'sì', 'não': 'no', 'talvez': 'forse',
                'hoje': 'oggi', 'ontem': 'ieri', 'amanhã': 'domani',
                'agora': 'adesso', 'depois': 'dopo', 'antes': 'prima',
                'tudo': 'tutto', 'bem': 'bene', 'muito': 'molto', 'pouco': 'poco',
                'casa': 'casa', 'trabalho': 'lavoro', 'escola': 'scuola', 'família': 'famiglia',
                'amigo': 'amico', 'amor': 'amore', 'tempo': 'tempo', 'vida': 'vita',
                'mundo': 'mondo', 'pessoa': 'persona', 'coisa': 'cosa', 'lugar': 'luogo',
                'teste': 'test', 'livro': 'libro', 'carro': 'macchina', 'comida': 'cibo', 'água': 'acqua'
            },
            'it-pt': {
                'ciao': 'olá', 'addio': 'adeus',
                'buono': 'bom', 'buona': 'boa', 'giorno': 'dia', 'pomeriggio': 'tarde', 'notte': 'noite',
                'grazie': 'obrigado', 'per favore': 'por favor',
                'sì': 'sim', 'no': 'não', 'forse': 'talvez',
                'oggi': 'hoje', 'ieri': 'ontem', 'domani': 'amanhã',
                'adesso': 'agora', 'dopo': 'depois', 'prima': 'antes',
                'tutto': 'tudo', 'bene': 'bem', 'molto': 'muito', 'poco': 'pouco',
                'casa': 'casa', 'lavoro': 'trabalho', 'scuola': 'escola', 'famiglia': 'família',
                'amico': 'amigo', 'amore': 'amor', 'tempo': 'tempo', 'vita': 'vida',
                'mondo': 'mundo', 'persona': 'pessoa', 'cosa': 'coisa', 'luogo': 'lugar',
                'test': 'teste', 'libro': 'livro', 'macchina': 'carro', 'cibo': 'comida', 'acqua': 'água'
            },
            // Português - Russo
            'pt-ru': {
                'olá': 'привет', 'oi': 'привет', 'tchau': 'пока', 'adeus': 'до свидания',
                'bom': 'хороший', 'boa': 'хорошая', 'dia': 'день', 'tarde': 'день', 'noite': 'ночь',
                'obrigado': 'спасибо', 'obrigada': 'спасибо', 'por favor': 'пожалуйста',
                'sim': 'да', 'não': 'нет', 'talvez': 'может быть',
                'hoje': 'сегодня', 'ontem': 'вчера', 'amanhã': 'завтра',
                'agora': 'сейчас', 'depois': 'потом', 'antes': 'до',
                'tudo': 'всё', 'bem': 'хорошо', 'muito': 'очень', 'pouco': 'мало',
                'casa': 'дом', 'trabalho': 'работа', 'escola': 'школа', 'família': 'семья',
                'amigo': 'друг', 'amor': 'любовь', 'tempo': 'время', 'vida': 'жизнь',
                'mundo': 'мир', 'pessoa': 'человек', 'coisa': 'вещь', 'lugar': 'место',
                'teste': 'тест', 'livro': 'книга', 'carro': 'машина', 'comida': 'еда', 'água': 'вода'
            },
            'ru-pt': {
                'привет': 'olá', 'пока': 'tchau', 'до свидания': 'adeus',
                'хороший': 'bom', 'хорошая': 'boa', 'день': 'dia', 'ночь': 'noite',
                'спасибо': 'obrigado', 'пожалуйста': 'por favor',
                'да': 'sim', 'нет': 'não', 'может быть': 'talvez',
                'сегодня': 'hoje', 'вчера': 'ontem', 'завтра': 'amanhã',
                'сейчас': 'agora', 'потом': 'depois', 'до': 'antes',
                'всё': 'tudo', 'хорошо': 'bem', 'очень': 'muito', 'мало': 'pouco',
                'дом': 'casa', 'работа': 'trabalho', 'школа': 'escola', 'семья': 'família',
                'друг': 'amigo', 'любовь': 'amor', 'время': 'tempo', 'жизнь': 'vida',
                'мир': 'mundo', 'человек': 'pessoa', 'вещь': 'coisa', 'место': 'lugar',
                'тест': 'teste', 'книга': 'livro', 'машина': 'carro', 'еда': 'comida', 'вода': 'água'
            },
            // Inglês - Espanhol
            'en-es': {
                'hello': 'hola', 'hi': 'hola', 'bye': 'adiós', 'goodbye': 'adiós',
                'good': 'bueno', 'day': 'día', 'afternoon': 'tarde', 'night': 'noche',
                'thank you': 'gracias', 'please': 'por favor',
                'yes': 'sí', 'no': 'no', 'maybe': 'quizás',
                'today': 'hoy', 'yesterday': 'ayer', 'tomorrow': 'mañana',
                'now': 'ahora', 'later': 'después', 'before': 'antes',
                'everything': 'todo', 'well': 'bien', 'very': 'muy', 'little': 'poco',
                'house': 'casa', 'work': 'trabajo', 'school': 'escuela', 'family': 'familia',
                'friend': 'amigo', 'love': 'amor', 'time': 'tiempo', 'life': 'vida',
                'world': 'mundo', 'person': 'persona', 'thing': 'cosa', 'place': 'lugar',
                'test': 'prueba', 'book': 'libro', 'car': 'coche', 'food': 'comida', 'water': 'agua'
            },
            'es-en': {
                'hola': 'hello', 'adiós': 'goodbye',
                'bueno': 'good', 'día': 'day', 'tarde': 'afternoon', 'noche': 'night',
                'gracias': 'thank you', 'por favor': 'please',
                'sí': 'yes', 'no': 'no', 'quizás': 'maybe',
                'hoy': 'today', 'ayer': 'yesterday', 'mañana': 'tomorrow',
                'ahora': 'now', 'después': 'later', 'antes': 'before',
                'todo': 'everything', 'bien': 'well', 'muy': 'very', 'poco': 'little',
                'casa': 'house', 'trabajo': 'work', 'escuela': 'school', 'familia': 'family',
                'amigo': 'friend', 'amor': 'love', 'tiempo': 'time', 'vida': 'life',
                'mundo': 'world', 'persona': 'person', 'cosa': 'thing', 'lugar': 'place',
                'prueba': 'test', 'libro': 'book', 'coche': 'car', 'comida': 'food', 'agua': 'water'
            }
        };
    }

    // Extrair palavra entre aspas da resposta da IA
    extractWordFromAI(text) {
        const match = text.match(/"([^"]+)"/);
        return match ? match[1] : text;
    }

    // Dicionário expandido bidirecional para ferramentas
    getToolDictionary() {
        return {
            'pt': {
                'synonyms': {
                    'bom': ['ótimo', 'excelente', 'positivo', 'agradável'],
                    'casa': ['residência', 'lar', 'moradia', 'domicílio'],
                    'trabalho': ['emprego', 'ocupação', 'serviço', 'labor'],
                    'feliz': ['alegre', 'contente', 'satisfeito'],
                    'rápido': ['veloz', 'ágil', 'ligeiro']
                },
                'antonyms': {
                    'bom': ['ruim', 'mal', 'negativo'],
                    'sim': ['não'],
                    'hoje': ['ontem', 'amanhã'],
                    'feliz': ['triste', 'infeliz'],
                    'rápido': ['lento', 'devagar']
                },
                'definitions': {
                    'casa': 'Edifício destinado à habitação; residência, lar.',
                    'trabalho': 'Atividade profissional; emprego, ocupação.',
                    'amor': 'Sentimento de afeição profunda; carinho.',
                    'feliz': 'Que sente ou expressa felicidade; contente, alegre.'
                },
                'examples': {
                    'casa': ['Eu vou para casa.', 'Minha casa é grande.'],
                    'trabalho': ['Vou ao trabalho de manhã.', 'O trabalho está difícil.'],
                    'feliz': ['Estou muito feliz hoje.', 'Ela ficou feliz com a notícia.']
                }
            },
            'en': {
                'synonyms': {
                    'good': ['great', 'excellent', 'positive', 'pleasant'],
                    'house': ['home', 'residence', 'dwelling'],
                    'work': ['job', 'occupation', 'employment'],
                    'happy': ['joyful', 'cheerful', 'glad'],
                    'fast': ['quick', 'rapid', 'swift']
                },
                'antonyms': {
                    'good': ['bad', 'poor', 'negative'],
                    'yes': ['no'],
                    'today': ['yesterday', 'tomorrow'],
                    'happy': ['sad', 'unhappy'],
                    'fast': ['slow']
                },
                'definitions': {
                    'house': 'A building for human habitation; a residence.',
                    'work': 'Activity involving mental or physical effort; employment.',
                    'love': 'An intense feeling of deep affection.',
                    'happy': 'Feeling or showing pleasure or contentment.'
                },
                'examples': {
                    'house': ['I am going home.', 'My house is big.'],
                    'work': ['I go to work in the morning.', 'Work is difficult.'],
                    'happy': ['I am very happy today.', 'She was happy with the news.']
                }
            }
        };
    }

    // Handle translation modal tools com IA - AMBOS OS IDIOMAS
    async handleTranslationTool(tool) {
        const word = document.getElementById('translation-word-input').value.trim();
        const sourceLang = document.getElementById('translation-source-lang').value;
        const targetLang = document.getElementById('translation-target-lang-modal').value;
        const resultArea = document.getElementById('translation-result');

        if (!word) {
            resultArea.innerHTML = '<div class="translation-placeholder"><p>Digite uma palavra primeiro</p></div>';
            return;
        }

        const dict = this.getDictionary();
        const toolDict = this.getToolDictionary();
        const dictKey = `${sourceLang}-${targetLang}`;
        const lowerWord = word.toLowerCase();

        let result = '';
        resultArea.innerHTML = '<div style="text-align: center; color: var(--accent-color);">⏳ Processando...</div>';

        const langMap = {
            'pt': 'português', 'en': 'inglês', 'es': 'espanhol',
            'fr': 'francês', 'de': 'alemão', 'it': 'italiano',
            'ru': 'russo', 'ja': 'japonês', 'zh': 'chinês'
        };

        try {
            switch (tool) {
                case 'translate':
                    const translation = dict[dictKey]?.[lowerWord];
                    if (translation) {
                        result = `<div class="translation-result-item"><strong>Tradução:</strong> ${translation}</div>`;
                    } else {
                        const aiResponse = await this.callTranslationAPI(`Traduza apenas a palavra "${word}" de ${langMap[sourceLang]} para ${langMap[targetLang]}. Responda APENAS com a tradução entre aspas.`);
                        const extracted = this.extractWordFromAI(aiResponse);
                        result = `<div class="translation-result-item"><strong>Tradução:</strong> ${extracted}</div>`;
                    }
                    break;

                case 'synonyms':
                    // Obter sinônimos diretamente no idioma de origem
                    const sourceSyns = await this.callTranslationAPI(`Liste exatamente 3 sinônimos para "${word}" em ${langMap[sourceLang]}. Use apenas palavras simples. Formato: palavra1, palavra2, palavra3`);
                    
                    // Traduzir a palavra para o idioma destino
                    const targetWord = dict[dictKey]?.[lowerWord] || this.extractWordFromAI(await this.callTranslationAPI(`Traduza "${word}" para ${langMap[targetLang]}. Apenas a palavra traduzida entre aspas.`));
                    
                    // Obter sinônimos no idioma de destino da palavra traduzida
                    const targetSyns = await this.callTranslationAPI(`Liste exatamente 3 sinônimos para "${targetWord}" em ${langMap[targetLang]}. Use apenas palavras simples. Formato: palavra1, palavra2, palavra3`);
                    
                    // Processar listas
                    const cleanSourceSyns = sourceSyns.replace(/[.!?]/g, '').trim().split(/[,\n]/).map(s => s.trim()).filter(s => s && s.length > 0).slice(0, 3);
                    const cleanTargetSyns = targetSyns.replace(/[.!?]/g, '').trim().split(/[,\n]/).map(s => s.trim()).filter(s => s && s.length > 0).slice(0, 3);
                    
                    result = `
                        <div class="translation-result-item">
                            <strong>Sinônimos em ${langMap[sourceLang]}:</strong>
                            <ul>${cleanSourceSyns.map(s => `<li>${s}</li>`).join('')}</ul>
                        </div>
                        <div class="translation-result-item">
                            <strong>Sinônimos em ${langMap[targetLang]}:</strong>
                            <ul>${cleanTargetSyns.map(s => `<li>${s}</li>`).join('')}</ul>
                        </div>
                    `;
                    break;

                case 'antonyms':
                    // Obter antônimos no idioma de origem
                    const sourceAnts = await this.callTranslationAPI(`Liste 2 antônimos curtos para a palavra "${word}" em ${langMap[sourceLang]}. Responda APENAS com as palavras separadas por vírgula, sem explicações.`);
                    
                    // Traduzir a palavra primeiro
                    const targetWordAnt = dict[dictKey]?.[lowerWord] || this.extractWordFromAI(await this.callTranslationAPI(`Traduza apenas a palavra "${word}" de ${langMap[sourceLang]} para ${langMap[targetLang]}. Responda APENAS com a tradução entre aspas.`));
                    
                    // Obter antônimos no idioma de destino
                    const targetAnts = await this.callTranslationAPI(`Liste 2 antônimos curtos para a palavra "${targetWordAnt}" em ${langMap[targetLang]}. Responda APENAS com as palavras separadas por vírgula, sem explicações.`);
                    
                    // Limpar e processar as listas
                    const cleanSourceAnts = sourceAnts.replace(/[.!?]/g, '').split(/[,\n]/).filter(a => a.trim()).slice(0, 2);
                    const cleanTargetAnts = targetAnts.replace(/[.!?]/g, '').split(/[,\n]/).filter(a => a.trim()).slice(0, 2);
                    
                    result = `
                        <div class="translation-result-item">
                            <strong>Antônimos em ${langMap[sourceLang]}:</strong>
                            <ul>${cleanSourceAnts.map(a => `<li>${a.trim()}</li>`).join('')}</ul>
                        </div>
                        <div class="translation-result-item">
                            <strong>Antônimos em ${langMap[targetLang]}:</strong>
                            <ul>${cleanTargetAnts.map(a => `<li>${a.trim()}</li>`).join('')}</ul>
                        </div>
                    `;
                    break;

                case 'definition':
                    const sourceDef = await this.callTranslationAPI(`Defina "${word}" em ${langMap[sourceLang]} (1 linha).`);
                    const targetWordDef = dict[dictKey]?.[lowerWord] || await this.callTranslationAPI(`Traduza "${word}" para ${langMap[targetLang]}. Apenas a palavra.`);
                    const targetDef = await this.callTranslationAPI(`Defina "${targetWordDef}" em ${langMap[targetLang]} (1 linha).`);
                    
                    result = `
                        <div class="translation-result-item">
                            <strong>Definição em ${langMap[sourceLang]}:</strong><p>${sourceDef}</p>
                        </div>
                        <div class="translation-result-item">
                            <strong>Definição em ${langMap[targetLang]}:</strong><p>${targetDef}</p>
                        </div>
                    `;
                    break;

                case 'examples':
                    const sourceEx = await this.callTranslationAPI(`Dê 2 exemplos usando "${word}" em ${langMap[sourceLang]}. Uma frase por linha.`);
                    const targetWordEx = dict[dictKey]?.[lowerWord] || await this.callTranslationAPI(`Traduza "${word}" para ${langMap[targetLang]}. Apenas a palavra.`);
                    const targetEx = await this.callTranslationAPI(`Dê 2 exemplos usando "${targetWordEx}" em ${langMap[targetLang]}. Uma frase por linha.`);
                    
                    result = `
                        <div class="translation-result-item">
                            <strong>Exemplos em ${langMap[sourceLang]}:</strong>
                            <ul>${sourceEx.split('\n').filter(e => e.trim()).map(e => `<li>${e.trim()}</li>`).join('')}</ul>
                        </div>
                        <div class="translation-result-item">
                            <strong>Exemplos em ${langMap[targetLang]}:</strong>
                            <ul>${targetEx.split('\n').filter(e => e.trim()).map(e => `<li>${e.trim()}</li>`).join('')}</ul>
                        </div>
                    `;
                    break;

                case 'conjugation':
                    const sourceConj = await this.callTranslationAPI(`Conjugue "${word}" no presente em ${langMap[sourceLang]}. Liste: eu, tu/você, ele/ela.`);
                    const targetWordConj = dict[dictKey]?.[lowerWord] || await this.callTranslationAPI(`Traduza "${word}" para ${langMap[targetLang]}. Apenas a palavra.`);
                    const targetConj = await this.callTranslationAPI(`Conjugue "${targetWordConj}" no presente em ${langMap[targetLang]}. Liste: I, you, he/she.`);
                    
                    result = `
                        <div class="translation-result-item">
                            <strong>Conjugação em ${langMap[sourceLang]}:</strong><p>${sourceConj.replace(/\n/g, '<br>')}</p>
                        </div>
                        <div class="translation-result-item">
                            <strong>Conjugação em ${langMap[targetLang]}:</strong><p>${targetConj.replace(/\n/g, '<br>')}</p>
                        </div>
                    `;
                    break;

                case 'plural':
                    const sourcePlural = await this.callTranslationAPI(`Plural de "${word}" em ${langMap[sourceLang]}. Apenas a palavra.`);
                    const targetWordPlural = dict[dictKey]?.[lowerWord] || await this.callTranslationAPI(`Traduza "${word}" para ${langMap[targetLang]}. Apenas a palavra.`);
                    const targetPlural = await this.callTranslationAPI(`Plural de "${targetWordPlural}" em ${langMap[targetLang]}. Apenas a palavra.`);
                    
                    result = `
                        <div class="translation-result-item">
                            <strong>Plural em ${langMap[sourceLang]}:</strong> ${sourcePlural.trim()}
                        </div>
                        <div class="translation-result-item">
                            <strong>Plural em ${langMap[targetLang]}:</strong> ${targetPlural.trim()}
                        </div>
                    `;
                    break;

                case 'pronunciation':
                    const sourcePron = await this.callTranslationAPI(`Forneça a pronúncia IPA (Alfabeto Fonético Internacional) da palavra "${word}" em ${langMap[sourceLang]}. Responda apenas com o IPA entre colchetes [].`);
                    const targetWordPron = dict[dictKey]?.[lowerWord] || this.extractWordFromAI(await this.callTranslationAPI(`Traduza "${word}" para ${langMap[targetLang]}. Apenas a palavra entre aspas.`));
                    const targetPron = await this.callTranslationAPI(`Forneça a pronúncia IPA (Alfabeto Fonético Internacional) da palavra "${targetWordPron}" em ${langMap[targetLang]}. Responda apenas com o IPA entre colchetes [].`);
                    
                    result = `
                        <div class="translation-result-item">
                            <strong>Palavra:</strong> ${word}<br>
                            <strong>Pronúncia IPA:</strong> ${sourcePron}
                        </div>
                        <div class="translation-result-item">
                            <strong>Palavra:</strong> ${targetWordPron}<br>
                            <strong>Pronúncia IPA:</strong> ${targetPron}
                        </div>
                    `;
                    break;

                case 'idioms':
                    const sourceIdioms = await this.callTranslationAPI(`Liste 2 expressões com "${word}" em ${langMap[sourceLang]}.`);
                    const targetWordIdioms = dict[dictKey]?.[lowerWord] || await this.callTranslationAPI(`Traduza "${word}" para ${langMap[targetLang]}. Apenas a palavra.`);
                    const targetIdioms = await this.callTranslationAPI(`Liste 2 expressões com "${targetWordIdioms}" em ${langMap[targetLang]}.`);
                    
                    result = `
                        <div class="translation-result-item">
                            <strong>Expressões em ${langMap[sourceLang]}:</strong><p>${sourceIdioms.replace(/\n/g, '<br>')}</p>
                        </div>
                        <div class="translation-result-item">
                            <strong>Expressões em ${langMap[targetLang]}:</strong><p>${targetIdioms.replace(/\n/g, '<br>')}</p>
                        </div>
                    `;
                    break;

                case 'related':
                    // Obter palavras relacionadas no idioma de origem
                    const sourceRelated = await this.callTranslationAPI(`Liste 3 palavras relacionadas curtas a "${word}" em ${langMap[sourceLang]}. Responda APENAS com as palavras separadas por vírgula, sem explicações.`);
                    
                    // Traduzir a palavra primeiro
                    const targetWordRelated = dict[dictKey]?.[lowerWord] || this.extractWordFromAI(await this.callTranslationAPI(`Traduza apenas a palavra "${word}" de ${langMap[sourceLang]} para ${langMap[targetLang]}. Responda APENAS com a tradução entre aspas.`));
                    
                    // Obter palavras relacionadas no idioma de destino
                    const targetRelated = await this.callTranslationAPI(`Liste 3 palavras relacionadas curtas a "${targetWordRelated}" em ${langMap[targetLang]}. Responda APENAS com as palavras separadas por vírgula, sem explicações.`);
                    
                    // Limpar e processar as listas
                    const cleanSourceRelated = sourceRelated.replace(/[.!?]/g, '').split(/[,\n]/).filter(r => r.trim()).slice(0, 3);
                    const cleanTargetRelated = targetRelated.replace(/[.!?]/g, '').split(/[,\n]/).filter(r => r.trim()).slice(0, 3);
                    
                    result = `
                        <div class="translation-result-item">
                            <strong>Relacionadas em ${langMap[sourceLang]}:</strong>
                            <ul>${cleanSourceRelated.map(r => `<li>${r.trim()}</li>`).join('')}</ul>
                        </div>
                        <div class="translation-result-item">
                            <strong>Relacionadas em ${langMap[targetLang]}:</strong>
                            <ul>${cleanTargetRelated.map(r => `<li>${r.trim()}</li>`).join('')}</ul>
                        </div>
                    `;
                    break;
            }

            resultArea.innerHTML = result;
        } catch (error) {
            console.error('Erro na ferramenta de tradução:', error);
            resultArea.innerHTML = '<div style="color: var(--error-color);">❌ Erro ao processar</div>';
        }
    }

    // Chamar API de tradução/NLP
    async callTranslationAPI(prompt) {
        const response = await fetch('/api/transcription/process', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                text: prompt,
                language: 'pt-BR',
                action: 'improve',
                useThinking: false,
                useSearch: false
            })
        });

        const data = await response.json();
        if (data.error) throw new Error(data.error);
        return data.result || '';
    }

    // Live translation - Hybrid (dictionary + AI)
    async translateLive(text) {
        const targetLang = document.getElementById('live-translation-lang').value;
        const translationPanel = document.getElementById('live-translation-text');
        
        if (!text || text.trim().length === 0) {
            translationPanel.innerHTML = '';
            return;
        }
        
        const dict = this.getDictionary();
        const sourceLang = this.languageSelect.value.split('-')[0]; // pt, en, es, etc
        const targetShort = targetLang.split('-')[0];
        const dictKey = `${sourceLang}-${targetShort}`;
        
        console.log('Tradução ao vivo:', { sourceLang, targetShort, dictKey, text: text.substring(0, 50) });
        
        // Se idioma origem e destino são iguais, não traduzir
        if (sourceLang === targetShort) {
            translationPanel.innerHTML = text.replace(/\n/g, '<br>');
            return;
        }
        
        // Usar IA diretamente para tradução mais precisa
        try {
            translationPanel.innerHTML = '<p style="color: var(--accent-color);">⏳ Traduzindo...</p>';
            
            const langMap = {
                'pt': 'português', 'en': 'inglês', 'es': 'espanhol',
                'fr': 'francês', 'de': 'alemão', 'it': 'italiano',
                'ru': 'russo', 'ja': 'japonês', 'zh': 'chinês'
            };
            
            const response = await fetch('/api/transcription/process', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    text: `Traduza o seguinte texto de ${langMap[sourceLang]} para ${langMap[targetShort]}. Responda APENAS com a tradução, sem explicações:\n\n${text}`,
                    language: 'pt-BR',
                    action: 'translate',
                    useThinking: false,
                    useSearch: false,
                    targetLang: targetLang
                })
            });
            
            const data = await response.json();
            if (data.result) {
                translationPanel.innerHTML = data.result.replace(/\n/g, '<br>');
            } else {
                translationPanel.innerHTML = '<p style="color: var(--error-color);">Erro na tradução</p>';
            }
        } catch (error) {
            console.error('Erro na tradução ao vivo:', error);
            translationPanel.innerHTML = `<p style="color: var(--error-color);">Erro: ${error.message}</p>`;
        }
    }

    // Auto-detect questions using NLP
    async detectQuestions(text) {
        if (!document.getElementById('auto-detect-questions-toggle')?.checked) return;
        
        try {
            const response = await fetch('/api/transcription/detect-questions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text })
            });
            
            const data = await response.json();
            if (data.questions && data.questions.length > 0) {
                // Auto-answer detected questions
                for (const question of data.questions) {
                    await this.autoAnswerQuestion(question);
                }
            }
        } catch (error) {
            console.error('Error detecting questions:', error);
        }
    }

    async autoAnswerQuestion(question) {
        const messagesContainer = document.getElementById('transcript-chat-messages');
        
        // Add question to chat
        const questionDiv = document.createElement('div');
        questionDiv.className = 'message user';
        questionDiv.innerHTML = `
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 6px; vertical-align: middle;">
                <circle cx="12" cy="12" r="5"/>
                <line x1="12" y1="1" x2="12" y2="3"/>
                <line x1="12" y1="21" x2="12" y2="23"/>
            </svg>
            <span>Detectado: ${question}</span>
        `;
        messagesContainer.appendChild(questionDiv);
        
        // Get answer
        try {
            const response = await fetch('/api/transcription/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    message: question,
                    transcriptContext: this.currentTranscript,
                    history: this.chatMessages
                })
            });
            
            const data = await response.json();
            this.addChatMessage('ai', data.response, data.thinking);
        } catch (error) {
            console.error('Error answering question:', error);
        }
    }

    // Word hover with AI context
    handleWordSelection(event) {
        const selection = window.getSelection();
        const selectedText = selection.toString().trim();
        
        if (selectedText && selectedText.split(' ').length <= 5) {
            this.showWordHoverTooltip(event, selectedText);
        }
    }

    showWordHoverTooltip(event, word) {
        // Remove existing tooltip
        const existingTooltip = document.querySelector('.word-hover-tooltip');
        if (existingTooltip) existingTooltip.remove();
        
        const tooltip = document.createElement('div');
        tooltip.className = 'word-hover-tooltip';
        tooltip.innerHTML = `
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 4px; vertical-align: middle;">
                <circle cx="12" cy="12" r="5"/>
                <line x1="12" y1="1" x2="12" y2="3"/>
                <line x1="12" y1="21" x2="12" y2="23"/>
                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
                <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
                <line x1="1" y1="12" x2="3" y2="12"/>
                <line x1="21" y1="12" x2="23" y2="12"/>
                <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
                <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
            </svg>
            <span>Enviar para AI</span>
        `;
        tooltip.style.left = event.pageX + 'px';
        tooltip.style.top = (event.pageY - 40) + 'px';
        
        tooltip.addEventListener('click', () => {
            this.analyzeWordWithAI(word);
            tooltip.remove();
        });
        
        document.body.appendChild(tooltip);
        
        // Remove after 5 seconds
        setTimeout(() => tooltip.remove(), 5000);
    }

    async analyzeWordWithAI(word) {
        try {
            const response = await fetch('/api/transcription/analyze-word', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    word,
                    context: this.currentTranscript
                })
            });
            
            const data = await response.json();
            if (data.analysis) {
                this.addChatMessage('ai', `Análise de "${word}": ${data.analysis}`);
            }
        } catch (error) {
            console.error('Error analyzing word:', error);
        }
    }

    // Apply highlight markers (convert **text** to highlighted text)
    applyHighlightMarkers() {
        const content = this.transcriptText.innerHTML;
        const highlighted = content.replace(/\*\*(.*?)\*\*/g, '<span class="highlight-marker">$1</span>');
        this.transcriptText.innerHTML = highlighted;
    }

    
}

// Initialize app
(async function() {
    // Aguardar storage estar pronto
    await new Promise(resolve => {
        if (window.storageManager && window.storageManager.db) {
            resolve();
        } else {
            window.addEventListener('storage-ready', resolve);
        }
    });

    // Usar StorageManager do storage.js (já carregado)
    const storage = window.storageManager;

    const navigation = new NavigationManager();
    const editor = new EditorManager(storage);
    const documents = new DocumentsManager(storage, editor, navigation);
    const chat = new ChatManager(storage);
    const files = new FilesManager(storage);
    window.transcription = new TranscriptionManager(storage);

    // Exportar globalmente para HTML onclick handlers
    window.chat = chat;
    window.documents = documents;
    window.editor = editor;
    window.files = files;
    window.navigation = navigation;

    console.log('✨ Writebox inicializado com sucesso!');
})();