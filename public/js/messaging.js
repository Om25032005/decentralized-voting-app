// ===== Messaging Module =====
// Real-time chat using Socket.IO

const MessagingModule = (() => {
    let socket = null;
    let currentRoom = null;
    let currentUserName = 'Anonymous';
    let onlineUsersList = [];
    let typingTimeout = null;

    // Initialize Socket.IO connection
    function init() {
        socket = io();

        socket.on('connect', () => {
            console.log('💬 Chat connected:', socket.id);
        });

        socket.on('new-message', (message) => {
            appendMessage(message);
        });

        socket.on('system-message', (data) => {
            appendSystemMessage(data.text);
        });

        socket.on('room-users', (users) => {
            onlineUsersList = users;
            renderOnlineUsers();
        });

        socket.on('user-typing', ({ name }) => {
            const indicator = document.getElementById('typingIndicator');
            if (indicator) indicator.textContent = `${name} is typing...`;
        });

        socket.on('user-stop-typing', () => {
            const indicator = document.getElementById('typingIndicator');
            if (indicator) indicator.textContent = '';
        });

        socket.on('disconnect', () => {
            console.log('💬 Chat disconnected');
        });
    }

    // Join a chat room
    function joinRoom(room, userName) {
        if (currentRoom) leaveRoom();
        currentRoom = room;
        currentUserName = userName || 'Anonymous';
        socket.emit('join-room', { room, name: currentUserName });
        loadMessages(room);
    }

    // Leave current room
    function leaveRoom() {
        if (currentRoom) {
            socket.emit('leave-room', { room: currentRoom });
            currentRoom = null;
        }
    }

    // Send a message
    async function sendMessage(text) {
        if (!text.trim() || !currentRoom) return;

        try {
            const response = await fetch('/api/messages', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    room: currentRoom,
                    sender: socket.id,
                    senderName: currentUserName,
                    text: text.trim()
                })
            });

            if (!response.ok) throw new Error('Send failed');
            return true;
        } catch (err) {
            console.error('Send message error:', err);
            showToast('Failed to send message', 'error');
            return false;
        }
    }

    // Load message history for a room
    async function loadMessages(room) {
        try {
            const response = await fetch(`/api/messages/${room}`);
            const messages = await response.json();
            const container = document.getElementById('chatMessages');
            if (!container) return;

            container.innerHTML = '';
            if (messages.length === 0) {
                container.innerHTML = `
          <div class="empty-state" style="padding: 2rem;">
            <i class="fas fa-comments"></i>
            <h3>No messages yet</h3>
            <p>Start the conversation!</p>
          </div>
        `;
            } else {
                messages.forEach(msg => appendMessage(msg, false));
            }
            scrollToBottom();
        } catch (err) {
            console.error('Load messages error:', err);
        }
    }

    // Append a message to the chat UI
    function appendMessage(message, scroll = true) {
        const container = document.getElementById('chatMessages');
        if (!container) return;

        // Remove empty state if present
        const emptyState = container.querySelector('.empty-state');
        if (emptyState) emptyState.remove();

        const isOwn = message.sender === socket.id;
        const div = document.createElement('div');
        div.className = `chat-message ${isOwn ? 'own' : ''}`;
        div.innerHTML = `
      <div class="msg-avatar" style="background: ${stringToColor(message.senderName)}">
        ${getInitials(message.senderName)}
      </div>
      <div class="msg-content">
        <div class="msg-sender">${isOwn ? 'You' : message.senderName}</div>
        <div class="msg-text">${escapeHtml(message.text)}</div>
        <div class="msg-time">${formatChatTime(message.timestamp)}</div>
      </div>
    `;
        container.appendChild(div);
        if (scroll) scrollToBottom();
    }

    // Append system message
    function appendSystemMessage(text) {
        const container = document.getElementById('chatMessages');
        if (!container) return;

        const div = document.createElement('div');
        div.className = 'system-msg';
        div.textContent = text;
        container.appendChild(div);
        scrollToBottom();
    }

    // Render online users
    function renderOnlineUsers() {
        const container = document.getElementById('onlineUsers');
        if (!container) return;

        container.innerHTML = onlineUsersList.map(name => `
      <div class="online-user">
        <div class="online-dot"></div>
        <span>${name}</span>
      </div>
    `).join('');
    }

    // Handle typing indicator
    function emitTyping() {
        if (!currentRoom) return;
        socket.emit('typing', { room: currentRoom, name: currentUserName });
        clearTimeout(typingTimeout);
        typingTimeout = setTimeout(() => {
            socket.emit('stop-typing', { room: currentRoom });
        }, 2000);
    }

    // Scroll chat to bottom
    function scrollToBottom() {
        const container = document.getElementById('chatMessages');
        if (container) {
            container.scrollTop = container.scrollHeight;
        }
    }

    // Escape HTML
    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    return {
        init,
        joinRoom,
        leaveRoom,
        sendMessage,
        emitTyping,
        get currentRoom() { return currentRoom; },
        get onlineUsers() { return onlineUsersList; }
    };
})();
