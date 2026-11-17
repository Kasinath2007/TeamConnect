import { Outlet, useLocation } from 'react-router-dom'
import Navbar from './Navbar'
import Sidebar from './Sidebar'
import { useState } from 'react'
import { useActiveMeeting } from '../../context/ActiveMeetingContext'

export default function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const location = useLocation()
  const { activeRoomName, connectionState, isMinimized } = useActiveMeeting()

  // When inside an active LiveKit meeting on the /meetings route and not minimized, hide the entire application shell
  const isMeetingActiveInView =
    location.pathname.startsWith('/meetings') &&
    !isMinimized &&
    Boolean(activeRoomName) &&
    (connectionState === 'connected' || connectionState === 'reconnecting' || connectionState === 'connecting')

  if (isMeetingActiveInView) {
    return (
      <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-[#07090e] text-white z-[9999]">
        <Outlet />
      </div>
    )
  }

  return (
    <div className="min-h-screen liquid-canvas relative overflow-x-hidden text-white">
      {/* Ambient Liquid Glass Light Sources */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="liquid-orb absolute -top-28 -left-24 w-[32rem] h-[32rem] rounded-full bg-violet-600/35 blur-[110px]" />
        <div
          className="liquid-orb absolute top-[12%] -right-24 w-[30rem] h-[30rem] rounded-full bg-pink-500/30 blur-[115px]"
          style={{ animationDelay: '-4s' }}
        />
        <div
          className="liquid-orb absolute bottom-[-8rem] left-[22%] w-[28rem] h-[28rem] rounded-full bg-cyan-400/25 blur-[110px]"
          style={{ animationDelay: '-8s' }}
        />
        <div
          className="liquid-orb absolute bottom-[18%] right-[18%] w-[24rem] h-[24rem] rounded-full bg-blue-500/25 blur-[100px]"
          style={{ animationDelay: '-12s' }}
        />
      </div>

      <Navbar onMenuToggle={() => setSidebarOpen((open) => !open)} />
      <div className="flex relative">
        <Sidebar
          isOpen={sidebarOpen}
          onOpen={() => setSidebarOpen(true)}
          onClose={() => setSidebarOpen(false)}
        />
        <main className="relative z-10 flex-1 px-3 pt-[5.25rem] pb-24 sm:px-5 md:pl-[16.5rem] md:pr-5 md:pt-24 md:pb-8 lg:pr-6 min-w-0">
          <div key={location.pathname} className="animate-page-in">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
