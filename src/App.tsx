import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/layout/Layout'
import ProtectedRoute from './components/auth/ProtectedRoute'
import { AuthProvider } from './context/AuthContext'
import { BrandingProvider } from './context/BrandingContext'
import { NotificationProvider } from './context/NotificationContext'
import { PresenceProvider } from './context/PresenceContext'
import { ThemeProvider } from './context/ThemeContext'
import { useAuth } from './hooks/useAuth'
import { getDashboardPath } from './types/auth'
import Login from './pages/Login'
import Signup from './pages/Signup'
import ResetPassword from './pages/ResetPassword'
import AdminDashboard from './pages/AdminDashboard'
import AdminControlPanel from './pages/AdminControlPanel'
import AdminPrivateAudit from './pages/AdminPrivateAudit'
import MemberDashboard from './pages/MemberDashboard'
import Members from './pages/Members'
import MemberDetail from './pages/MemberDetail'
import Teams from './pages/Teams'
import TeamDetail from './pages/TeamDetail'
import Projects from './pages/Projects'
import ProjectDetail from './pages/ProjectDetail'
import Roles from './pages/Roles'
import RoleDetail from './pages/RoleDetail'
import GroupChat from './pages/GroupChat'
import Events from './pages/Events'
import Meetings from './pages/Meetings'
import AboutUs from './pages/AboutUs'
import NotFound from './pages/NotFound'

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
            </PresenceProvider>
          </NotificationProvider>
        </AuthProvider>
      </BrandingProvider>
    </ThemeProvider>
  )
}

export default App
