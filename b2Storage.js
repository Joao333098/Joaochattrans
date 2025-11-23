const B2 = require('backblaze-b2');
const fs = require('fs');
const path = require('path');

let config = { b2: {} };
try {
  const configPath = path.join(__dirname, 'config.json');
  if (fs.existsSync(configPath)) {
    config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  }
} catch (error) {
  console.error('Erro ao carregar config.json para B2:', error);
}

function getConfigValue(envVar, configValue, defaultValue = '') {
  if (process.env[envVar]) return process.env[envVar];
  if (configValue && !configValue.includes('COLE_AQUI')) return configValue;
  return defaultValue;
}

const B2_KEY_ID = getConfigValue('B2_KEY_ID', config.b2?.keyId);
const B2_APP_KEY = getConfigValue('B2_APP_KEY', config.b2?.secretAccessKey);
const BUCKET_NAME = getConfigValue('B2_BUCKET_NAME', config.b2?.bucketName, 'writebox-storage');

const b2 = new B2({
  applicationKeyId: B2_KEY_ID,
  applicationKey: B2_APP_KEY
});

class B2Storage {
  constructor() {
    this.authorized = false;
    this.bucketId = null;
  }

  async connect() {
    try {
      if (!B2_KEY_ID || !B2_APP_KEY) {
        console.error('❌ B2 não configurado! Credenciais ausentes');
        return false;
      }

      await b2.authorize();
      console.log('✓ Autorização B2 bem-sucedida');

      const buckets = await b2.listBuckets();
      this.bucketId = buckets.data.buckets.find(b => b.bucketName === BUCKET_NAME)?.bucketId;

      if (!this.bucketId) {
        console.error(`❌ Bucket "${BUCKET_NAME}" não encontrado`);
        return false;
      }

      this.authorized = true;
      console.log('✓ Conectado ao Backblaze B2 com sucesso');
      return true;
    } catch (error) {
      console.error('❌ Erro ao conectar ao B2:', error.message);
      return false;
    }
  }

  async save(collection, data) {
    try {
      if (!this.authorized) throw new Error('B2 não autorizado');

      const fileName = `${collection}/${data.id || Date.now()}.json`;
      const fileContent = JSON.stringify(data, null, 2);

      const uploadUrl = await b2.getUploadUrl({ bucketId: this.bucketId });
      const response = await b2.uploadFile({
        uploadUrl: uploadUrl.data.uploadUrl,
        uploadAuthToken: uploadUrl.data.authorizationToken,
        fileName: fileName,
        data: Buffer.from(fileContent)
      });

      console.log(`✓ Arquivo "${fileName}" salvo no B2`);
      return { success: true, id: data.id || fileName };
    } catch (err) {
      console.error('Erro ao salvar no B2:', err.message);
      throw err;
    }
  }

  async getAll(collection) {
    try {
      if (!this.authorized) throw new Error('B2 não autorizado');

      const result = await b2.listFileNames({
        bucketId: this.bucketId,
        startFileName: `${collection}/`,
        maxFileCount: 1000
      });

      const items = [];
      if (result.data.files) {
        for (const file of result.data.files) {
          if (file.fileName.startsWith(collection + '/')) {
            try {
              const response = await b2.downloadFileByName({
                bucketName: BUCKET_NAME,
                fileName: file.fileName
              });
              items.push(JSON.parse(response.data.toString()));
            } catch (e) {
              console.warn(`Erro ao ler ${file.fileName}:`, e.message);
            }
          }
        }
      }

      return items;
    } catch (err) {
      console.error('Erro ao listar do B2:', err.message);
      return [];
    }
  }

  async get(collection, id) {
    try {
      if (!this.authorized) throw new Error('B2 não autorizado');

      const fileName = `${collection}/${id}.json`;
      const response = await b2.downloadFileByName({
        bucketName: BUCKET_NAME,
        fileName: fileName
      });

      return JSON.parse(response.data.toString());
    } catch (err) {
      console.error('Erro ao buscar do B2:', err.message);
      return null;
    }
  }

  async delete(collection, id) {
    try {
      if (!this.authorized) throw new Error('B2 não autorizado');

      const fileName = `${collection}/${id}.json`;
      const fileInfo = await b2.getFileInfoByName({
        bucketName: BUCKET_NAME,
        fileName: fileName
      });

      await b2.deleteFileVersion({
        fileId: fileInfo.data.fileId,
        fileName: fileName
      });

      console.log(`✓ Arquivo "${fileName}" deletado do B2`);
      return { success: true };
    } catch (err) {
      console.error('Erro ao deletar do B2:', err.message);
      throw err;
    }
  }
}

module.exports = new B2Storage();
