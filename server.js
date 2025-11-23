const express = require('express');
const path = require('path');
const fs = require('fs');
const https = require('https');
const b2Storage = require('./b2Storage');

const app = express();

// Middleware
app.use(express.json({ limit: '50mb' }));
app.use(express.static(__dirname));

// B2 Storage Connection
let storageConnected = false;

async function connectToStorage() {
    try {
        storageConnected = await b2Storage.connect();
        if (storageConnected) {
            console.log('✓ Dados serão salvos no Backblaze B2');
        } else {
            console.error('⚠️  B2 não configurado!');
            console.error('   Configure no config.json ou use variáveis de ambiente:');
            console.error('   B2_ACCESS_KEY_ID, B2_SECRET_ACCESS_KEY, B2_BUCKET_NAME');
            console.error('   B2_ENDPOINT (opcional), B2_REGION (opcional)');
            console.error('   Os dados serão salvos apenas no navegador (localStorage)');
        }
        return storageConnected;
    } catch (error) {
        console.error('⚠️  Erro ao conectar B2:', error.message);
        console.error('   Verifique suas credenciais no config.json');
        console.error('   Os dados serão salvos apenas no navegador (localStorage)');
        storageConnected = false;
        return false;
    }
}

// Load config
let config = { bigmodel: { editor: '', chat: '', transcription: '', fileAnalysis: '', webSearch: true, thinkingEnabled: true } };
try {
    const configPath = path.join(__dirname, 'config.json');
    if (fs.existsSync(configPath)) {
        config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    }
} catch (error) {
    console.error('Erro ao carregar config.json:', error);
}

// Initialize BigModel API keys
const editorKey = config.bigmodel?.editor || process.env.BIGMODEL_EDITOR_KEY || '';
const chatKey = config.bigmodel?.chat || process.env.BIGMODEL_CHAT_KEY || '';
const transcriptionKey = config.bigmodel?.transcription || process.env.BIGMODEL_TRANSCRIPTION_KEY || '';
const fileAnalysisKey = config.bigmodel?.fileAnalysis || process.env.BIGMODEL_FILE_ANALYSIS_KEY || '';
const webSearchEnabled = config.bigmodel?.webSearch !== false;
const thinkingEnabled = config.bigmodel?.thinkingEnabled !== false;

const placeholderValue = 'COLE_SUA_CHAVE_AQUI';

function isKeyValid(key) {
    return key && key !== placeholderValue;
}

if (!isKeyValid(editorKey) || !isKeyValid(chatKey) || !isKeyValid(transcriptionKey) || !isKeyValid(fileAnalysisKey)) {
    console.error('⚠️  Algumas chaves BigModel não estão configuradas!');
    console.error('📝 Edite o arquivo config.json e cole suas chaves da API do BigModel');
    console.error('🔑 Obtenha suas chaves em: https://open.bigmodel.cn');
}

// BigModel API wrapper using fetch (compatible Node.js 18+)
class BigModelClient {
    constructor(apiKey) {
        this.apiKey = apiKey;
        this.baseURL = 'https://open.bigmodel.cn/api/paas/v4';
    }

    async request(endpoint, options = {}) {
        const url = `${this.baseURL}${endpoint}`;
        
        const requestOptions = {
            method: options.method || 'POST',
            headers: {
                'Authorization': `Bearer ${this.apiKey}`,
                'Content-Type': 'application/json'
            }
        };

        if (options.body) {
            requestOptions.body = JSON.stringify(options.body);
        }

        try {
            const response = await fetch(url, requestOptions);
            const data = await response.json();

            if (!response.ok) {
                console.error('BigModel API Error:', data);
                throw new Error(`API Error (${response.status}): ${data.error?.message || JSON.stringify(data)}`);
            }

            return data;
        } catch (error) {
            console.error('BigModel Request Error:', error.message);
            throw error;
        }
    }

    async generateContent(model, messages, options = {}) {
        // Ensure messages is an array with valid content
        let messageArray = [];
        
        if (Array.isArray(messages) && messages.length > 0) {
            messageArray = messages.filter(msg => msg && typeof msg === 'object' && msg.role && msg.content);
        }

        // If no valid messages, create a default one
        if (messageArray.length === 0) {
            messageArray = [{ role: 'user', content: 'Olá' }];
        }

        // Add system instruction if provided
        if (options.systemInstruction) {
            messageArray = [
                { role: 'system', content: options.systemInstruction },
                ...messageArray
            ];
        }

        const requestBody = {
            model: model,
            messages: messageArray,
            temperature: options.temperature || 0.7,
            top_p: options.topP || 0.95,
            max_tokens: options.maxTokens || 2048,
            stream: false
        };

        console.log('BigModel Request Body:', JSON.stringify(requestBody, null, 2));

        const response = await this.request('/chat/completions', {
            method: 'POST',
            body: requestBody
        });

        // Extract text from response
        let text = '';
        if (response.choices && response.choices[0] && response.choices[0].message) {
            text = response.choices[0].message.content || '';
        }

        return { text, fullResponse: response };
    }
}

const aiEditor = isKeyValid(editorKey) ? new BigModelClient(editorKey) : null;
const aiChat = isKeyValid(chatKey) ? new BigModelClient(chatKey) : null;
const aiTranscription = isKeyValid(transcriptionKey) ? new BigModelClient(transcriptionKey) : null;
const aiFileAnalysis = isKeyValid(fileAnalysisKey) ? new BigModelClient(fileAnalysisKey) : null;

// Rate limiting helper
async function retryWithBackoff(fn, maxRetries = 3, initialDelay = 1000) {
    for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
            return await fn();
        } catch (error) {
            if (error.message.includes('429') || error.message.includes('Too Many Requests')) {
                const delay = initialDelay * Math.pow(2, attempt);
                
                if (attempt < maxRetries - 1) {
                    console.log(`Rate limit hit. Retrying in ${delay}ms...`);
                    await new Promise(resolve => setTimeout(resolve, delay));
                    continue;
                }
            }
            throw error;
        }
    }
}

// API Routes

// Generate content with BigModel (Editor)
app.post('/api/generate', async (req, res) => {
    try {
        if (!aiEditor) {
            return res.status(500).json({ error: 'Editor API key não configurada' });
        }

        const { prompt, systemInstruction, useThinking = true, temperature = 0.7 } = req.body;

        const messages = [
            { role: 'user', content: prompt }
        ];

        const response = await retryWithBackoff(async () => {
            return await aiEditor.generateContent('glm-4-flash', messages, {
                systemInstruction,
                temperature
            });
        });

        res.json({ text: response.text });
    } catch (error) {
        console.error('Erro ao gerar conteúdo:', error);
        res.status(500).json({ error: 'Erro ao gerar conteúdo com IA: ' + error.message });
    }
});

// Analyze image with BigModel
app.post('/api/analyze-image', async (req, res) => {
    try {
        if (!aiFileAnalysis) {
            return res.status(500).json({ error: 'File Analysis API key não configurada' });
        }

        const { imageBase64, prompt } = req.body;

        const messages = [
            {
                role: 'user',
                content: `${prompt}\n\n[Image: data:image/jpeg;base64,${imageBase64}]`
            }
        ];

        const response = await retryWithBackoff(async () => {
            return await aiFileAnalysis.generateContent('glm-4.1v-thinking-flash', messages, {});
        });

        res.json({ text: response.text });
    } catch (error) {
        console.error('Erro ao analisar imagem:', error);
        res.status(500).json({ error: 'Erro ao analisar imagem: ' + error.message });
    }
});

// Generate title for documents
app.post('/api/generate-title', async (req, res) => {
    try {
        if (!aiEditor) {
            return res.status(500).json({ error: 'Editor API key não configurada' });
        }

        const { content } = req.body;
        const prompt = `Gere um título curto e relevante (máximo 10 palavras) para o seguinte texto:\n\n${content}`;

        const messages = [
            { role: 'user', content: prompt }
        ];

        const response = await retryWithBackoff(async () => {
            return await aiEditor.generateContent('glm-4-flash', messages, {
                maxTokens: 100,
                temperature: 0.5
            });
        });

        res.json({ title: response.text.trim() });
    } catch (error) {
        console.error('Erro ao gerar título:', error);
        res.status(500).json({ error: 'Erro ao gerar título: ' + error.message });
    }
});

// Chat with BigModel with web search and thinking
app.post('/api/chat', async (req, res) => {
    try {
        if (!aiChat) {
            return res.status(500).json({ error: 'Chat API key não configurada' });
        }

        let { messages, systemInstruction } = req.body;
        
        // Debug log
        console.log('Chat request received:', { messages, systemInstruction });
        
        // Ensure messages is a valid array
        if (!Array.isArray(messages) || messages.length === 0) {
            return res.status(400).json({ error: 'messages deve ser um array não-vazio com formato: [{role: "user", content: "..."}]' });
        }

        const response = await retryWithBackoff(async () => {
            return await aiChat.generateContent('glm-4-flash', messages, {
                systemInstruction: systemInstruction || 'Você é um assistente inteligente e prestativo.'
            });
        });

        res.json({ text: response.text });
    } catch (error) {
        console.error('Erro ao processar chat:', error.message, error);
        res.status(500).json({ error: 'Erro ao processar solicitação: ' + error.message });
    }
});

// Transcription with AI enhancement
app.post('/api/transcription-enhance', async (req, res) => {
    try {
        if (!aiTranscription) {
            return res.status(500).json({ error: 'Transcription API key não configurada' });
        }

        const { transcriptionText, language, action } = req.body;

        let prompt = '';
        switch (action) {
            case 'summarize':
                prompt = `Resuma o seguinte texto em tópicos principais:\n\n${transcriptionText}`;
                break;
            case 'translate':
                prompt = `Traduza o seguinte texto para ${language}:\n\n${transcriptionText}`;
                break;
            case 'keywords':
                prompt = `Extraia as palavras-chave principais do seguinte texto:\n\n${transcriptionText}`;
                break;
            case 'sentiment':
                prompt = `Analise o sentimento (positivo/negativo/neutro) do seguinte texto:\n\n${transcriptionText}`;
                break;
            default:
                prompt = `Melhore e organize o seguinte texto:\n\n${transcriptionText}`;
        }

        const messages = [
            { role: 'user', content: prompt }
        ];

        const response = await retryWithBackoff(async () => {
            return await aiTranscription.generateContent('glm-4-flash', messages, {});
        });

        res.json({ result: response.text });
    } catch (error) {
        console.error('Erro ao processar transcrição:', error);
        res.status(500).json({ error: 'Erro ao processar transcrição: ' + error.message });
    }
});

// Transcription process endpoint (for all AI tools including translation)
app.post('/api/transcription/process', async (req, res) => {
    try {
        if (!aiTranscription) {
            return res.status(500).json({ error: 'Transcription API key não configurada' });
        }

        const { text, action, useThinking = false, targetLang } = req.body;

        let prompt = text;
        
        const messages = [
            { role: 'user', content: prompt }
        ];

        const response = await retryWithBackoff(async () => {
            return await aiTranscription.generateContent('glm-4-flash', messages, {
                temperature: 0.3
            });
        });

        res.json({ result: response.text, thinking: null });
    } catch (error) {
        console.error('Erro ao processar texto:', error);
        res.status(500).json({ error: 'Erro ao processar: ' + error.message });
    }
});

// Document storage endpoints
app.post('/api/documents/save', async (req, res) => {
    try {
        if (!storageConnected) {
            return res.status(503).json({ 
                error: 'B2 não disponível',
                useLocalStorage: true 
            });
        }

        const { title, content, date } = req.body;
        const docData = {
            id: Date.now().toString(),
            title,
            content,
            date,
            timestamp: Date.now()
        };

        const result = await b2Storage.save('documents', docData);
        res.json({ id: docData.id });
    } catch (error) {
        console.error('Erro ao salvar documento:', error);
        res.status(503).json({ 
            error: 'Erro ao salvar documento',
            useLocalStorage: true 
        });
    }
});

app.get('/api/documents/all', async (req, res) => {
    try {
        if (!storageConnected) {
            return res.status(503).json({ 
                error: 'B2 não disponível',
                useLocalStorage: true 
            });
        }

        const documents = await b2Storage.getAll('documents');
        const sorted = documents.sort((a, b) => b.timestamp - a.timestamp).slice(0, 100);
        res.json(sorted);
    } catch (error) {
        console.error('Erro ao buscar documentos:', error);
        res.status(503).json({ 
            error: 'Erro ao buscar documentos',
            useLocalStorage: true 
        });
    }
});

app.get('/api/documents/:id', async (req, res) => {
    try {
        if (!storageConnected) {
            return res.status(503).json({ 
                error: 'B2 não disponível',
                useLocalStorage: true 
            });
        }

        const document = await b2Storage.get('documents', req.params.id);
        res.json(document);
    } catch (error) {
        console.error('Erro ao buscar documento:', error);
        res.status(503).json({ 
            error: 'Erro ao buscar documento',
            useLocalStorage: true 
        });
    }
});

// Atualizar documento existente
app.put('/api/documents/:id', async (req, res) => {
    try {
        if (!storageConnected) {
            return res.status(503).json({ 
                error: 'B2 não disponível',
                useLocalStorage: true 
            });
        }

        const { title, content, lastModified } = req.body;
        const docData = {
            id: req.params.id,
            title,
            content,
            lastModified,
            updatedAt: new Date().toISOString()
        };

        await b2Storage.update('documents', req.params.id, docData);
        res.json({ id: req.params.id, updated: true });
    } catch (error) {
        console.error('Erro ao atualizar documento:', error);
        res.status(503).json({ 
            error: 'Erro ao atualizar documento',
            useLocalStorage: true 
        });
    }
});

// Atualizar chat
app.put('/api/chat/:id', async (req, res) => {
    try {
        if (!storageConnected) {
            return res.status(503).json({ error: 'B2 não disponível' });
        }
        const chatData = { ...req.body, id: req.params.id, updatedAt: new Date().toISOString() };
        await b2Storage.update('chatHistory', req.params.id, chatData);
        res.json({ id: req.params.id, updated: true });
    } catch (error) {
        res.status(503).json({ error: 'Erro ao atualizar chat' });
    }
});

// Atualizar arquivo
app.put('/api/files/:id', async (req, res) => {
    try {
        if (!storageConnected) {
            return res.status(503).json({ error: 'B2 não disponível' });
        }
        const fileData = { ...req.body, id: req.params.id, updatedAt: new Date().toISOString() };
        await b2Storage.update('files', req.params.id, fileData);
        res.json({ id: req.params.id, updated: true });
    } catch (error) {
        res.status(503).json({ error: 'Erro ao atualizar arquivo' });
    }
});

app.get('/api/documents/download/:id', async (req, res) => {
    try {
        if (!storageConnected) {
            return res.status(503).json({ 
                error: 'B2 não disponível',
                useLocalStorage: true 
            });
        }

        const document = await b2Storage.get('documents', req.params.id);
        if (!document) {
            return res.status(404).json({ error: 'Documento não encontrado' });
        }

        const text = document.content.replace(/<br>/g, '\n').replace(/<[^>]*>/g, '');
        const title = document.title || 'documento';
        
        res.setHeader('Content-Disposition', `attachment; filename="${title}.txt"`);
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.send(text);
    } catch (error) {
        console.error('Erro ao baixar documento:', error);
        res.status(500).json({ error: 'Erro ao baixar documento' });
    }
});

app.delete('/api/documents/:id', async (req, res) => {
    try {
        if (!storageConnected) {
            return res.status(503).json({ 
                error: 'B2 não disponível',
                useLocalStorage: true 
            });
        }

        await b2Storage.delete('documents', req.params.id);
        res.json({ success: true });
    } catch (error) {
        console.error('Erro ao deletar documento:', error);
        res.status(503).json({ 
            error: 'Erro ao deletar documento',
            useLocalStorage: true 
        });
    }
});

// Chat history endpoints
app.post('/api/chat/save', async (req, res) => {
    try {
        if (!storageConnected) {
            return res.status(503).json({ error: "B2 não disponível", useLocalStorage: true });
        }

        const { messages, timestamp, date } = req.body;
        const chatData = {
            id: Date.now().toString(),
            type: 'chat',
            messages,
            timestamp,
            date
        };

        const result = await b2Storage.save('chatHistory', chatData);
        res.json({ id: chatData.id });
    } catch (error) {
        console.error('Erro ao salvar chat:', error);
        res.status(503).json({ error: 'Erro ao salvar chat', useLocalStorage: true });
    }
});

app.get('/api/chat/history', async (req, res) => {
    try {
        if (!storageConnected) {
            return res.status(503).json({ error: "B2 não disponível", useLocalStorage: true });
        }

        const chats = await b2Storage.getAll('chatHistory');
        const sorted = chats.sort((a, b) => b.timestamp - a.timestamp).slice(0, 50);
        res.json(sorted);
    } catch (error) {
        console.error('Erro ao buscar histórico de chat:', error);
        res.status(503).json({ error: 'Erro ao buscar histórico de chat', useLocalStorage: true });
    }
});

app.delete('/api/chat/:id', async (req, res) => {
    try {
        if (!storageConnected) {
            return res.status(503).json({ error: "B2 não disponível", useLocalStorage: true });
        }

        await b2Storage.delete('chatHistory', req.params.id);
        res.json({ success: true });
    } catch (error) {
        console.error('Erro ao deletar chat:', error);
        res.status(503).json({ error: 'Erro ao deletar chat', useLocalStorage: true });
    }
});

// Transcription endpoints
app.post('/api/transcriptions/save', async (req, res) => {
    try {
        if (!storageConnected) {
            return res.status(503).json({ error: "B2 não disponível", useLocalStorage: true });
        }

        const { title, content, language, date } = req.body;
        const transData = {
            id: Date.now().toString(),
            title,
            content,
            language,
            date,
            timestamp: Date.now()
        };

        const result = await b2Storage.save('transcriptions', transData);
        res.json({ id: transData.id });
    } catch (error) {
        console.error('Erro ao salvar transcrição:', error);
        res.status(503).json({ error: 'Erro ao salvar transcrição', useLocalStorage: true });
    }
});

app.get('/api/transcriptions/history', async (req, res) => {
    try {
        if (!storageConnected) {
            return res.status(503).json({ error: "B2 não disponível", useLocalStorage: true });
        }

        const transcriptions = await b2Storage.getAll('transcriptions');
        const sorted = transcriptions.sort((a, b) => b.timestamp - a.timestamp);
        res.json(sorted);
    } catch (error) {
        console.error('Erro ao buscar transcrições:', error);
        res.status(503).json({ error: 'Erro ao buscar transcrições', useLocalStorage: true });
    }
});

app.delete('/api/transcriptions/:id', async (req, res) => {
    try {
        if (!storageConnected) {
            return res.status(503).json({ error: "B2 não disponível", useLocalStorage: true });
        }

        await b2Storage.delete('transcriptions', req.params.id);
        res.json({ success: true });
    } catch (error) {
        console.error('Erro ao deletar transcrição:', error);
        res.status(503).json({ error: 'Erro ao deletar transcrição', useLocalStorage: true });
    }
});

// Files endpoints
app.post('/api/files/save', async (req, res) => {
    try {
        if (!storageConnected) {
            return res.status(503).json({ error: "B2 não disponível", useLocalStorage: true });
        }

        const { fileName, fileSize, date } = req.body;
        const fileData = {
            id: Date.now().toString(),
            fileName,
            fileSize,
            date,
            timestamp: Date.now()
        };

        const result = await b2Storage.save('files', fileData);
        res.json({ id: fileData.id });
    } catch (error) {
        console.error('Erro ao salvar arquivo:', error);
        res.status(503).json({ error: 'Erro ao salvar arquivo', useLocalStorage: true });
    }
});

app.get('/api/files/all', async (req, res) => {
    try {
        if (!storageConnected) {
            return res.status(503).json({ error: "B2 não disponível", useLocalStorage: true });
        }

        const files = await b2Storage.getAll('files');
        const sorted = files.sort((a, b) => b.timestamp - a.timestamp);
        res.json(sorted);
    } catch (error) {
        console.error('Erro ao buscar arquivos:', error);
        res.status(503).json({ error: 'Erro ao buscar arquivos', useLocalStorage: true });
    }
});

app.delete('/api/files/:id', async (req, res) => {
    try {
        if (!storageConnected) {
            return res.status(503).json({ error: "B2 não disponível", useLocalStorage: true });
        }

        await b2Storage.delete('files', req.params.id);
        res.json({ success: true });
    } catch (error) {
        console.error('Erro ao deletar arquivo:', error);
        res.status(503).json({ error: 'Erro ao deletar arquivo', useLocalStorage: true });
    }
});

// Static files
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// Initialize and start server
async function startServer() {
    await connectToStorage();
    
    const PORT = process.env.PORT || 5000;
    app.listen(PORT, '0.0.0.0', () => {
        console.log('✨ Servidor rodando na porta ' + PORT);
        console.log('📝 Writebox - Editor Inteligente');
        console.log('🤖 API: BigModel GLM-4');
        console.log('🔍 Web Search:', webSearchEnabled ? 'Ativado' : 'Desativado');
        console.log('💭 Thinking/Reasoning:', thinkingEnabled ? 'Ativado' : 'Desativado');
        
        if (isKeyValid(editorKey) && isKeyValid(chatKey) && isKeyValid(transcriptionKey) && isKeyValid(fileAnalysisKey)) {
            console.log('✅ Todas as chaves BigModel API configuradas');
        }
    });
}

startServer();
