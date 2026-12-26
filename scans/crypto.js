const { randomBytes, createCipheriv, createDecipheriv } = require('node:crypto');

const format = 1;
const algorithm = 'aes-256-gcm';
const options = { authTagLength: 16 };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
class Unreadable extends Error {}

function metadata({ id, user_id }, version) {
  if (!uuid.test(id) || !uuid.test(user_id) || !Number.isInteger(version) || version < 1) {
    throw new Unreadable();
  }
  return Buffer.from(JSON.stringify(['review_desk', format, version, id, user_id]));
}

function validText(text) {
  return typeof text === 'string' && text.length <= 30000 && text.isWellFormed() && !!text.trim();
}

function encrypt(keys, owner, text) {
  if (!validText(text)) throw new Error('Invalid input');
  const nonce = randomBytes(12);
  const version = keys.active;
  const cipher = createCipheriv(algorithm, keys.get(version), nonce, options);
  cipher.setAAD(metadata(owner, version));
  const encrypted_text = Buffer.concat([Buffer.from([format]), nonce, cipher.update(text, 'utf8'),
    cipher.final(), cipher.getAuthTag()]);
  return { encrypted_text, key_version: version, text_units: text.length };
}

function decrypt(keys, row) {
  const { encrypted_text: data, key_version: version, text_units: units } = row;
  const key = keys.get(version);
  if (!key) throw new Error('Missing scan key');
  try {
    if (!Buffer.isBuffer(data) || data.length < 30 || data.length > 90029 || data[0] !== format) {
      throw new Unreadable();
    }
    const cipher = createDecipheriv(algorithm, key, data.subarray(1, 13), options);
    cipher.setAAD(metadata(row, version));
    cipher.setAuthTag(data.subarray(-16));
    const bytes = Buffer.concat([cipher.update(data.subarray(13, -16)), cipher.final()]);
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    if (text.length !== units || !validText(text)) throw new Unreadable();
    return text;
  } catch {
    throw new Unreadable();
  }
}

module.exports = { encrypt, decrypt, Unreadable, validText, uuid };
