import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';

import {
  initDB,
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
} from './database/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net"],
      scriptSrc: ["'self'", "https://cdn.jsdelivr.net", "https://cdnjs.cloudflare.com", "https://cdn.socket.io"],
      imgSrc: ["'self'", "data:", "blob:"],
      connectSrc: ["'self'", "ws:", "wss:", "https://cdn.jsdelivr.net", "https://cdn.socket.io"]
    }
  }
}));
app.use(compression());
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100
});
app.use('/api/', limiter);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, 'public/uploads'));
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const filename = `${uuidv4()}${ext}`;
    cb(null, filename);
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedExtensions = /\.(jpg|jpeg|png|gif|bmp|webp|svg|pdf|doc|docx|xls|xlsx|ppt|pptx|txt|zip|rar|7z|csv|json|xml|html|htm|md|rtf|wav|mp3|mp4|avi|mov|wmv|flv|mkv)$/i;
    const extname = path.extname(file.originalname).toLowerCase();
    
    if (allowedExtensions.test(extname)) {
      return cb(null, true);
    }
    
    const imageMimeTypes = /^image\//;
    const videoMimeTypes = /^video\//;
    const audioMimeTypes = /^audio\//;
    const textMimeTypes = /^text\//;
    const applicationMimeTypes = /^application\/(pdf|msword|vnd\.openxmlformats-officedocument|vnd\.ms-excel|vnd\.ms-powerpoint|zip|x-rar|json|xml|octet-stream)$/;
    
    if (imageMimeTypes.test(file.mimetype) || 
        videoMimeTypes.test(file.mimetype) ||
        audioMimeTypes.test(file.mimetype) ||
        textMimeTypes.test(file.mimetype) ||
        applicationMimeTypes.test(file.mimetype)) {
      return cb(null, true);
    }
    
    return cb(null, true);
  }
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/room/:shortCode', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/anonymous/:shortCode', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.post('/api/chatrooms', async (req, res) => {
  try {
    const { name } = req.body;
    if (!name || name.trim() === '') {
      return res.status(400).json({ error: '聊天室名称不能为空' });
    }
    const chatroom = await createChatroom(name.trim());
    res.json({
      success: true,
      chatroom: {
        id: chatroom.id,
        name: chatroom.name,
        shortCode: chatroom.shortCode,
        createdAt: chatroom.createdAt,
        expiresAt: chatroom.expiresAt
      }
    });
  } catch (error) {
    console.error('创建聊天室失败:', error);
    res.status(500).json({ error: '创建聊天室失败' });
  }
});

app.get('/api/chatrooms/:shortCode', async (req, res) => {
  try {
    const { shortCode } = req.params;
    const chatroom = await getChatroomByShortCode(shortCode);
    
    if (!chatroom) {
      return res.status(404).json({ error: '聊天室不存在' });
    }

    const now = Date.now();
    if (chatroom.expiresAt && chatroom.expiresAt < now) {
      return res.status(410).json({ error: '邀请链接已过期' });
    }

    res.json({
      success: true,
      chatroom: {
        id: chatroom.id,
        name: chatroom.name,
        shortCode: chatroom.shortCode,
        isActive: chatroom.isActive,
        memberCount: chatroom.memberCount
      }
    });
  } catch (error) {
    console.error('获取聊天室失败:', error);
    res.status(500).json({ error: '获取聊天室失败' });
  }
});

app.get('/api/chatrooms/:id/messages', async (req, res) => {
  try {
    const { id } = req.params;
    const messages = await getMessagesByChatroomId(id);
    res.json({
      success: true,
      messages
    });
  } catch (error) {
    console.error('获取消息失败:', error);
    res.status(500).json({ error: '获取消息失败' });
  }
});

app.post('/api/chatrooms/:id/refresh', async (req, res) => {
  try {
    const { id } = req.params;
    const room = await refreshInviteCode(id);
    
    if (!room) {
      return res.status(404).json({ error: '聊天室不存在' });
    }

    res.json({
      success: true,
      chatroom: {
        id: room.id,
        name: room.name,
        shortCode: room.shortCode,
        expiresAt: room.expiresAt
      }
    });
  } catch (error) {
    console.error('刷新邀请码失败:', error);
    res.status(500).json({ error: '刷新邀请码失败' });
  }
});

app.post('/api/upload', upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: '没有上传文件' });
    }
    
    const isImage = /\.(jpg|jpeg|png|gif)$/i.test(req.file.filename);
    
    res.json({
      success: true,
      file: {
        url: `/uploads/${req.file.filename}`,
        name: req.file.originalname,
        size: req.file.size,
        type: isImage ? 'image' : 'file'
      }
    });
  } catch (error) {
    console.error('文件上传失败:', error);
    res.status(500).json({ error: '文件上传失败' });
  }
});

app.post('/api/anonymous', async (req, res) => {
  try {
    const { content } = req.body;
    if (!content || content.trim() === '') {
      return res.status(400).json({ error: '消息内容不能为空' });
    }
    
    const message = await createAnonymousMessage(content.trim());
    res.json({
      success: true,
      message: {
        id: message.id,
        shortCode: message.shortCode,
        createdAt: message.createdAt
      }
    });
  } catch (error) {
    console.error('创建匿名消息失败:', error);
    res.status(500).json({ error: '创建匿名消息失败' });
  }
});

app.get('/api/anonymous/:shortCode', async (req, res) => {
  try {
    const { shortCode } = req.params;
    const message = await getAnonymousMessageByShortCode(shortCode);
    
    if (!message) {
      return res.status(404).json({ error: '消息不存在或已被阅读' });
    }

    if (message.isRead) {
      return res.status(410).json({ error: '消息已被阅读' });
    }

    const now = Date.now();
    if (message.expiresAt < now) {
      return res.status(410).json({ error: '消息已过期' });
    }

    const readMessage = await readAnonymousMessage(message.id);
    
    res.json({
      success: true,
      content: readMessage.content
    });
  } catch (error) {
    console.error('获取匿名消息失败:', error);
    res.status(500).json({ error: '获取匿名消息失败' });
  }
});

const usersInRooms = new Map();

io.on('connection', (socket) => {
  console.log('用户连接:', socket.id);

  socket.on('joinRoom', async ({ roomId, username }) => {
    try {
      const chatroom = await getChatroomById(roomId);
      if (!chatroom) {
        socket.emit('error', { message: '聊天室不存在' });
        return;
      }

      await activateChatroom(roomId);
      await incrementMemberCount(roomId);

      socket.join(roomId);
      
      if (!usersInRooms.has(roomId)) {
        usersInRooms.set(roomId, new Set());
      }
      usersInRooms.get(roomId).add({ id: socket.id, username });

      socket.to(roomId).emit('userJoined', {
        userId: socket.id,
        username,
        timestamp: Date.now()
      });

      const users = Array.from(usersInRooms.get(roomId));
      io.to(roomId).emit('roomUsers', { users });

      console.log(`用户 ${username} 加入聊天室 ${roomId}`);
    } catch (error) {
      console.error('加入聊天室失败:', error);
      socket.emit('error', { message: '加入聊天室失败' });
    }
  });

  socket.on('sendMessage', async ({ roomId, userId, username, type, content, fileUrl, fileName }) => {
    try {
      const message = await createMessage(roomId, userId, username, type, content, fileUrl, fileName);
      
      io.to(roomId).emit('newMessage', message);
      
      console.log(`消息发送到聊天室 ${roomId}: ${type}`);
    } catch (error) {
      console.error('发送消息失败:', error);
      socket.emit('error', { message: '发送消息失败' });
    }
  });

  socket.on('typing', ({ roomId, username }) => {
    socket.to(roomId).emit('userTyping', { username });
  });

  socket.on('stopTyping', ({ roomId }) => {
    socket.to(roomId).emit('userStopTyping', { userId: socket.id });
  });

  socket.on('leaveRoom', async ({ roomId, username }) => {
    try {
      socket.leave(roomId);
      
      if (usersInRooms.has(roomId)) {
        const roomUsers = usersInRooms.get(roomId);
        for (const user of roomUsers) {
          if (user.id === socket.id) {
            roomUsers.delete(user);
            break;
          }
        }

        const users = Array.from(roomUsers);
        io.to(roomId).emit('roomUsers', { users });

        socket.to(roomId).emit('userLeft', {
          userId: socket.id,
          username,
          timestamp: Date.now()
        });
      }

      await decrementMemberCount(roomId);

      console.log(`用户 ${username} 离开聊天室 ${roomId}`);
    } catch (error) {
      console.error('离开聊天室失败:', error);
    }
  });

  socket.on('disconnect', async () => {
    console.log('用户断开连接:', socket.id);
    
    for (const [roomId, users] of usersInRooms.entries()) {
      for (const user of users) {
        if (user.id === socket.id) {
          users.delete(user);
          
          const remainingUsers = Array.from(users);
          io.to(roomId).emit('roomUsers', { users: remainingUsers });
          
          socket.to(roomId).emit('userLeft', {
            userId: socket.id,
            username: user.username,
            timestamp: Date.now()
          });

          await decrementMemberCount(roomId);
          break;
        }
      }
    }
  });
});

const PORT = process.env.PORT || 3000;

async function startServer() {
  try {
    await initDB();
    
    setInterval(cleanupExpiredData, 60 * 1000);
    
    httpServer.listen(PORT, () => {
      console.log(`服务器运行在 http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('服务器启动失败:', error);
    process.exit(1);
  }
}

startServer();
