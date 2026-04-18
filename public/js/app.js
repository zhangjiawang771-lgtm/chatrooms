const App = {
  currentRoom: null,
  currentUser: null,
  socket: null,
  typingTimeout: null,
  isTyping: false,

  init() {
    this.bindEvents();
    this.checkSavedSession();
    this.checkUrlParams();
    this.setupEmojiPicker();
  },

  checkSavedSession() {
    const savedRoom = localStorage.getItem('chatroom_room');
    const savedUser = localStorage.getItem('chatroom_user');
    
    if (savedRoom && savedUser) {
      try {
        this.currentRoom = JSON.parse(savedRoom);
        this.currentUser = savedUser;
        this.enterChatRoom();
      } catch (e) {
        this.clearSession();
      }
    }
  },

  saveSession() {
    if (this.currentRoom && this.currentUser) {
      localStorage.setItem('chatroom_room', JSON.stringify(this.currentRoom));
      localStorage.setItem('chatroom_user', this.currentUser);
    }
  },

  clearSession() {
    localStorage.removeItem('chatroom_room');
    localStorage.removeItem('chatroom_user');
  },

  bindEvents() {
    document.getElementById('create-room-form').addEventListener('submit', (e) => {
      e.preventDefault();
      this.createRoom();
    });

    document.getElementById('join-room-form').addEventListener('submit', (e) => {
      e.preventDefault();
      this.joinRoomByCode();
    });

    document.getElementById('anonymous-form').addEventListener('submit', (e) => {
      e.preventDefault();
      this.createAnonymousMessage();
    });

    document.getElementById('enter-room-btn').addEventListener('click', () => {
      this.enterCreatedRoom();
    });

    document.getElementById('back-to-home-btn').addEventListener('click', () => {
      this.showPage('home-page');
    });

    document.getElementById('anonymous-back-btn').addEventListener('click', () => {
      this.showPage('home-page');
    });

    document.getElementById('anonymous-read-back-btn').addEventListener('click', () => {
      this.showPage('home-page');
    });

    document.getElementById('copy-code-btn').addEventListener('click', () => {
      const code = document.getElementById('created-room-code').textContent;
      this.copyToClipboard(code, '邀请码已复制');
    });

    document.getElementById('copy-link-btn').addEventListener('click', () => {
      const code = document.getElementById('created-room-code').textContent;
      const link = `${window.location.origin}/room/${code}`;
      this.copyToClipboard(link, '链接已复制');
    });

    document.getElementById('copy-anonymous-link-btn').addEventListener('click', () => {
      const code = document.getElementById('anonymous-code').textContent;
      const link = `${window.location.origin}/anonymous/${code}`;
      this.copyToClipboard(link, '匿名消息链接已复制');
    });

    document.getElementById('leave-room-btn').addEventListener('click', () => {
      this.leaveRoom();
    });

    document.getElementById('share-room-btn').addEventListener('click', () => {
      this.showShareModal();
    });

    document.getElementById('copy-share-code-btn').addEventListener('click', () => {
      const code = document.getElementById('share-code').value;
      this.copyToClipboard(code, '邀请码已复制');
    });

    document.getElementById('copy-share-link-btn').addEventListener('click', () => {
      const link = document.getElementById('share-link').value;
      this.copyToClipboard(link, '链接已复制');
    });

    document.getElementById('send-btn').addEventListener('click', () => {
      this.sendMessage();
    });

    document.getElementById('message-input').addEventListener('keypress', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this.sendMessage();
      }
    });

    document.getElementById('message-input').addEventListener('input', () => {
      this.handleTyping();
    });

    document.getElementById('emoji-btn').addEventListener('click', () => {
      this.toggleEmojiPicker();
    });

    document.getElementById('image-input').addEventListener('change', (e) => {
      this.handleFileUpload(e, 'image');
    });

    document.getElementById('file-input').addEventListener('change', (e) => {
      this.handleFileUpload(e, 'file');
    });

    document.getElementById('reveal-message-btn').addEventListener('click', () => {
      this.revealAnonymousMessage();
    });

    document.addEventListener('click', (e) => {
      const emojiPicker = document.getElementById('emoji-picker');
      const emojiBtn = document.getElementById('emoji-btn');
      if (!emojiPicker.contains(e.target) && !emojiBtn.contains(e.target)) {
        emojiPicker.classList.remove('show');
      }
    });
  },

  setupEmojiPicker() {
    const emojiItems = document.querySelectorAll('.emoji-item');
    emojiItems.forEach(item => {
      item.addEventListener('click', () => {
        const emoji = item.textContent;
        const input = document.getElementById('message-input');
        input.value += emoji;
        input.focus();
        document.getElementById('emoji-picker').classList.remove('show');
      });
    });
  },

  toggleEmojiPicker() {
    const picker = document.getElementById('emoji-picker');
    picker.classList.toggle('show');
  },

  showPage(pageId) {
    document.querySelectorAll('.page').forEach(page => {
      page.classList.remove('active');
    });
    document.getElementById(pageId).classList.add('active');
    window.scrollTo(0, 0);
  },

  checkUrlParams() {
    const path = window.location.pathname;
    const roomMatch = path.match(/^\/room\/([a-zA-Z0-9]+)$/);
    const anonymousMatch = path.match(/^\/anonymous\/([a-zA-Z0-9]+)$/);

    if (roomMatch) {
      const shortCode = roomMatch[1];
      this.showPage('home-page');
      document.getElementById('join-code').value = shortCode;
      const triggerTabList = [].slice.call(document.querySelectorAll('#join-room-tab'));
      triggerTabList.forEach(triggerEl => {
        const tabTrigger = new bootstrap.Tab(triggerEl);
        tabTrigger.show();
      });
      this.showToast('请输入您的昵称加入聊天室', 'info');
    } else if (anonymousMatch) {
      const shortCode = anonymousMatch[1];
      this.showPage('anonymous-read-page');
      this.pendingAnonymousCode = shortCode;
      document.getElementById('anonymous-message-content').innerHTML = 
        '<div class="text-center text-muted"><i class="bi bi-eye-slash fs-1"></i><p class="mt-3">点击下方按钮查看消息</p></div>';
    }
  },

  async revealAnonymousMessage() {
    if (!this.pendingAnonymousCode) return;

    const btn = document.getElementById('reveal-message-btn');
    btn.disabled = true;
    btn.innerHTML = '<i class="bi bi-hourglass-split me-2"></i>加载中...';

    try {
      const response = await fetch(`/api/anonymous/${this.pendingAnonymousCode}`);
      const data = await response.json();

      if (data.success) {
        document.getElementById('anonymous-message-content').textContent = data.content;
        btn.style.display = 'none';
        this.showToast('消息已阅读，将永久删除', 'warning');
      } else {
        document.getElementById('anonymous-message-content').innerHTML = 
          '<div class="text-center text-danger"><i class="bi bi-exclamation-triangle fs-1"></i><p class="mt-3">' + (data.error || '消息不存在或已过期') + '</p></div>';
        btn.style.display = 'none';
      }
    } catch (error) {
      this.showToast('获取消息失败', 'error');
      btn.disabled = false;
      btn.innerHTML = '<i class="bi bi-eye me-2"></i>查看消息';
    }
  },

  async createRoom() {
    const name = document.getElementById('room-name').value.trim();
    if (!name) {
      this.showToast('请输入聊天室名称', 'error');
      return;
    }

    try {
      const response = await fetch('/api/chatrooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      });

      const data = await response.json();

      if (data.success) {
        this.createdRoom = data.chatroom;
        document.getElementById('created-room-name').textContent = data.chatroom.name;
        document.getElementById('created-room-code').textContent = data.chatroom.shortCode;
        this.showPage('room-created-page');
        this.showToast('聊天室创建成功！', 'success');
      } else {
        this.showToast(data.error || '创建失败', 'error');
      }
    } catch (error) {
      this.showToast('网络错误，请重试', 'error');
    }
  },

  enterCreatedRoom() {
    if (!this.createdRoom) return;
    
    const username = prompt('请输入您的昵称:');
    if (!username || username.trim() === '') {
      this.showToast('请输入昵称', 'error');
      return;
    }

    this.currentUser = username.trim();
    this.currentRoom = this.createdRoom;
    this.enterChatRoom();
  },

  async joinRoomByCode() {
    const shortCode = document.getElementById('join-code').value.trim();
    const username = document.getElementById('join-username').value.trim();

    if (!shortCode || shortCode.length < 4) {
      this.showToast('请输入有效的邀请码', 'error');
      return;
    }

    if (!username) {
      this.showToast('请输入您的昵称', 'error');
      return;
    }

    try {
      const response = await fetch(`/api/chatrooms/${shortCode}`);
      const data = await response.json();

      if (data.success) {
        this.currentUser = username;
        this.currentRoom = data.chatroom;
        this.enterChatRoom();
      } else {
        this.showToast(data.error || '聊天室不存在或已过期', 'error');
      }
    } catch (error) {
      this.showToast('网络错误，请重试', 'error');
    }
  },

  enterChatRoom() {
    this.saveSession();
    this.showPage('chat-page');
    document.getElementById('current-room-name').textContent = this.currentRoom.name;
    this.loadMessages();
    this.connectSocket();
  },

  async loadMessages() {
    try {
      const response = await fetch(`/api/chatrooms/${this.currentRoom.id}/messages`);
      const data = await response.json();

      if (data.success) {
        const container = document.getElementById('messages-container');
        container.innerHTML = '';
        
        data.messages.forEach(msg => {
          this.renderMessage(msg, false);
        });
        
        this.scrollToBottom();
      }
    } catch (error) {
      console.error('加载消息失败:', error);
    }
  },

  connectSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.socket = io(`${protocol}//${window.location.host}`);

    this.socket.on('connect', () => {
      console.log('Socket连接成功');
      this.socket.emit('joinRoom', {
        roomId: this.currentRoom.id,
        username: this.currentUser
      });
    });

    this.socket.on('newMessage', (message) => {
      this.renderMessage(message, true);
    });

    this.socket.on('userJoined', (data) => {
      this.renderSystemMessage(`${data.username} 加入了聊天室`);
    });

    this.socket.on('userLeft', (data) => {
      this.renderSystemMessage(`${data.username} 离开了聊天室`);
    });

    this.socket.on('roomUsers', (data) => {
      document.getElementById('room-member-count').textContent = `${data.users.length} 人在线`;
    });

    this.socket.on('userTyping', (data) => {
      this.showTypingIndicator(data.username);
    });

    this.socket.on('userStopTyping', () => {
      this.hideTypingIndicator();
    });

    this.socket.on('error', (error) => {
      this.showToast(error.message || '发生错误', 'error');
    });
  },

  handleTyping() {
    if (!this.socket) return;

    if (!this.isTyping) {
      this.isTyping = true;
      this.socket.emit('typing', {
        roomId: this.currentRoom.id,
        username: this.currentUser
      });
    }

    clearTimeout(this.typingTimeout);
    this.typingTimeout = setTimeout(() => {
      this.isTyping = false;
      this.socket.emit('stopTyping', { roomId: this.currentRoom.id });
    }, 2000);
  },

  showTypingIndicator(username) {
    const indicator = document.getElementById('typing-indicator');
    const text = indicator.querySelector('.typing-text');
    text.textContent = `${username} 正在输入...`;
    indicator.classList.add('show');
  },

  hideTypingIndicator() {
    document.getElementById('typing-indicator').classList.remove('show');
  },

  sendMessage() {
    const input = document.getElementById('message-input');
    const content = input.value.trim();

    if (!content || !this.socket) return;

    const message = {
      roomId: this.currentRoom.id,
      userId: this.socket.id,
      username: this.currentUser,
      type: 'text',
      content: content
    };

    this.socket.emit('sendMessage', message);
    input.value = '';

    this.isTyping = false;
    this.socket.emit('stopTyping', { roomId: this.currentRoom.id });
  },

  async handleFileUpload(event, type) {
    const file = event.target.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await fetch('/api/upload', {
        method: 'POST',
        body: formData
      });

      const data = await response.json();

      if (data.success && this.socket) {
        const message = {
          roomId: this.currentRoom.id,
          userId: this.socket.id,
          username: this.currentUser,
          type: data.file.type,
          content: file.name,
          fileUrl: data.file.url,
          fileName: file.name
        };

        this.socket.emit('sendMessage', message);
        this.showToast('文件发送成功', 'success');
      } else {
        this.showToast(data.error || '上传失败', 'error');
      }
    } catch (error) {
      this.showToast('上传失败，请重试', 'error');
    }

    event.target.value = '';
  },

  renderMessage(message, animate = true) {
    const container = document.getElementById('messages-container');
    const isOwn = message.userId === (this.socket ? this.socket.id : '');

    const messageDiv = document.createElement('div');
    messageDiv.className = `message-item ${isOwn ? 'own' : 'other'}`;
    if (animate) messageDiv.style.animation = 'slideIn 0.3s ease';

    const time = this.formatTime(message.createdAt);
    const avatarChar = message.username.charAt(0).toUpperCase();

    let contentHtml = '';

    if (message.type === 'text' || message.type === 'emoji') {
      contentHtml = `<div class="message-text">${this.escapeHtml(message.content)}</div>`;
    } else if (message.type === 'image') {
      contentHtml = `
        <img src="${message.fileUrl}" alt="图片" class="message-image" 
             onclick="App.previewImage('${message.fileUrl}')">
      `;
    } else if (message.type === 'file') {
      const size = this.formatFileSize(message.fileSize || 0);
      contentHtml = `
        <a href="${message.fileUrl}" target="_blank" class="message-file">
          <i class="bi bi-file-earmark message-file-icon"></i>
          <div class="message-file-info">
            <div class="message-file-name">${this.escapeHtml(message.fileName || message.content)}</div>
            <div class="message-file-size">${size}</div>
          </div>
        </a>
      `;
    }

    messageDiv.innerHTML = `
      <div class="message-header ${isOwn ? 'justify-content-end' : ''}">
        ${!isOwn ? `<div class="message-avatar">${avatarChar}</div>` : ''}
        <div>
          ${!isOwn ? `<span class="message-username">${this.escapeHtml(message.username)}</span>` : ''}
          <span class="message-time">${time}</span>
        </div>
        ${isOwn ? `<div class="message-avatar">${avatarChar}</div>` : ''}
      </div>
      <div class="message-bubble">
        ${contentHtml}
      </div>
    `;

    container.appendChild(messageDiv);
    this.scrollToBottom();
  },

  renderSystemMessage(text) {
    const container = document.getElementById('messages-container');
    const div = document.createElement('div');
    div.className = 'system-message';
    div.innerHTML = `<span>${this.escapeHtml(text)}</span>`;
    container.appendChild(div);
    this.scrollToBottom();
  },

  previewImage(url) {
    document.getElementById('preview-image').src = url;
    const modal = new bootstrap.Modal(document.getElementById('image-preview-modal'));
    modal.show();
  },

  async showShareModal() {
    if (!this.currentRoom) return;
    
    try {
      const response = await fetch(`/api/chatrooms/${this.currentRoom.id}/refresh`, {
        method: 'POST'
      });
      const data = await response.json();
      
      if (data.success) {
        this.currentRoom.shortCode = data.chatroom.shortCode;
        this.currentRoom.expiresAt = data.chatroom.expiresAt;
        this.saveSession();
        this.showToast('邀请码已刷新，有效期3分钟', 'success');
      }
    } catch (error) {
      console.error('刷新邀请码失败:', error);
    }
    
    document.getElementById('share-code').value = this.currentRoom.shortCode;
    document.getElementById('share-link').value = `${window.location.origin}/room/${this.currentRoom.shortCode}`;
    
    const modal = new bootstrap.Modal(document.getElementById('share-modal'));
    modal.show();
  },

  async createAnonymousMessage() {
    const content = document.getElementById('anonymous-content').value.trim();
    if (!content) {
      this.showToast('请输入消息内容', 'error');
      return;
    }

    try {
      const response = await fetch('/api/anonymous', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content })
      });

      const data = await response.json();

      if (data.success) {
        document.getElementById('anonymous-code').textContent = data.message.shortCode;
        this.showPage('anonymous-created-page');
        this.showToast('匿名消息创建成功！', 'success');
      } else {
        this.showToast(data.error || '创建失败', 'error');
      }
    } catch (error) {
      this.showToast('网络错误，请重试', 'error');
    }
  },

  leaveRoom() {
    if (this.socket) {
      this.socket.emit('leaveRoom', {
        roomId: this.currentRoom.id,
        username: this.currentUser
      });
      this.socket.disconnect();
    }

    this.currentRoom = null;
    this.currentUser = null;
    this.socket = null;
    this.createdRoom = null;

    this.clearSession();

    document.getElementById('messages-container').innerHTML = '';
    document.getElementById('room-name').value = '';
    document.getElementById('join-code').value = '';
    document.getElementById('join-username').value = '';
    document.getElementById('anonymous-content').value = '';

    this.showPage('home-page');
    this.showToast('已离开聊天室', 'info');
  },

  scrollToBottom() {
    const container = document.getElementById('chat-messages');
    setTimeout(() => {
      container.scrollTop = container.scrollHeight;
    }, 50);
  },

  formatTime(timestamp) {
    const date = new Date(timestamp);
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
  },

  formatFileSize(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  },

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  },

  copyToClipboard(text, message) {
    navigator.clipboard.writeText(text).then(() => {
      this.showToast(message, 'success');
    }).catch(() => {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      this.showToast(message, 'success');
    });
  },

  showToast(message, type = 'info') {
    const toastEl = document.getElementById('toast');
    const toastMessage = document.getElementById('toast-message');
    
    toastMessage.textContent = message;
    
    toastEl.className = 'toast show';
    
    if (type === 'success') {
      toastEl.style.background = 'linear-gradient(135deg, #00c853, #00e676)';
      toastEl.style.color = 'white';
    } else if (type === 'error') {
      toastEl.style.background = 'linear-gradient(135deg, #e63946, #ff6b6b)';
      toastEl.style.color = 'white';
    } else if (type === 'warning') {
      toastEl.style.background = 'linear-gradient(135deg, #ff6b6b, #ee5a24)';
      toastEl.style.color = 'white';
    } else {
      toastEl.style.background = 'linear-gradient(135deg, #4361ee, #3f37c9)';
      toastEl.style.color = 'white';
    }

    setTimeout(() => {
      toastEl.classList.remove('show');
    }, 3000);
  }
};

document.addEventListener('DOMContentLoaded', () => {
  App.init();
});
