const { getPool, getMongoDatabase, getDatabaseProvider } = require("../config/db");

async function saveDocument(fileName, mimeType, content) {
  if (getDatabaseProvider() === "mongodb") {
    await getMongoDatabase().collection("hotel_documents").replaceOne(
      { _id: fileName },
      { mimeType, content },
      { upsert: true }
    );
    return;
  }
  await getPool().query(
    `INSERT INTO hotel_documents (file_name, mime_type, content)
     VALUES ($1, $2, $3)
     ON CONFLICT (file_name) DO UPDATE
     SET mime_type = EXCLUDED.mime_type, content = EXCLUDED.content`,
    [fileName, mimeType, content]
  );
}

async function getDocument(fileName) {
  if (getDatabaseProvider() === "mongodb") {
    const document = await getMongoDatabase().collection("hotel_documents").findOne({ _id: fileName });
    return document ? {
      file_name: document._id,
      mime_type: document.mimeType,
      content: Buffer.isBuffer(document.content) ? document.content : Buffer.from(document.content.value())
    } : null;
  }
  const result = await getPool().query(
    "SELECT file_name, mime_type, content FROM hotel_documents WHERE file_name = $1",
    [fileName]
  );
  const row = result.rows[0];
  return row ? {
    file_name: row.file_name,
    mime_type: row.mime_type,
    content: Buffer.isBuffer(row.content) ? row.content : Buffer.from(row.content)
  } : null;
}

module.exports = { saveDocument, getDocument };
