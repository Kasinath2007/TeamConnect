import { MessageSquare, Search, Send } from 'lucide-react'
import { Avatar, Badge } from '../components/ui'
import { useState } from 'react'

const conversations = [
  { id: 1, name: 'Engineering Team', lastMessage: 'Build deployed successfully!', time: '2 min ago', unread: 3, isGroup: true },
  { id: 2, name: 'Alice Johnson', lastMessage: 'Can you review the PR?', time: '15 min ago', unread: 1, isGroup: false },
  { id: 3, name: 'Design Team', lastMessage: 'New mockups are ready', time: '1 hour ago', unread: 0, isGroup: true },
  { id: 4, name: 'Bob Smith', lastMessage: 'Sure, I will look into it', time: '3 hours ago', unread: 0, isGroup: false },
  { id: 5, name: 'General', lastMessage: 'Welcome to Team Connect!', time: 'Yesterday', unread: 0, isGroup: true },
]

export default function Messages() {
  const [selectedChat, setSelectedChat] = useState<number | null>(1)

  return (
    <div className="flex h-[calc(100vh-7rem)] md:h-[calc(100vh-8rem)] bg-white rounded-xl border border-navy-100 shadow-sm overflow-hidden">
      {/* Conversations List */}
      <div className={`w-full md:w-80 border-r border-navy-100 flex flex-col ${selectedChat !== null ? 'hidden md:flex' : 'flex'}`}>
        <div className="p-4 border-b border-navy-100">
          <h2 className="text-lg font-semibold text-navy-900 mb-3">Messages</h2>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-navy-400" />
            <input
              type="text"
              placeholder="Search conversations..."
              className="input-field pl-10 py-2 text-sm"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {conversations.map((conv) => (
            <button
              key={conv.id}
              onClick={() => setSelectedChat(conv.id)}
              className={`w-full text-left p-4 flex items-center gap-3 hover:bg-navy-50 transition-colors border-b border-navy-50 ${
                selectedChat === conv.id ? 'bg-navy-50' : ''
              }`}
            >
              <Avatar name={conv.name} status={conv.unread > 0 ? 'online' : undefined} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-navy-900 truncate">{conv.name}</span>
                  <span className="text-xs text-navy-400 shrink-0 ml-2">{conv.time}</span>
                </div>
                <p className="text-sm text-navy-500 truncate mt-0.5">{conv.lastMessage}</p>
              </div>
              {conv.unread > 0 && (
                <Badge variant="info">{conv.unread}</Badge>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Chat Area */}
      <div className={`flex-1 flex flex-col ${selectedChat === null ? 'hidden md:flex' : 'flex'}`}>
        {selectedChat ? (
          <>
            {/* Chat Header */}
            <div className="flex items-center gap-3 p-4 border-b border-navy-100">
              <button
                onClick={() => setSelectedChat(null)}
                className="md:hidden p-1 rounded hover:bg-navy-50 text-navy-600"
              >
                ←
              </button>
              <Avatar name={conversations.find((c) => c.id === selectedChat)?.name || ''} />
              <div>
                <h3 className="font-medium text-navy-900">
                  {conversations.find((c) => c.id === selectedChat)?.name}
                </h3>
                <p className="text-xs text-navy-500">Active now</p>
              </div>
            </div>

            {/* Messages Area */}
            <div className="flex-1 p-4 overflow-y-auto flex items-center justify-center">
              <div className="text-center text-navy-400">
                <MessageSquare className="w-12 h-12 mx-auto mb-3 opacity-50" />
                <p className="text-sm">Messages will appear here.</p>
                <p className="text-xs mt-1">No database connected yet.</p>
              </div>
            </div>

            {/* Input */}
            <div className="p-4 border-t border-navy-100">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Type a message..."
                  className="input-field flex-1"
                />
                <button className="btn-primary p-2.5 rounded-lg">
                  <Send className="w-5 h-5" />
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-navy-400">
            <div className="text-center">
              <MessageSquare className="w-16 h-16 mx-auto mb-4 opacity-30" />
              <p className="text-lg font-medium text-navy-500">Select a conversation</p>
              <p className="text-sm mt-1">Choose from your conversations to start chatting</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
