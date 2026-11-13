import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/layout/Layout'
import ProtectedRoute from './components/auth/ProtectedRoute'
import { AuthProvider } from './context/AuthContext'
import { BrandingProvider } from './context/BrandingContext'
import { NotificationProvider } from './context/NotificationContext'
import { PresenceProvider } from './context/PresenceContext'
import { ThemeProvider } from './context/ThemeContext'
import { ActiveMeetingProvider } from './context/ActiveMeetingContext'
import FloatingMeetingBar from './components/meetings/FloatingMeetingBar'
import UnreadMessagesLoginModal from './components/chat/UnreadMessagesLoginModal'
import { useAuth } from './hooks/useAuth'
import { getDashboardPath } from './types/auth'

// Lazy-loaded routes for code-splitting and rapid initial load
const Login = lazy(() => import('./pages/Login'))
const Signup = lazy(() => import('./pages/Signup'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'))
const AdminControlPanel = lazy(() => import('./pages/AdminControlPanel'))
const AdminPrivateAudit = lazy(() => import('./pages/AdminPrivateAudit'))
const MemberDashboard = lazy(() => import('./pages/MemberDashboard'))
const Members = lazy(() => import('./pages/Members'))
const MemberDetail = lazy(() => import('./pages/MemberDetail'))
const Teams = lazy(() => import('./pages/Teams'))
const TeamDetail = lazy(() => import('./pages/TeamDetail'))
const Projects = lazy(() => import('./pages/Projects'))
const ProjectDetail = lazy(() => import('./pages/ProjectDetail'))
const Roles = lazy(() => import('./pages/Roles'))
const RoleDetail = lazy(() => import('./pages/RoleDetail'))
const GroupChat = lazy(() => import('./pages/GroupChat'))
const Events = lazy(() => import('./pages/Events'))
const Meetings = lazy(() => import('./pages/Meetings'))
const AboutUs = lazy(() => import('./pages/AboutUs'))
const NotFound = lazy(() => import('./pages/NotFound'))

function PageLoadingFallback() {
  return (
    <div className="flex items-center justify-center min-h-[40vh] p-8 text-center text-slate-300">
      <div className="w-8 h-8 rounded-full border-2 border-violet-500 border-t-transparent animate-spin mr-3" />
      <span className="text-xs font-medium">Loading workspace...</span>
    </div>
  )
}

function RoleRedirect() {
  const { role } = useAuth()
  return <Navigate to={getDashboardPath(role)} replace />
}

function App() {
  return (
    <ThemeProvider>
      <BrandingProvider>
        <AuthProvider>
          <NotificationProvider>
            <PresenceProvider>
              <ActiveMeetingProvider>
                <Suspense fallback={<PageLoadingFallback />}>
                  <Routes>
                    <Route path="/login" element={<Login />} />
                    <Route path="/signup" element={<Signup />} />
                    <Route path="/reset-password" element={<ResetPassword />} />

                    <Route element={<ProtectedRoute />}>
                      <Route element={<Layout />}>
                        <Route path="/" element={<RoleRedirect />} />

                        <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
                          <Route path="/admin" element={<AdminDashboard />} />
                          <Route path="/admin/control" element={<AdminControlPanel />} />
                          <Route path="/admin/private-audit" element={<AdminPrivateAudit />} />
                        </Route>

                        <Route element={<ProtectedRoute allowedRoles={['member']} />}>
                          <Route path="/member" element={<MemberDashboard />} />
                        </Route>

                        <Route path="/members" element={<Members />} />
                        <Route path="/members/:id" element={<MemberDetail />} />
                        <Route path="/teams" element={<Teams />} />
                        <Route path="/teams/:id" element={<TeamDetail />} />
                        <Route path="/projects" element={<Projects />} />
                        <Route path="/projects/:id" element={<ProjectDetail />} />
                        <Route path="/roles" element={<Roles />} />
                        <Route path="/roles/:id" element={<RoleDetail />} />
                        <Route path="/events" element={<Events />} />
                        <Route path="/meetings" element={<Meetings />} />
                        <Route path="/meetings/:roomName" element={<Meetings />} />
                        <Route path="/chat" element={<GroupChat />} />
                        <Route path="/about" element={<AboutUs />} />
                        <Route path="*" element={<NotFound />} />
                      </Route>
                    </Route>
                  </Routes>
                </Suspense>
                {/* Floating Meeting Bar: persists across all pages during active video calls */}
                <FloatingMeetingBar />
                {/* Unread Message Popup shown upon login / session start */}
                <UnreadMessagesLoginModal />
              </ActiveMeetingProvider>
            </PresenceProvider>
          </NotificationProvider>
        </AuthProvider>
      </BrandingProvider>
    </ThemeProvider>
  )
}

export default App
