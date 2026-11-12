import GroupChatPanel from '../components/chat/GroupChatPanel'

export default function GroupChat() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="section-title">All Members Group</h1>
        <p className="section-subtitle mt-1">
          Real-time group messaging across all approved TeamConnect members and administrators.
        </p>
      </div>
      <GroupChatPanel />
    </div>
  )
}
