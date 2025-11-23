const { S3Client, PutObjectCommand, GetObjectCommand, ListObjectsV2Command, DeleteObjectCommand } = require('@aws-sdk/client-s3');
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

const B2_ENDPOINT = getConfigValue('B2_ENDPOINT', config.b2?.endpoint, 'https://s3.us-east-005.backblazeb2.com');
const B2_REGION = getConfigValue('B2_REGION', config.b2?.region, 'us-east-005');
const B2_ACCESS_KEY_ID = getConfigValue('B2_ACCESS_KEY_ID', config.b2?.accessKeyId);
const B2_SECRET_ACCESS_KEY = getConfigValue('B2_SECRET_ACCESS_KEY', config.b2?.secretAccessKey);
const BUCKET_NAME = getConfigValue('B2_BUCKET_NAME', config.b2?.bucketName, 'writebox-storage');

const s3 = new S3Client({
  endpoint: B2_ENDPOINT,
  region: B2_REGION,
  credentials: {
    accessKeyId: B2_ACCESS_KEY_ID,
    secretAccessKey: B2_SECRET_ACCESS_KEY
  },
  forcePathStyle: false
});

class B2Storage {
  async connect() {
    try {
      if (!B2_ACCESS_KEY_ID || !B2_SECRET_ACCESS_KEY) {
        console.error('❌ B2 não configurado! Credenciais ausentes');
        return false;
      }

      const command = new ListObjectsV2Command({
        Bucket: BUCKET_NAME,
        MaxKeys: 1
      });

      await s3.send(command);
      console.log('✓ Conectado ao Backblaze B2 com sucesso');
      return true;
    } catch (error) {
      console.error('❌ Erro ao conectar ao B2:', error.message);
      return false;
    }
  }

  async save(collection, data) {
    try {
      const fileName = `${collection}/${data.id || Date.now()}.json`;
      const fileContent = JSON.stringify(data, null, 2);

      const command = new PutObjectCommand({
        Bucket: BUCKET_NAME,
        Key: fileName,
        Body: fileContent,
        ContentType: "application/json"
      });

      await s3.send(command);
      console.log(`✓ Arquivo "${fileName}" salvo no B2`);
      return { success: true, id: data.id || fileName };
    } catch (err) {
      console.error("Erro ao salvar no B2:", err.message);
      throw err;
    }
  }

  async get(collection, id) {
    try {
      const fileName = `${collection}/${id}.json`;
      const command = new GetObjectCommand({
        Bucket: BUCKET_NAME,
        Key: fileName
      });

      const data = await s3.send(command);
      const bodyString = await data.Body.transformToString();
      return JSON.parse(bodyString);
    } catch (err) {
      console.error(`Erro ao obter ${collection}/${id}:`, err.message);
      return null;
    }
  }

  async update(collection, id, data) {
    try {
      // Manter o ID original
      data.id = id;
      data.updatedAt = new Date().toISOString();
      
      const fileName = `${collection}/${id}.json`;
      const fileContent = JSON.stringify(data, null, 2);

      const command = new PutObjectCommand({
        Bucket: BUCKET_NAME,
        Key: fileName,
        Body: fileContent,
        ContentType: "application/json"
      });

      await s3.send(command);
      console.log(`✓ Arquivo "${fileName}" atualizado no B2`);
      return { success: true, id };
    } catch (err) {
      console.error("Erro ao atualizar no B2:", err.message);
      throw err;
    }
  }

  async getAll(collection) {
    try {
      const command = new ListObjectsV2Command({
        Bucket: BUCKET_NAME,
        Prefix: `${collection}/`
      });

      const response = await s3.send(command);
      const items = [];

      if (response.Contents) {
        for (const item of response.Contents) {
          const getCommand = new GetObjectCommand({
            Bucket: BUCKET_NAME,
            Key: item.Key
          });
          
          const data = await s3.send(getCommand);
          const bodyString = await data.Body.transformToString();
          items.push(JSON.parse(bodyString));
        }
      }

      return items;
    } catch (err) {
      console.error("Erro ao listar do B2:", err.message);
      return [];
    }
  }

  async get(collection, id) {
    try {
      const command = new GetObjectCommand({
        Bucket: BUCKET_NAME,
        Key: `${collection}/${id}.json`
      });

      const response = await s3.send(command);
      const bodyString = await response.Body.transformToString();
      return JSON.parse(bodyString);
    } catch (err) {
      console.error("Erro ao buscar do B2:", err.message);
      return null;
    }
  }

  async delete(collection, id) {
    try {
      const command = new DeleteObjectCommand({
        Bucket: BUCKET_NAME,
        Key: `${collection}/${id}.json`
      });

      await s3.send(command);
      console.log(`✓ Arquivo "${collection}/${id}.json" deletado do B2`);
      return { success: true };
    } catch (err) {
      console.error("Erro ao deletar do B2:", err.message);
      throw err;
    }
  }
}

module.exports = new B2Storage();
