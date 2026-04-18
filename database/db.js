import { Low } from 'lowdb';
import { JSONFile } from 'lowdb/node';
import { v4 as uuidv4 } from 'uuid';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const defaultData = {
  chatrooms: [],
  messages: [],
  anonymousMessages: [],
  users: []
};

let db;

async function initDB() {
  const adapter = new JSONFile(path.join(__dirname, 'chatrooms.json'));
  db = new Low(adapter, defaultData);
  await db.read();
  db.data ||= defaultData;
  await db.write();
  console.log('数据库初始化完成');
  return db;
}

async function getDB() {
  if (!db) {
    await initDB();
  }
  await db.read();
  return db;
}

// 聊天室操作
async function createChatroom(name, creatorId = null) {
  const db = await getDB();
  const shortCode = generateShortCode();
  const now = Date.now();
  const expiresAt = now + 3 * 60 * 1000; // 3分钟过期

  const chatroom = {
    id: uuidv4(),
    name,
    creatorId,
    shortCode,
    createdAt: now,
    expiresAt,
    isActive: true,
    memberCount: 0
  };

  db.data.chatrooms.push(chatroom);
  await db.write();
  return chatroom;
}

async function getChatroomByShortCode(shortCode) {
  const db = await getDB();
  return db.data.chatrooms.find(room => room.shortCode === shortCode);
}

async function getChatroomById(id) {
  const db = await getDB();
  return db.data.chatrooms.find(room => room.id === id);
}

async function activateChatroom(id) {
  const db = await getDB();
  const room = db.data.chatrooms.find(r => r.id === id);
  if (room) {
    room.isActivated = true;
    room.memberCount += 1;
    await db.write();
  }
  return room;
}

async function refreshInviteCode(id) {
  const db = await getDB();
  const room = db.data.chatrooms.find(r => r.id === id);
  if (room) {
    const now = Date.now();
    room.expiresAt = now + 3 * 60 * 1000;
    room.createdAt = now;
    await db.write();
  }
  return room;
}

async function incrementMemberCount(chatroomId) {
  const db = await getDB();
  const room = db.data.chatrooms.find(r => r.id === chatroomId);
  if (room) {
    room.memberCount += 1;
    await db.write();
  }
  return room;
}

async function decrementMemberCount(chatroomId) {
  const db = await getDB();
  const room = db.data.chatrooms.find(r => r.id === chatroomId);
  if (room && room.memberCount > 0) {
    room.memberCount -= 1;
    await db.write();
  }
  return room;
}

// 消息操作
async function createMessage(chatroomId, userId, username, type, content, fileUrl = null, fileName = null) {
  const db = await getDB();
  const message = {
    id: uuidv4(),
    chatroomId,
    userId,
    username,
    type, // text, image, file, emoji
    content,
    fileUrl,
    fileName,
    createdAt: Date.now()
  };

  db.data.messages.push(message);
  await db.write();
  return message;
}

async function getMessagesByChatroomId(chatroomId, limit = 100) {
  const db = await getDB();
  return db.data.messages
    .filter(msg => msg.chatroomId === chatroomId)
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(-limit);
}

// 匿名消息操作（阅后即焚）
async function createAnonymousMessage(content) {
  const db = await getDB();
  const shortCode = generateShortCode(8); // 更长的短码
  const now = Date.now();

  const message = {
    id: uuidv4(),
    content,
    shortCode,
    createdAt: now,
    isRead: false,
    readAt: null,
    expiresAt: now + 24 * 60 * 60 * 1000 // 24小时后自动过期
  };

  db.data.anonymousMessages.push(message);
  await db.write();
  return message;
}

async function getAnonymousMessageByShortCode(shortCode) {
  const db = await getDB();
  const msg = db.data.anonymousMessages.find(m => m.shortCode === shortCode);
  return msg;
}

async function readAnonymousMessage(id) {
  const db = await getDB();
  const msg = db.data.anonymousMessages.find(m => m.id === id);
  if (msg && !msg.isRead) {
    msg.isRead = true;
    msg.readAt = Date.now();
    await db.write();
    // 阅后即焚：标记为已读后立即删除
    db.data.anonymousMessages = db.data.anonymousMessages.filter(m => m.id !== id);
    await db.write();
  }
  return msg;
}

// 清理过期数据
async function cleanupExpiredData() {
  const db = await getDB();
  const now = Date.now();

  // 清理过期的聊天室邀请链接
  db.data.chatrooms = db.data.chatrooms.filter(room => {
    // 保留已激活的聊天室（expiresAt为null）
    if (room.expiresAt === null) return true;
    // 未激活的聊天室如果过期了，且没有成员，则删除
    if (room.expiresAt < now && room.memberCount === 0) {
      return false;
    }
    return true;
  });

  // 清理过期的匿名消息
  db.data.anonymousMessages = db.data.anonymousMessages.filter(msg => {
    return msg.expiresAt > now && !msg.isRead;
  });

  await db.write();
  console.log('过期数据清理完成');
}

// 工具函数
function generateShortCode(length = 6) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let code = '';
  for (let i = 0; i < length; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export {
  initDB,
  getDB,
  createChatroom,
  getChatroomByShortCode,
  getChatroomById,
  activateChatroom,
  refreshInviteCode,
  incrementMemberCount,
  decrementMemberCount,
  createMessage,
  getMessagesByChatroomId,
  createAnonymousMessage,
  getAnonymousMessageByShortCode,
  readAnonymousMessage,
  cleanupExpiredData
};
