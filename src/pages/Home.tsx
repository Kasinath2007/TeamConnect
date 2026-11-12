import {
  Users,
  FolderKanban,
  MessageSquare,
  TrendingUp,
  ArrowRight,
  Calendar,
  CheckCircle2,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { StatsCard, Card, Avatar, Badge, Button } from '../components/ui'

const recentActivity = [
  { id: 1, user: 'Alice Johnson', action: 'created a new project', target: 'Website Redesign', time: '2 min ago' },
  { id: 2, user: 'Bob Smith', action: 'completed a task in', target: 'Mobile App', time: '15 min ago' },
  { id: 3, user: 'Carol Davis', action: 'sent a message in', target: 'General', time: '1 hour ago' },
  { id: 4, user: 'David Lee', action: 'joined the team', target: 'Engineering', time: '2 hours ago' },
]

const upcomingTasks = [
  { id: 1, title: 'Review pull request #42', due: 'Today', priority: 'warning' as const },
  { id: 2, title: 'Team standup meeting', due: 'Today', priority: 'info' as const },
  { id: 3, title: 'Deploy v2.1 release', due: 'Tomorrow', priority: 'danger' as const },
  { id: 4, title: 'Update documentation', due: 'Nov 12', priority: 'default' as const },
]

export default function Home() {
  return (
    <div className="space-y-6 lg:space-y-8">
      {/* Header */}
      <div>
        <h1 className="section-title">Welcome back, Kasinath 👋</h1>
        <p className="section-subtitle mt-1">Here's what's happening with your teams today.</p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatsCard
          icon={<Users className="w-5 h-5" />}
          label="Total Members"
          value={24}
          trend={{ value: '12%', positive: true }}
        />
        <StatsCard
          icon={<FolderKanban className="w-5 h-5" />}
          label="Active Projects"
          value={8}
          trend={{ value: '3%', positive: true }}
        />
        <StatsCard
          icon={<MessageSquare className="w-5 h-5" />}
          label="Messages Today"
          value={56}
          trend={{ value: '8%', positive: false }}
        />
        <StatsCard
          icon={<TrendingUp className="w-5 h-5" />}
          label="Tasks Completed"
          value={142}
          trend={{ value: '24%', positive: true }}
        />
      </div>

      {/* Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Activity */}
        <Card>
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-lg font-semibold text-navy-900">Recent Activity</h2>
            <Link to="/teams" className="text-sm text-navy-600 hover:text-navy-800 flex items-center gap-1 transition-colors">
              View all <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="space-y-4">
            {recentActivity.map((activity) => (
              <div key={activity.id} className="flex items-start gap-3">
                <Avatar name={activity.user} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-navy-900">
                    <span className="font-medium">{activity.user}</span>{' '}
                    {activity.action}{' '}
                    <span className="font-medium text-navy-700">{activity.target}</span>
                  </p>
                  <p className="text-xs text-navy-400 mt-0.5">{activity.time}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Upcoming Tasks */}
        <Card>
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-lg font-semibold text-navy-900">Upcoming Tasks</h2>
            <Link to="/projects" className="text-sm text-navy-600 hover:text-navy-800 flex items-center gap-1 transition-colors">
              View all <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="space-y-3">
            {upcomingTasks.map((task) => (
              <div
                key={task.id}
                className="flex items-center gap-3 p-3 rounded-lg hover:bg-navy-50/50 transition-colors"
              >
                <button className="shrink-0 text-navy-300 hover:text-green-500 transition-colors">
                  <CheckCircle2 className="w-5 h-5" />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-navy-900 truncate">{task.title}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant={task.priority}>{task.due}</Badge>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Quick Actions */}
      <Card>
        <h2 className="text-lg font-semibold text-navy-900 mb-4">Quick Actions</h2>
        <div className="flex flex-wrap gap-3">
          <Button icon={<Users className="w-4 h-4" />}>Create Team</Button>
          <Button variant="secondary" icon={<FolderKanban className="w-4 h-4" />}>New Project</Button>
          <Button variant="secondary" icon={<MessageSquare className="w-4 h-4" />}>Send Message</Button>
          <Button variant="secondary" icon={<Calendar className="w-4 h-4" />}>Schedule Meeting</Button>
        </div>
      </Card>
    </div>
  )
}
